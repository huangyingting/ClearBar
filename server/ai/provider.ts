import { z } from 'zod';
import { examinerSamples, type ManagedAiConfig } from './config';
import { managedAiResultSchema, modelResultSchema, type ManagedAiResult } from './schema';

type ModelResult = z.infer<typeof modelResultSchema>;
import { HttpError } from '../http-error';
import { digest, encodePayload } from '../jobs/schema';
import { inputEnvelopeSchema } from '../usage/schema';
import { entraTokenProvider, type TokenProvider } from './entra';

const responseSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().min(1).max(12000) }) })).min(1),
  usage: z.object({
    prompt_tokens: z.number().int().nonnegative(),
    completion_tokens: z.number().int().nonnegative(),
  }),
});

export class ManagedAiProviderError extends Error {
  constructor(
    readonly code: 'unavailable' | 'timeout' | 'invalid-response' | 'cost-unavailable',
    message: string,
    /** Present when the provider answered with measured usage but unusable output: the outcome and its cost are known. */
    readonly measured?: { actualCostMicros: number; resultHash: string },
  ) {
    super(message);
    this.name = 'ManagedAiProviderError';
  }
}

function jsonContent(value: string) {
  const stripped = value.replace(/^```(?:json)?\s*|\s*```$/g, '');
  try {
    return JSON.parse(stripped) as unknown;
  } catch {
    throw new ManagedAiProviderError('invalid-response', 'The managed AI provider returned invalid JSON.');
  }
}

async function boundedJson(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json' || !response.body) {
    throw new ManagedAiProviderError('invalid-response', 'The managed AI provider did not return JSON.');
  }
  const declared = response.headers.get('content-length');
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > 262_144)) {
    throw new ManagedAiProviderError('invalid-response', 'The managed AI provider response exceeded its byte limit.');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > 262_144) {
        await reader.cancel();
        throw new ManagedAiProviderError('invalid-response', 'The managed AI provider response exceeded its byte limit.');
      }
      chunks.push(part.value);
    }
    const body = Buffer.concat(chunks.map(chunk => Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)), bytes);
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)) as unknown;
  } catch (error) {
    if (error instanceof ManagedAiProviderError) throw error;
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new ManagedAiProviderError('invalid-response', 'The managed AI provider returned invalid JSON bytes.');
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export class ManagedAiProvider {
  private readonly token: TokenProvider | null;
  constructor(private readonly config: ManagedAiConfig['provider'], token?: TokenProvider) {
    this.token = config.auth.mode === 'entra' ? token ?? entraTokenProvider(config.auth.identity) : null;
  }

  /** Acquires credentials before dispatch, so a sign-in failure is a known non-dispatch rather than an unknown outcome. */
  async prepare() {
    if (this.config.auth.mode === 'entra') {
      try {
        await this.token!();
      } catch {
        throw new HttpError(503, 'The managed AI Entra ID credential could not provide a token; nothing was sent.');
      }
    }
  }

  private async authorization(): Promise<Record<string, string>> {
    if (this.config.auth.mode === 'key') return { 'api-key': this.config.auth.apiKey };
    try {
      return { Authorization: `Bearer ${await this.token!()}` };
    } catch {
      throw new ManagedAiProviderError('unavailable', 'The managed AI Entra ID credential could not provide a token.');
    }
  }

  /**
   * Examiner judgements (practice feedback, project review and a whole
   * interview's grade) are sampled independently and combined by median at
   * publication, because a single grading of the same answer changes often.
   * Tutor replies and interviewer follow-ups are single calls.
   */
  async evaluate(input: unknown, signal?: AbortSignal): Promise<{
    result: ManagedAiResult;
    resultHash: string;
    actualCostMicros: number;
  }> {
    const envelope = inputEnvelopeSchema.parse(input);
    const kind = envelope.source.kind;
    const sampled = kind === 'feedback' || kind === 'project' || kind === 'mock' && envelope.data.phase === 'grade';
    const settled = await Promise.allSettled(Array.from({ length: sampled ? examinerSamples : 1 }, () => this.call(envelope, signal)));
    let actualCostMicros = 0;
    const valid: ModelResult[] = [], hashes: string[] = [];
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled') {
        actualCostMicros += outcome.value.measured.actualCostMicros;
        hashes.push(outcome.value.measured.resultHash);
        valid.push(outcome.value.result);
      } else if (outcome.reason instanceof ManagedAiProviderError && outcome.reason.measured) {
        actualCostMicros += outcome.reason.measured.actualCostMicros;
        hashes.push(outcome.reason.measured.resultHash);
      } else {
        // Any call without a known cost leaves the whole outcome unknown.
        throw outcome.reason;
      }
    }
    if (!valid.length) {
      throw new ManagedAiProviderError('invalid-response', 'The managed AI provider output fields were invalid.', { actualCostMicros, resultHash: digest(hashes.join(':')) });
    }
    const first = valid[0];
    const samples = valid.flatMap(item => 'assessment' in item.output && item.output.assessment ? [item.output.assessment] : []);
    const result = managedAiResultSchema.parse(sampled && samples.length ? { ...first, output: { ...first.output, samples } } : first);
    return { result, resultHash: digest(encodePayload(result)), actualCostMicros };
  }

  private async call(envelope: z.infer<typeof inputEnvelopeSchema>, signal?: AbortSignal) {
    const body = {
      max_completion_tokens: this.config.maxCompletionTokens,
      // Every prompt asks for one JSON object; JSON mode makes malformed output rarer.
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: envelope.prompt.text },
        { role: 'user', content: encodePayload({ source: envelope.source, data: envelope.data }, 131072) },
      ],
    };
    let response: Response;
    const headers = { 'Content-Type': 'application/json', ...await this.authorization() };
    const timeout = AbortSignal.timeout(this.config.timeoutMs);
    try {
      response = await fetch(
        `${this.config.endpoint}/openai/deployments/${encodeURIComponent(this.config.deployment)}/chat/completions?api-version=${encodeURIComponent(this.config.apiVersion)}`,
        {
          method: 'POST',
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
          headers,
          body: JSON.stringify(body),
        },
      );
    } catch (error) {
      if (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name)) {
        throw new ManagedAiProviderError('timeout', 'The managed AI provider request did not produce a known outcome.');
      }
      if (error instanceof TypeError) {
        throw new ManagedAiProviderError('unavailable', 'The managed AI provider could not be reached.');
      }
      throw error;
    }
    if (!response.ok) {
      throw new ManagedAiProviderError('unavailable', `The managed AI provider returned HTTP ${response.status}.`);
    }
    let parsed: z.infer<typeof responseSchema>;
    try {
      parsed = responseSchema.parse(await boundedJson(response));
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof z.ZodError) {
        throw new ManagedAiProviderError('invalid-response', 'The managed AI provider response shape was invalid.');
      }
      throw error;
    }
    const actualCostMicros = Math.ceil((
      parsed.usage.prompt_tokens * this.config.inputPriceMicrosPerMillionTokens
      + parsed.usage.completion_tokens * this.config.outputPriceMicrosPerMillionTokens
    ) / 1_000_000);
    if (!Number.isSafeInteger(actualCostMicros) || actualCostMicros < 0) {
      throw new ManagedAiProviderError('cost-unavailable', 'The managed AI provider cost could not be measured.');
    }
    const measured = { actualCostMicros, resultHash: digest(parsed.choices[0].message.content) };
    let result: ModelResult;
    try {
      result = modelResultSchema.parse({ kind: envelope.source.kind, output: jsonContent(parsed.choices[0].message.content) });
    } catch (error) {
      if (error instanceof z.ZodError || error instanceof ManagedAiProviderError) {
        throw new ManagedAiProviderError('invalid-response', 'The managed AI provider output fields were invalid.', measured);
      }
      throw error;
    }
    if (result.kind === 'mock' && (envelope.data.phase === 'follow-up' ? !('question' in result.output) : !('assessment' in result.output && result.output.assessment))) {
      throw new ManagedAiProviderError('invalid-response', 'The managed AI provider output does not match the interview phase.', measured);
    }
    return { result, measured };
  }
}
