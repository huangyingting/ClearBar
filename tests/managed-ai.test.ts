import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import { promisify } from 'node:util';
import { loadManagedAiConfig, ManagedAiConfigurationError } from '../server/ai/config';
import { ManagedAiProvider, ManagedAiProviderError } from '../server/ai/provider';
import { ManagedAiWorker, type ManagedAiProviderClient } from '../server/ai/worker';
import { managedAiResultSchema, modelResultSchema } from '../server/ai/schema';
import { verifyJudgedAssessment, verifyJudgedSamples } from '../shared/assessment';
import { rubricFor } from '../shared/rubrics';
import { Entitlements } from '../server/entitlements';
import { migrateJobs } from '../server/jobs';
import { digest, encodePayload } from '../server/jobs/schema';
import { openIdentityFixture } from './fixtures/identity';
import { StateRepository } from '../server/db/state-repository';
import type { InputRequest } from '../server/usage';

const evidence = {
  actor: 'managed-ai-test',
  reason: 'Synthetic managed AI worker acceptance evidence only.',
};

function settings(overrides: Readonly<Record<string, string | undefined>> = {}) {
  return {
    MANAGED_AI_ENABLED: 'true',
    MANAGED_AI_MODEL_REVISION: 'fixture-model-revision',
    MANAGED_AI_INPUT_PRICE_MICROS_PER_MILLION_TOKENS: '1000000',
    MANAGED_AI_OUTPUT_PRICE_MICROS_PER_MILLION_TOKENS: '2000000',
    MANAGED_AI_DATA_USE_NOTICE: 'Saved practice input is sent to the configured Azure fixture and retained only under the approved private-beta policy.',
    AZURE_OPENAI_API_KEY: 'fixture-key',
    AZURE_OPENAI_ENDPOINT: 'http://127.0.0.1:8080',
    AZURE_OPENAI_DEPLOYMENT: 'fixture-deployment',
    AZURE_OPENAI_API_VERSION: '2025-04-01-preview',
    ...overrides,
  };
}

async function fixture(t: TestContext, provider: ManagedAiProviderClient, options: { capacityWaitSeconds?: number } = { capacityWaitSeconds: 0 }) {
  const f = await openIdentityFixture();
  t.after(() => f.close());
  const browser = f.browser();
  assert.equal((await f.complete(browser, await f.begin(browser))).status, 303);
  const owner = (await browser.bootstrap()).user?.id;
  assert.ok(owner);
  await new Entitlements(f.db).issue({
    owner,
    source: { kind: 'engineering', key: randomUUID() },
    policy: 'pro-v1',
    startsAt: Date.now() - 1000,
    endsAt: Date.now() + 600_000,
    evidence,
  });
  assert.equal((await browser.request('/api/attempts', {
    problemId: 'short-links',
    level: 'Senior',
    answer: 'Define one atomic identifier allocation invariant, a durable redirect lookup, bounded caching and retry-safe API behavior.',
  })).status, 200);
  const state = (await browser.bootstrap()).state;
  const attempt = state.attempts[0];
  assert.ok(attempt);
  await migrateJobs(f.db);
  const config = loadManagedAiConfig(settings());
  assert.ok(config);
  const worker = await ManagedAiWorker.open(f.db, config, provider, options);
  t.after(() => worker.close());
  const epoch = Number((await f.db.prepare('SELECT session_epoch FROM managed_accounts WHERE user_id=?').get(owner))?.session_epoch);
  const request: InputRequest = {
    owner,
    key: randomUUID(),
    authEpoch: epoch,
    kind: 'feedback',
    sourceId: attempt.id,
    expectedRevision: attempt.revision ?? 0,
    consent: config.usage.id,
    acknowledged: true,
    evidence,
  };
  return { ...f, browser, owner, attempt, aiConfig: config, databaseUrl: f.config.databaseUrl!, worker, request };
}

test('managed AI configuration is explicit, immutable and never infers pricing or provider consent', () => {
  assert.equal(loadManagedAiConfig({}), null);
  assert.throws(() => loadManagedAiConfig(settings({ MANAGED_AI_ENABLED: 'false' })), ManagedAiConfigurationError);
  assert.throws(() => loadManagedAiConfig(settings({
    MANAGED_AI_INPUT_PRICE_MICROS_PER_MILLION_TOKENS: '',
  })), /MANAGED_AI_INPUT_PRICE/);
  assert.throws(() => loadManagedAiConfig(settings({
    MANAGED_AI_DATA_USE_NOTICE: 'too short',
  })), /MANAGED_AI_DATA_USE_NOTICE/);
  const config = loadManagedAiConfig(settings());
  assert.ok(config);
  assert.equal(config.input.model.id, 'fixture-deployment');
  assert.equal(config.input.model.revision, 'fixture-model-revision');
  assert.equal(config.usage.ownerConcurrency, 1);
  assert.equal(config.costCeilingMicros, 3 * 73536, 'An examiner judgement may make three bounded calls.');
  assert.equal(config.input.id, 'sandbox-ai-input-v3');
  assert.deepEqual(Object.values(config.input.prompts).map(prompt => prompt.version), ['managed-ai-tutor-v2', 'managed-ai-examiner-v3', 'managed-ai-examiner-v3', 'managed-ai-interviewer-v1', 'managed-ai-project-v3']);
  assert.match(config.input.prompts.mock.text, /verbatim/);
  assert.match(config.input.prompts.mock.text, /no credit/);
  assert.match(config.input.prompts.mock.text, /whole interview/);
  assert.match(config.input.prompts.interviewer.text, /exactly one follow-up/);
});

test('Azure transport pins deployment, auth, output bounds, validated JSON and measured token cost', async t => {
  let captured: { url: string; apiKey: string | undefined; body: unknown } | undefined;
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    captured = {
      url: request.url ?? '',
      apiKey: typeof request.headers['api-key'] === 'string' ? request.headers['api-key'] : undefined,
      body: JSON.parse(body),
    };
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({
        score: 88,
        strengths: ['Clear invariant.'],
        improvements: ['Bound cache staleness.'],
        summary: 'A validated synthetic response.',
      }) } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const config = loadManagedAiConfig(settings({ AZURE_OPENAI_ENDPOINT: `http://127.0.0.1:${address.port}` }));
  assert.ok(config);
  const prompt = config.input.prompts.feedback;
  const result = await new ManagedAiProvider(config.provider).evaluate({
    authority: config.input.id,
    policyHash: digest(encodePayload(config.input, 131072)),
    model: config.input.model,
    prompt: { ...prompt, hash: digest(prompt.text) },
    source: { kind: 'feedback', id: 'attempt-fixture', revision: 0, hash: digest('source'), contentVersion: digest('content') },
    data: { answer: 'Synthetic saved learner response.' },
  });
  assert.equal(result.result.kind, 'feedback');
  assert.equal(result.actualCostMicros, 60, 'Practice feedback is graded three times, and every call is paid for.');
  assert.equal(captured?.apiKey, 'fixture-key');
  assert.equal(captured?.url, '/openai/deployments/fixture-deployment/chat/completions?api-version=2025-04-01-preview');
  assert.equal((captured?.body as { max_completion_tokens: number }).max_completion_tokens, 4000);
  assert.deepEqual((captured?.body as { response_format: unknown }).response_format, { type: 'json_object' });
  assert.equal('model' in (captured?.body as object), false);
});

test('Entra ID authentication replaces the key with exactly one explicit identity', () => {
  const entra = (overrides: Record<string, string | undefined>) => settings({ AZURE_OPENAI_API_KEY: undefined, AZURE_OPENAI_AUTH: 'entra', ...overrides });
  const tenant = '42796c18-ba83-4f04-89ca-ef2e12936e36', client = '492be939-a53c-4c3c-8dfc-2a5c3f4d193d';
  assert.deepEqual(loadManagedAiConfig(entra({ AZURE_AI_USE_AZURE_CLI: 'true', AZURE_AI_TENANT_ID: tenant }))?.provider.auth, { mode: 'entra', identity: { mode: 'azure-cli', tenantId: tenant } });
  assert.deepEqual(loadManagedAiConfig(entra({ AZURE_AI_USE_MANAGED_IDENTITY: 'true' }))?.provider.auth, { mode: 'entra', identity: { mode: 'managed-identity' } });
  assert.deepEqual(loadManagedAiConfig(entra({ AZURE_AI_TENANT_ID: tenant, AZURE_AI_CLIENT_ID: client, AZURE_AI_CLIENT_SECRET: 'fixture-secret' }))?.provider.auth,
    { mode: 'entra', identity: { mode: 'secret', tenantId: tenant, clientId: client, clientSecret: 'fixture-secret' } });
  assert.throws(() => loadManagedAiConfig(entra({ AZURE_OPENAI_API_KEY: 'fixture-key', AZURE_AI_USE_AZURE_CLI: 'true' })), /AZURE_OPENAI_API_KEY/);
  assert.throws(() => loadManagedAiConfig(entra({})), /exactly one/);
  assert.throws(() => loadManagedAiConfig(entra({ AZURE_AI_USE_AZURE_CLI: 'true', AZURE_AI_USE_MANAGED_IDENTITY: 'true' })), /exactly one/);
  assert.throws(() => loadManagedAiConfig(entra({ AZURE_AI_TENANT_ID: 'not-a-guid', AZURE_AI_USE_AZURE_CLI: 'true' })), /directory GUID/);
  assert.throws(() => loadManagedAiConfig(entra({ AZURE_AI_TENANT_ID: tenant, AZURE_AI_CLIENT_ID: client, AZURE_AI_CLIENT_CERTIFICATE: 'bm90IGEgcGVt' })), /PEM/);
  assert.throws(() => loadManagedAiConfig(settings({ AZURE_AI_USE_AZURE_CLI: 'true' })), /AZURE_OPENAI_AUTH=entra/);
  assert.throws(() => loadManagedAiConfig(settings({ AZURE_OPENAI_AUTH: 'token' })), /key or entra/);
});

test('Entra transport sends a bearer token, never a key, and a failed sign-in is a known non-dispatch', async t => {
  let captured: { apiKey: unknown; authorization: unknown } | undefined;
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) { /* drain */ }
    captured = { apiKey: request.headers['api-key'], authorization: request.headers.authorization };
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ score: 70, strengths: [], improvements: [], summary: 'Entra fixture.' }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const config = loadManagedAiConfig(settings({ AZURE_OPENAI_API_KEY: undefined, AZURE_OPENAI_AUTH: 'entra', AZURE_AI_USE_AZURE_CLI: 'true', AZURE_OPENAI_ENDPOINT: `http://127.0.0.1:${address.port}` }));
  assert.ok(config);
  const prompt = config.input.prompts.feedback;
  const input = {
    authority: config.input.id, policyHash: digest(encodePayload(config.input, 131072)), model: config.input.model,
    prompt: { ...prompt, hash: digest(prompt.text) },
    source: { kind: 'feedback', id: 'attempt-fixture', revision: 0, hash: digest('source'), contentVersion: digest('content') },
    data: { answer: 'Synthetic saved learner response.' },
  };
  const provider = new ManagedAiProvider(config.provider, async () => 'fixture-bearer-token');
  await provider.prepare();
  assert.equal((await provider.evaluate(input)).result.kind, 'feedback');
  assert.deepEqual(captured, { apiKey: undefined, authorization: 'Bearer fixture-bearer-token' });
  const failing = new ManagedAiProvider(config.provider, async () => { throw new Error('fixture sign-in failure'); });
  await assert.rejects(failing.prepare(), (error: { status?: number }) => error.status === 503);
});

test('Azure transport treats malformed, oversized or unavailable provider output as explicit failures', async t => {
  let mode: 'malformed' | 'oversized' | 'unavailable' = 'malformed';
  const server = createServer((_request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (mode === 'unavailable') {
      response.statusCode = 503;
      response.end(JSON.stringify({ error: 'fixture' }));
    } else if (mode === 'oversized') {
      response.end(JSON.stringify({ choices: [{ message: { content: 'x'.repeat(270_000) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
    } else {
      response.end(JSON.stringify({ choices: [{ message: { content: '{"score":1000}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const config = loadManagedAiConfig(settings({ AZURE_OPENAI_ENDPOINT: `http://127.0.0.1:${address.port}` }));
  assert.ok(config);
  const prompt = config.input.prompts.feedback;
  const input = {
    authority: config.input.id,
    policyHash: digest(encodePayload(config.input, 131072)),
    model: config.input.model,
    prompt: { ...prompt, hash: digest(prompt.text) },
    source: { kind: 'feedback', id: 'attempt-fixture', revision: 0, hash: digest('source'), contentVersion: digest('content') },
    data: { answer: 'Synthetic saved learner response.' },
  };
  const provider = new ManagedAiProvider(config.provider);
  await assert.rejects(provider.evaluate(input), error => error instanceof ManagedAiProviderError && error.code === 'invalid-response');
  mode = 'oversized';
  await assert.rejects(provider.evaluate(input), error => error instanceof ManagedAiProviderError && error.code === 'invalid-response');
  mode = 'unavailable';
  await assert.rejects(provider.evaluate(input), error => error instanceof ManagedAiProviderError && error.code === 'unavailable');
});

test('managed AI worker publishes validated feedback, measured cost and queue completion in one owned result', async t => {
  let calls = 0;
  const f = await fixture(t, {
    async evaluate(input) {
      calls += 1;
      assert.equal((input as { source: { kind: string } }).source.kind, 'feedback');
      const result = {
        kind: 'feedback' as const,
        output: {
          score: 84,
          strengths: ['States an atomic identifier invariant.'],
          improvements: ['Explain cache invalidation after redirect changes.'],
          summary: 'The saved answer has a clear durable core and needs a sharper cache lifecycle.',
        },
      };
      return { result, resultHash: digest(encodePayload(result)), actualCostMicros: 321 };
    },
  });
  const intent = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, f.request, f.aiConfig.costCeilingMicros);
  assert.equal(intent.providerEnabled, false);
  assert.deepEqual(await f.worker.processNext(), { state: 'completed', operationId: intent.operationId });
  assert.equal(calls, 1);
  const state = (await f.browser.bootstrap()).state;
  const saved = state.attempts.find(value => value.id === f.attempt.id);
  assert.equal(saved?.feedback?.source, 'ai');
  assert.equal(saved?.feedback?.score, 84);
  assert.equal(saved?.completed, true);
  const reservation = await f.db.prepare('SELECT state,actual_cost,result_hash FROM ai_usage_reservations WHERE id=?').get(intent.reservationId);
  assert.equal(reservation?.state, 'consumed');
  assert.equal(Number(reservation?.actual_cost), 321);
  assert.equal(reservation?.result_hash, digest(encodePayload({
    kind: 'feedback',
    output: {
      score: 84,
      strengths: ['States an atomic identifier invariant.'],
      improvements: ['Explain cache invalidation after redirect changes.'],
      summary: 'The saved answer has a clear durable core and needs a sharper cache lifecycle.',
    },
  })));
  const operation = await f.worker.jobs.operation(intent.operationId);
  assert.equal(operation.completedAt !== null, true);
  assert.equal(operation.receipt?.status, 'published');
});

test('published AI judgements are verified against the saved answer and the examiner receives the level rubric', async t => {
  let sent: { rubric?: { id: string; level: string; dimensions: { id: string; expectation: string }[] } } | undefined;
  const f = await fixture(t, {
    async evaluate(input) {
      sent = (input as { data: typeof sent }).data;
      const result = {
        kind: 'feedback' as const,
        output: {
          score: 61, strengths: ['Names an allocation invariant.'], improvements: ['Quantify the read load.'], summary: 'Synthetic judged feedback.',
          assessment: { dimensions: [
            { id: 'solution', rating: 'at' as const, evidence: ['a durable redirect lookup'], rationale: 'Names the lookup path.' },
            { id: 'depth', rating: 'above' as const, evidence: ['multi-region active-active replication'], rationale: 'Fabricated evidence.' },
          ] },
        },
      };
      return { result, resultHash: digest(encodePayload(result)), actualCostMicros: 100 };
    },
  });
  const intent = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, f.request, f.aiConfig.costCeilingMicros);
  assert.deepEqual(await f.worker.processNext(), { state: 'completed', operationId: intent.operationId });
  assert.equal(sent?.rubric?.id, 'design-v1');
  assert.equal(sent?.rubric?.level, 'Senior');
  assert.equal(sent?.rubric?.dimensions.length, 4);
  const assessment = (await f.browser.bootstrap()).state.attempts.find(value => value.id === f.attempt.id)?.feedback?.assessment;
  assert.equal(assessment?.judge, 'ai');
  assert.deepEqual(assessment?.dimensions.map(d => [d.id, d.rating, d.evidence]), [
    ['navigation', 'insufficient', []],
    ['solution', 'at', ['a durable redirect lookup']],
    ['depth', 'insufficient', []],
    ['communication', 'insufficient', []],
  ]);
  assert.equal(assessment?.verdict, 'below');
});

test('provider failure becomes an explicit unknown outcome and never fabricates or releases saved feedback', async t => {
  const f = await fixture(t, {
    async evaluate() {
      throw new Error('Synthetic provider connection ended after dispatch.');
    },
  });
  const intent = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, f.request, f.aiConfig.costCeilingMicros);
  assert.deepEqual(await f.worker.processNext(), { state: 'unknown', operationId: intent.operationId });
  const saved = (await f.browser.bootstrap()).state.attempts.find(value => value.id === f.attempt.id);
  assert.equal(saved?.feedback, undefined);
  assert.equal(saved?.completed, false);
  assert.equal((await f.db.prepare('SELECT state,actual_cost FROM ai_usage_reservations WHERE id=?').get(intent.reservationId))?.state, 'unknown');
  assert.equal((await f.worker.jobs.operation(intent.operationId)).completedAt, null);
});

test('owner deletion during provider I/O retires private input and records an unknown cost outcome without publishing', async t => {
  let enteredResolve: (() => void) | undefined;
  let releaseResolve: (() => void) | undefined;
  const entered = new Promise<void>(resolve => { enteredResolve = resolve; });
  const release = new Promise<void>(resolve => { releaseResolve = resolve; });
  const f = await fixture(t, {
    async evaluate() {
      enteredResolve?.();
      await release;
      const result = {
        kind: 'feedback' as const,
        output: {
          score: 80,
          strengths: ['Synthetic result after deletion.'],
          improvements: ['This result must not be published.'],
          summary: 'Retired owner result.',
        },
      };
      return { result, resultHash: digest(encodePayload(result)), actualCostMicros: 100 };
    },
  });
  const intent = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, f.request, f.aiConfig.costCeilingMicros);
  const pending = f.worker.processNext();
  await entered;
  await f.db.prepare('DELETE FROM users WHERE id=?').run(f.owner);
  releaseResolve?.();
  assert.deepEqual(await pending, { state: 'unknown', operationId: intent.operationId });
  const reservation = await f.db.prepare('SELECT state,user_id FROM ai_usage_reservations WHERE id=?').get(intent.reservationId);
  assert.deepEqual(reservation, { state: 'unknown', user_id: null });
  const snapshot = await f.db.prepare('SELECT user_id,payload FROM ai_input_snapshots WHERE reservation_id=?').get(intent.reservationId);
  assert.deepEqual(snapshot, { user_id: null, payload: null });
  assert.equal((await f.worker.jobs.operation(intent.operationId)).completedAt, null);
});

test('stale saved work cancels the known-undispatched native intent at zero cost without provider I/O', async t => {
  let calls = 0;
  const f = await fixture(t, {
    async evaluate() {
      calls += 1;
      throw new Error('The provider must not be called for stale saved work.');
    },
  });
  const intent = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, f.request, f.aiConfig.costCeilingMicros);
  assert.equal((await f.browser.request('/api/attempts', {
    id: f.attempt.id,
    revision: f.attempt.revision ?? 0,
    problemId: f.attempt.problemId,
    level: f.attempt.level,
    answer: `${f.attempt.answer} This newer saved explanation must remain authoritative.`,
    code: f.attempt.code,
    nodes: f.attempt.nodes,
    edges: f.attempt.edges,
    elapsed: f.attempt.elapsed,
  })).status, 200);
  assert.deepEqual(await f.worker.processNext(), { state: 'cancelled', operationId: intent.operationId });
  assert.equal(calls, 0);
  const reservation = await f.db.prepare('SELECT state,actual_cost,dispatched_at FROM ai_usage_reservations WHERE id=?').get(intent.reservationId);
  assert.equal(reservation?.state, 'released');
  assert.equal(Number(reservation?.actual_cost), 0);
  assert.equal(reservation?.dispatched_at, null);
  const saved = (await f.browser.bootstrap()).state.attempts.find(value => value.id === f.attempt.id);
  assert.match(saved?.answer ?? '', /newer saved explanation/);
  assert.equal(saved?.feedback, undefined);
});

test('compiled managed AI processor uses Prisma and Azure transport without development loaders', async t => {
  const server = createServer(async (_request, response) => {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({
        score: 86,
        strengths: ['Connects retries to an atomic allocation invariant.'],
        improvements: ['State the redirect cache freshness budget.'],
        summary: 'Compiled worker fixture feedback.',
      }) } }],
      usage: { prompt_tokens: 50, completion_tokens: 20 },
    }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const f = await fixture(t, {
    async evaluate() {
      throw new Error('The in-process provider must not run in the compiled CLI test.');
    },
  });
  const intent = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, f.request, f.aiConfig.costCeilingMicros);
  await f.worker.close();
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    NODE_ENV: 'production',
    DATABASE_URL: f.databaseUrl,
    ...settings({ AZURE_OPENAI_ENDPOINT: `http://127.0.0.1:${address.port}` }),
  };
  const result = await promisify(execFile)(process.execPath, ['dist-server/ai/cli.js', 'process'], { env, timeout: 20_000 });
  assert.deepEqual(JSON.parse(result.stdout), { event: 'managed-ai.operations.processed', completed: 1 });
  const saved = (await f.browser.bootstrap()).state.attempts.find(value => value.id === f.attempt.id);
  assert.equal(saved?.feedback?.score, 86);
  assert.equal((await f.worker.jobs.operation(intent.operationId)).receipt?.status, 'published');
});

test('the coding simulator assistant replies into the project log, and project review receives the whole conversation', async t => {
  const inputs: { kind: string; data: Record<string, unknown> }[] = [];
  const f = await fixture(t, {
    async evaluate(input) {
      const envelope = input as { source: { kind: string }; data: Record<string, unknown> };
      inputs.push({ kind: envelope.source.kind, data: envelope.data });
      const result = envelope.source.kind === 'tutor'
        ? { kind: 'tutor' as const, output: { text: 'Sort by start, then merge while the next start is within the current end.' } }
        : { kind: 'project' as const, output: { score: 70, strengths: ['Verified the assistant output.'], improvements: ['Name a remaining risk.'], summary: 'Synthetic review.',
          assessment: { dimensions: [{ id: 'verification', rating: 'at' as const, evidence: ['I tested nested intervals and rejected the first suggestion'] }] } } };
      return { result, resultHash: digest(encodePayload(result)), actualCostMicros: 10 };
    },
  });
  const problem = 'merge-intervals';
  assert.equal((await f.browser.request('/api/projects', { problemId: problem, title: 'Simulator fixture', files: [{ path: 'solve.js', content: 'function solve(input) { return input; }\n' }] })).status, 200);
  const project = (await f.browser.bootstrap()).state.projects[0];
  const local = await f.browser.request(`/api/projects/${project.id}/assistant`, { text: 'Without changing the input array, merge overlapping intervals; expected output is sorted.' });
  assert.equal(local.status, 200);
  const recorded = (await f.browser.bootstrap()).state.projects[0].assistant;
  assert.deepEqual(recorded?.map(turn => [turn.role, turn.source]), [['candidate', undefined], ['assistant', 'rubric']]);
  assert.equal((await f.browser.bootstrap()).state.chat.length, 0);

  const messageId = randomUUID();
  await new StateRepository(f.db).mutate(f.owner, state => {
    state.chat.push({ id: messageId, role: 'user', text: 'Given solve.js, propose the merge loop only.', createdAt: new Date().toISOString(), projectId: project.id, context: 'Task: Merge overlapping intervals' });
    state.projects[0].assistant = [...state.projects[0].assistant!, { id: messageId, role: 'candidate', text: 'Given solve.js, propose the merge loop only.', createdAt: new Date().toISOString() }];
  });
  const tutor = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, { ...f.request, key: randomUUID(), kind: 'tutor', sourceId: messageId, expectedRevision: 0 }, f.aiConfig.costCeilingMicros);
  assert.deepEqual(await f.worker.processNext(), { state: 'completed', operationId: tutor.operationId });
  assert.equal(inputs[0].data.task, 'Task: Merge overlapping intervals');
  let state = (await f.browser.bootstrap()).state;
  assert.equal(state.chat.filter(message => message.role === 'assistant').length, 0);
  assert.equal(state.projects[0].assistant?.at(-1)?.source, 'ai');
  assert.match(state.projects[0].assistant?.at(-1)?.text ?? '', /Sort by start/);

  const saved = state.projects[0];
  assert.equal((await f.browser.request(`/api/projects/${saved.id}/save`, { revision: saved.revision, files: [{ path: 'solve.js', content: 'function solve(input) { return [...input].sort((a, b) => a[0] - b[0]); }\n' }],
    explanation: 'I tested nested intervals and rejected the first suggestion because it mutated the input array.', verification: 'Ran the example checks locally.' })).status, 200);
  state = (await f.browser.bootstrap()).state;
  const review = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, { ...f.request, key: randomUUID(), kind: 'project', sourceId: state.projects[0].id, expectedRevision: state.projects[0].revision }, f.aiConfig.costCeilingMicros);
  assert.deepEqual(await f.worker.processNext(), { state: 'completed', operationId: review.operationId });
  const log = inputs[1].data.assistantLog as { role: string; text: string }[];
  assert.deepEqual(log.map(turn => turn.role), ['candidate', 'assistant', 'candidate', 'assistant']);
  assert.equal((inputs[1].data.rubric as { id: string }).id, 'ai-collaboration-v1');
  const assessment = (await f.browser.bootstrap()).state.projects[0].feedback?.assessment;
  assert.equal(assessment?.rubric, 'ai-collaboration-v1');
  assert.deepEqual(assessment?.dimensions.find(d => d.id === 'verification')?.evidence, ['I tested nested intervals and rejected the first suggestion']);
});

async function mockFixture(t: TestContext, provider: ManagedAiProviderClient) {
  const f = await fixture(t, provider);
  assert.equal((await f.browser.request('/api/mocks', { problemId: 'short-links', company: 'Meta', level: 'Senior', length: 3, mode: 'exam' })).status, 200);
  const id = (await f.browser.bootstrap()).state.mocks[0].id;
  // Route-level AI is not configured in this fixture, so the session is switched to the AI examiner directly.
  await new StateRepository(f.db).mutate(f.owner, state => { state.mocks[0].grader = 'ai'; });
  const mock = async () => (await f.browser.bootstrap()).state.mocks.find(value => value.id === id)!;
  const answer = async (text: string) => {
    const current = await mock();
    assert.equal((await f.browser.request(`/api/mocks/${id}/draft`, { revision: current.revision, answer: text, integrity: { pastes: 0, focusLosses: 0 } })).status, 200);
    return mock();
  };
  const enqueue = async () => f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs,
    { ...f.request, key: randomUUID(), kind: 'mock', sourceId: id, expectedRevision: (await mock()).revision }, f.aiConfig.costCeilingMicros);
  return { ...f, id, mock, answer, enqueue };
}

const turnOne = 'First, requirements: users create short links and anyone resolves them. I assume 10k redirects per second at peak.';
const turnTwo = 'A counter encoded in base62 avoids collisions instead of hashing, and a cache absorbs the read path in front of the table.';
const turnThree = 'To summarize, it is a cache-first read path over a small authoritative mapping, sharded by code.';

test('a mock interview asks AI follow-ups about the answer and the examiner grades the whole transcript once', async t => {
  const sent: { phase: string; prompt: string; data: Record<string, unknown> }[] = [];
  const f = await mockFixture(t, {
    async evaluate(input) {
      const envelope = input as { prompt: { version: string }; data: Record<string, unknown> & { phase: string } };
      sent.push({ phase: envelope.data.phase, prompt: envelope.prompt.version, data: envelope.data });
      const result = envelope.data.phase === 'follow-up'
        ? { kind: 'mock' as const, output: { question: sent.length === 1 ? 'You assumed 10k redirects per second: how does that shape your storage choice?' : 'Why base62 over a hash, and what does it reveal?', dimension: 'depth' } }
        : { kind: 'mock' as const, output: { score: 72, strengths: ['Quantified load.'], improvements: ['Handle failures.'], summary: 'Solid navigation and design across the interview; depth is thin.',
          assessment: { dimensions: [
            { id: 'navigation', rating: 'at' as const, evidence: ['I assume 10k redirects per second at peak'], rationale: 'Quantified scale in turn one.' },
            { id: 'solution', rating: 'at' as const, evidence: ['a cache absorbs the read path in front of the table'], rationale: 'Turn two names the read path.' },
            { id: 'depth', rating: 'below' as const, evidence: ['A counter encoded in base62 avoids collisions instead of hashing'], rationale: 'One trade-off, no failure handling.', advice: 'Say what breaks first at ten times the load and how you would detect it.' },
            { id: 'communication', rating: 'above' as const, evidence: ['multi-region failover drills every quarter'], rationale: 'Fabricated.' },
          ] } } };
      return { result, resultHash: digest(encodePayload(result)), actualCostMicros: 50 };
    },
  });
  await f.answer(turnOne);
  const first = await f.enqueue();
  assert.deepEqual(await f.worker.processNext(), { state: 'completed', operationId: first.operationId });
  let mock = await f.mock();
  assert.equal(mock.turns.length, 1);
  assert.equal(mock.question, 'You assumed 10k redirects per second: how does that shape your storage choice?');
  assert.equal(mock.turns[0].feedback.source, 'rubric');
  assert.ok(mock.exam && mock.exam.turnStartedAt > mock.createdAt);
  assert.equal(mock.turns[0].exam?.limitSeconds, 600);
  assert.equal(sent[0].phase, 'follow-up');
  assert.equal(sent[0].prompt, 'managed-ai-interviewer-v1');
  assert.equal(sent[0].data.answer, turnOne);
  assert.equal((sent[0].data.exercise as { id: string }).id, 'short-links');
  assert.ok(!JSON.stringify(sent[0].data).includes('"keywords":'));

  await f.answer(turnTwo);
  const second = await f.enqueue();
  assert.deepEqual(await f.worker.processNext(), { state: 'completed', operationId: second.operationId });
  assert.deepEqual((sent[1].data.transcript as { answer: string }[]).map(turn => turn.answer), [turnOne]);

  mock = await f.answer(turnThree);
  await assert.rejects(f.enqueue(), (error: { status?: number }) => error.status === 409);
  assert.equal((await f.browser.request(`/api/mocks/${f.id}/advance`, { revision: mock.revision })).status, 200);
  mock = await f.mock();
  assert.ok(mock.completedAt);
  assert.equal(mock.assessment, undefined);

  const grade = await f.enqueue();
  assert.deepEqual(await f.worker.processNext(), { state: 'completed', operationId: grade.operationId });
  assert.equal(sent[2].phase, 'grade');
  assert.equal(sent[2].prompt, 'managed-ai-examiner-v3');
  assert.deepEqual((sent[2].data.transcript as { answer: string }[]).map(turn => turn.answer), [turnOne, turnTwo, turnThree]);
  assert.equal((sent[2].data.exercise as { id: string }).id, 'short-links');
  const assessment = (await f.mock()).assessment;
  assert.equal(assessment?.scope, 'session');
  assert.equal(assessment?.judge, 'ai');
  assert.equal(assessment?.summary, 'Solid navigation and design across the interview; depth is thin.');
  assert.deepEqual(assessment?.dimensions.map(d => [d.id, d.rating]), [['navigation', 'at'], ['solution', 'at'], ['depth', 'below'], ['communication', 'insufficient']]);
  assert.equal(assessment?.dimensions.find(d => d.id === 'depth')?.advice, 'Say what breaks first at ten times the load and how you would detect it.');
  assert.equal(assessment?.dimensions.find(d => d.id === 'navigation')?.advice, undefined);
  await assert.rejects(f.enqueue(), (error: { status?: number }) => error.status === 409);
});

test('newer saved work supersedes an AI follow-up: it is settled at its measured cost, not left unknown, and never applied', async t => {
  let enteredResolve: (() => void) | undefined, releaseResolve: (() => void) | undefined;
  const entered = new Promise<void>(resolve => { enteredResolve = resolve; });
  const release = new Promise<void>(resolve => { releaseResolve = resolve; });
  const f = await mockFixture(t, {
    async evaluate() {
      enteredResolve?.();
      await release;
      const result = { kind: 'mock' as const, output: { question: 'A late follow-up that must not replace the rubric question.' } };
      return { result, resultHash: digest(encodePayload(result)), actualCostMicros: 40 };
    },
  });
  const mock = await f.answer(turnOne);
  const intent = await f.enqueue();
  const pending = f.worker.processNext();
  await entered;
  assert.equal((await f.browser.request(`/api/mocks/${f.id}/advance`, { revision: mock.revision })).status, 200);
  const advanced = await f.mock();
  releaseResolve?.();
  assert.deepEqual(await pending, { state: 'completed', operationId: intent.operationId });
  assert.deepEqual(await f.mock(), advanced);
  assert.notEqual(advanced.question, 'A late follow-up that must not replace the rubric question.');
  const reservation = await f.db.prepare('SELECT state,actual_cost FROM ai_usage_reservations WHERE id=?').get(intent.reservationId);
  assert.equal(reservation?.state, 'consumed');
  assert.equal(Number(reservation?.actual_cost), 40);
  assert.equal((await f.worker.jobs.operation(intent.operationId)).receipt?.status, 'superseded');
});

test('unusable provider output with measured usage settles at that cost and frees the member, without publishing', async t => {
  let calls = 0;
  const f = await fixture(t, {
    async evaluate(input) {
      calls += 1;
      if (calls === 1) throw new ManagedAiProviderError('invalid-response', 'Synthetic invalid output.', { actualCostMicros: 77, resultHash: digest('unusable') });
      const result = { kind: 'feedback' as const, output: { score: 70, strengths: [], improvements: [], summary: 'Second attempt.' } };
      assert.ok(input);
      return { result, resultHash: digest(encodePayload(result)), actualCostMicros: 10 };
    },
  });
  const first = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, f.request, f.aiConfig.costCeilingMicros);
  assert.deepEqual(await f.worker.processNext(), { state: 'rejected', operationId: first.operationId });
  const reservation = await f.db.prepare('SELECT state,actual_cost FROM ai_usage_reservations WHERE id=?').get(first.reservationId);
  assert.deepEqual([reservation?.state, Number(reservation?.actual_cost)], ['consumed', 77]);
  assert.equal((await f.worker.jobs.operation(first.operationId)).receipt?.status, 'rejected');
  assert.equal((await f.browser.bootstrap()).state.attempts.find(value => value.id === f.attempt.id)?.feedback, undefined);
  const second = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, { ...f.request, key: randomUUID() }, f.aiConfig.costCeilingMicros);
  assert.deepEqual(await f.worker.processNext(), { state: 'completed', operationId: second.operationId });
});

test('a dispatch with no possible outcome is settled at its cost ceiling after the margin, so it stops blocking the member', async t => {
  let fail = true;
  const f = await fixture(t, {
    async evaluate() {
      if (fail) throw new Error('Synthetic connection lost after dispatch.');
      const result = { kind: 'feedback' as const, output: { score: 70, strengths: [], improvements: [], summary: 'After settlement.' } };
      return { result, resultHash: digest(encodePayload(result)), actualCostMicros: 10 };
    },
  });
  const lost = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, f.request, f.aiConfig.costCeilingMicros);
  assert.deepEqual(await f.worker.processNext(), { state: 'unknown', operationId: lost.operationId });
  fail = false;
  const blocked = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, { ...f.request, key: randomUUID() }, f.aiConfig.costCeilingMicros);
  assert.equal((await f.worker.processNext())?.state, 'cancelled', 'An unresolved outcome holds the member concurrency slot.');
  assert.equal(await f.worker.settleAbandoned(), 0, 'A recent dispatch is not settled.');
  // The worker's margin is ten minutes; a one-second margin stands in for it here.
  await new Promise(resolve => setTimeout(resolve, 1200));
  assert.equal(await f.worker.settleAbandoned(1000), 1);
  const settled = await f.db.prepare('SELECT state,actual_cost,cost_ceiling FROM ai_usage_reservations WHERE id=?').get(lost.reservationId);
  assert.equal(settled?.state, 'consumed');
  assert.equal(Number(settled?.actual_cost), Number(settled?.cost_ceiling));
  assert.equal(await f.worker.settleAbandoned(1000), 0);
  assert.equal((await f.worker.jobs.operation(lost.operationId)).completedAt, null);
  assert.ok(blocked);
  const next = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, { ...f.request, key: randomUUID() }, f.aiConfig.costCeilingMicros);
  assert.deepEqual(await f.worker.processNext(), { state: 'completed', operationId: next.operationId });
});

test('an examiner that sends null for an omitted rationale or advice is still valid output', () => {
  const output = { score: 60, strengths: [], improvements: [], summary: 'Synthetic.', assessment: { dimensions: [
    { id: 'navigation', rating: 'at', evidence: ['quoted words here'], rationale: null, advice: null },
  ] } };
  const parsed = managedAiResultSchema.parse({ kind: 'mock', output });
  assert.ok('assessment' in parsed.output);
  assert.equal(verifyJudgedAssessment(rubricFor('system-design'), 'Senior', parsed.output.assessment!.dimensions, 'quoted words here').dimensions[0].advice, undefined);
});

test('examiner gradings are sampled three times and combined by median; a model cannot supply its own samples', async t => {
  let calls = 0;
  const ratings = ['below', 'above', 'at'] as const;
  const server = createServer(async (request, response) => {
    for await (const _chunk of request) { /* drain */ }
    const rating = ratings[calls++ % 3];
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ score: 70, strengths: [], improvements: [], summary: `Graded ${rating}.`,
      assessment: { dimensions: [{ id: 'navigation', rating, evidence: ['I assume 10k reads per second'] }] } }) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const config = loadManagedAiConfig(settings({ AZURE_OPENAI_ENDPOINT: `http://127.0.0.1:${address.port}` }));
  assert.ok(config);
  const envelope = (kind: 'mock' | 'feedback', data: Record<string, unknown>) => ({
    authority: config.input.id, policyHash: digest(encodePayload(config.input, 131072)), model: config.input.model,
    prompt: { ...config.input.prompts.mock, hash: digest(config.input.prompts.mock.text) },
    source: { kind, id: 'mock-fixture', revision: 0, hash: digest('source'), contentVersion: null }, data,
  });
  const provider = new ManagedAiProvider(config.provider);
  const graded = await provider.evaluate(envelope('mock', { phase: 'grade' }));
  assert.equal(calls, 3);
  const output = graded.result.output as { samples?: { dimensions: { rating: string }[] }[] };
  assert.deepEqual(output.samples?.map(sample => sample.dimensions[0].rating), ['below', 'above', 'at']);
  const median = verifyJudgedSamples(rubricFor('system-design'), 'Senior', output.samples!.map(sample => sample.dimensions as Parameters<typeof verifyJudgedSamples>[2][number]), 'I assume 10k reads per second.');
  assert.equal(median.dimensions[0].rating, 'at');
  await provider.evaluate(envelope('mock', { phase: 'follow-up' })).catch(() => undefined);
  assert.equal(calls, 4, 'An interviewer follow-up is a single call.');
  assert.throws(() => modelResultSchema.parse({ kind: 'feedback', output: { score: 1, strengths: [], improvements: [], summary: 'x', samples: [{ dimensions: [] }] } }));
});

test('a busy concurrency slot is waited for instead of cancelling the request', async t => {
  let calls = 0;
  const f = await fixture(t, {
    async evaluate() {
      calls += 1;
      const result = { kind: 'feedback' as const, output: { score: 70, strengths: [], improvements: [], summary: 'After the slot freed.' } };
      return { result, resultHash: digest(encodePayload(result)), actualCostMicros: 10 };
    },
  }, { capacityWaitSeconds: 10 });
  const intent = await f.worker.inputs.enqueue(f.worker.usage, f.worker.jobs, f.request, f.aiConfig.costCeilingMicros);
  assert.equal(await f.worker.usage.dispatchBusy(f.owner), false);
  // Another worker holds the slot for two seconds.
  const freeAt = Date.now() + 2000, real = f.worker.usage.dispatchBusy.bind(f.worker.usage);
  f.worker.usage.dispatchBusy = async owner => Date.now() < freeAt || real(owner);
  const started = Date.now();
  assert.deepEqual(await f.worker.processNext(), { state: 'completed', operationId: intent.operationId });
  assert.ok(Date.now() - started >= 1500, 'The worker waited for the slot instead of cancelling.');
  assert.equal(calls, 1);
});
