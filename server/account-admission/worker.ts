import { acknowledgeAccountEmail, claimNextAccountEmail, type ClaimedAccountEmail } from './email';
import { loadAccountMailSender, type AccountMailSender } from './mail-config';

/**
 * Hands a claimed message to sendmail's queue. The outbox id is the idempotency
 * key, so a retried hand-off can never queue a second copy; `sent` here means
 * sendmail accepted it for delivery (its outcome is in the worker's logs).
 */
async function handOffToSendmail(
  message: ClaimedAccountEmail,
  config: Extract<AccountMailSender, { provider: 'sendmail' }>,
  send: typeof fetch,
  signal?: AbortSignal,
): Promise<{ status: 'sent' | 'failed' | 'unconfirmed'; error?: string }> {
  let response: Response;
  try {
    response = await send(new URL('/v1/messages', config.url).toString(), {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: message.to, subject: message.subject, text: message.text, idempotencyKey: `clearbar:${message.id}` }),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
      redirect: 'error',
    });
  } catch {
    return { status: 'unconfirmed', error: 'sendmail did not acknowledge the hand-off. Reconcile before resending.' };
  }
  await response.body?.cancel();
  if (response.status === 200 || response.status === 202) return { status: 'sent' };
  return { status: response.status >= 500 || response.status === 408 ? 'unconfirmed' : 'failed',
    error: `sendmail returned HTTP ${response.status}. Review before resending.` };
}

export async function deliverAccountEmail(
  message: ClaimedAccountEmail,
  config: AccountMailSender,
  send: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<{ status: 'sent' | 'failed' | 'unconfirmed'; error?: string }> {
  if (config.provider === 'sendmail') return handOffToSendmail(message, config, send, signal);
  let response: Response;
  try {
    response = await send('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': message.id },
      body: JSON.stringify({ from: config.from, to: [message.to], subject: message.subject, text: message.text, html: message.html }),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
      redirect: 'error',
    });
  } catch {
    return { status: 'unconfirmed', error: 'Provider acknowledgement was not received. Reconcile before resending.' };
  }
  if (!response.ok) {
    await response.body?.cancel();
    return { status: response.status >= 500 || response.status === 408 ? 'unconfirmed' : 'failed',
      error: `Email provider returned HTTP ${response.status}. Review provider delivery evidence before resending.` };
  }
  try {
    const result: unknown = await response.json();
    if (result && typeof result === 'object' && 'id' in result && typeof result.id === 'string' && result.id.length > 0) {
      return { status: 'sent' };
    }
  } catch {
    return { status: 'unconfirmed', error: 'Provider accepted the request without a readable receipt. Reconcile before resending.' };
  }
  return { status: 'unconfirmed', error: 'Provider accepted the request without a delivery receipt. Reconcile before resending.' };
}

export async function processAccountMailBatch(signal?: AbortSignal, send: typeof fetch = fetch) {
  const config = loadAccountMailSender();
  if (!config) throw new Error('Account email delivery is not enabled.');
  const counts = { sent: 0, failed: 0, unconfirmed: 0 };
  for (let index = 0; index < 25 && !signal?.aborted; index++) {
    const claimed = await claimNextAccountEmail();
    if (!claimed) break;
    const result = await deliverAccountEmail(claimed, config, send, signal);
    const acknowledged = await acknowledgeAccountEmail({ id: claimed.id, claimToken: claimed.claimToken, ...result });
    if (!acknowledged) throw new Error('The email delivery lease changed. Reconcile the provider outcome before retrying.');
    counts[result.status]++;
    if (result.status !== 'sent') console.error(JSON.stringify({ event: 'account-mail.delivery-review-required', id: claimed.id, status: result.status }));
  }
  return counts;
}
