import { setTimeout as delay } from 'node:timers/promises';
import type { Database } from '../db/connection';
import { HttpError } from '../http-error';
import { DurableJobs, LostJobClaim, type JobClaim } from '../jobs';
import { SandboxInputs, SandboxUsage } from '../usage';
import type { ManagedAiConfig } from './config';
import { ManagedAiProvider, ManagedAiProviderError } from './provider';

const dispatchedEvidence = {
  actor: 'managed-ai-worker',
  reason: 'The bounded managed AI provider request started for this exact native intent.',
};
const unknownEvidence = {
  actor: 'managed-ai-worker',
  reason: 'The managed AI provider or publication outcome requires explicit reconciliation.',
};
const cancelledEvidence = {
  actor: 'managed-ai-worker',
  reason: 'The native intent was not dispatched because its saved admission was no longer valid.',
};
const completionEvidence = {
  actor: 'managed-ai-worker',
  reason: 'The validated managed AI result and measured provider usage were published atomically.',
};
const rejectedEvidence = {
  actor: 'managed-ai-worker',
  reason: 'The provider answered with measured usage but unusable output; its cost was settled and nothing was published.',
};
const abandonedEvidence = {
  actor: 'managed-ai-worker',
  reason: 'No provider outcome can still arrive for this dispatch, so it was settled at its cost ceiling without publishing.',
};
/** The provider deadline is 45 seconds; well after it, no outcome can still arrive for a dispatch. */
export const abandonedDispatchMs = 10 * 60_000;
/** How long a claim waits for a free concurrency slot before giving up. */
const capacityWaitSeconds = 120;

export interface ManagedAiProviderClient {
  evaluate: ManagedAiProvider['evaluate'];
  prepare?: ManagedAiProvider['prepare'];
}

export class ManagedAiWorker {
  private constructor(
    private readonly db: Database,
    readonly usage: SandboxUsage,
    readonly inputs: SandboxInputs,
    readonly jobs: DurableJobs,
    private readonly provider: ManagedAiProviderClient,
    private readonly capacityWaitSeconds: number,
  ) {}

  static async open(
    db: Database,
    config: ManagedAiConfig,
    provider: ManagedAiProviderClient = new ManagedAiProvider(config.provider),
    options: { capacityWaitSeconds?: number } = {},
  ) {
    const usage = await SandboxUsage.open(db, config.usage);
    const inputs = await SandboxInputs.open(db, config.input);
    const jobs = await DurableJobs.open(db, true);
    return new ManagedAiWorker(db, usage, inputs, jobs, provider, options.capacityWaitSeconds ?? capacityWaitSeconds);
  }

  async runClaim(claim: JobClaim, signal?: AbortSignal) {
    const operation = await this.jobs.assertReservedAiClaim(this.usage, claim, signal);
    const admission = await this.usage.assertNativeOperation(operation);
    if (admission.state === 'dispatched' || admission.state === 'unknown') {
      if (admission.state === 'dispatched') {
        await this.usage.markNativeUnknown(this.db, operation, unknownEvidence);
      }
      await this.jobs.fail(claim, 'reconciliation-required');
      return { state: 'unknown' as const, operationId: operation.id };
    }
    if (admission.state !== 'reserved') {
      throw new LostJobClaim();
    }
    let dispatched = false;
    try {
      const prepared = await this.inputs.prepare(this.usage, this.jobs, admission.owner, operation.id);
      await this.provider.prepare?.();
      await this.waitForCapacity(claim, admission.owner, signal);
      await this.usage.markNativeDispatched(this.db, operation, dispatchedEvidence);
      dispatched = true;
      await this.jobs.assertReservedAiClaim(this.usage, claim, signal);
      const completion = await this.provider.evaluate(prepared.input, signal);
      let publication: { kind: string; sourceId: string; revision: number | null; superseded?: true } | undefined;
      await this.jobs.finishReservedAi(this.usage, claim, async (db, current) => {
        await this.usage.completeNative(db, current, {
          resultHash: completion.resultHash,
          actualCostMicros: completion.actualCostMicros,
          evidence: completionEvidence,
        }, async () => {
          publication = await this.inputs.publish(admission.owner, current.id, completion.result);
        });
        if (!publication) throw new Error('Managed AI publication did not produce a receipt.');
        const { superseded, ...receipt } = publication;
        return { status: superseded ? 'superseded' : 'published', ...receipt, resultHash: completion.resultHash };
      }, signal);
      return { state: 'completed' as const, operationId: operation.id };
    } catch (error) {
      if (dispatched && error instanceof ManagedAiProviderError && error.measured) {
        const measured = error.measured;
        await this.jobs.finishReservedAi(this.usage, claim, async (db, current) => {
          await this.usage.completeNative(db, current, { ...measured, evidence: rejectedEvidence }, async () => undefined);
          return { status: 'rejected', reason: error.code, resultHash: measured.resultHash };
        }, signal);
        return { state: 'rejected' as const, operationId: operation.id };
      }
      if (!dispatched && error instanceof HttpError) {
        await this.jobs.cancelReservedAi(this.usage, admission.owner, admission.reservationId, cancelledEvidence);
        return { state: 'cancelled' as const, operationId: operation.id };
      }
      if (dispatched) {
        await this.usage.markNativeUnknown(this.db, operation, unknownEvidence);
        await this.jobs.fail(claim, 'reconciliation-required');
        return { state: 'unknown' as const, operationId: operation.id };
      }
      throw error;
    }
  }

  /**
   * A busy slot is waited for, not treated as failure: the claim is kept alive
   * for up to two minutes while other calls finish. If the slot is still busy,
   * dispatch refuses and the request is released at zero cost as before.
   */
  private async waitForCapacity(claim: JobClaim, owner: string, signal?: AbortSignal) {
    for (let attempt = 0; attempt < this.capacityWaitSeconds && await this.usage.dispatchBusy(owner); attempt += 1) {
      if (attempt % 10 === 0) await this.jobs.reservedAiHeartbeat(this.usage, claim, signal);
      await delay(1000, undefined, { signal });
    }
  }

  /** Settles dispatches whose outcome can no longer arrive, so they stop holding concurrency. */
  async settleAbandoned(olderThanMs = abandonedDispatchMs) {
    let settled = 0;
    for (const id of await this.usage.abandonedNative(olderThanMs)) {
      try {
        await this.usage.settleAbandonedNative(this.db, await this.jobs.operation(id), olderThanMs, abandonedEvidence);
        settled += 1;
      } catch (error) {
        if (!(error instanceof HttpError)) throw error;
      }
    }
    return settled;
  }

  private lastSweep = 0;
  async processNext(signal?: AbortSignal) {
    if (Date.now() - this.lastSweep >= 60_000) {
      this.lastSweep = Date.now();
      await this.settleAbandoned();
    }
    const claim = await this.jobs.claim('ai.evaluate');
    return claim ? this.runClaim(claim, signal) : null;
  }

  close() {
    return this.jobs.close();
  }
}
