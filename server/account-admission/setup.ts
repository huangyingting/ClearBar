import type { Database } from '../db/connection';
import { prismaConnection } from '../db/prisma';
import { HttpError } from '../http-error';
import { bootstrapAdminAccount } from './bootstrap';
import { getPublicAppOrigin } from './links';
import { generateOpaqueToken, hashOpaqueToken, validatePasswordPolicy } from './passwords';
import { isValidEmail, normalizeEmail } from './policy';

/**
 * First administrator for a self-hosted install that is reachable from the
 * internet. A fresh install must not belong to whoever finds it first, so the
 * web setup page does nothing without a one-time link that only the server
 * operator can mint, from a shell on the host:
 *
 * - the link carries 256 bits of randomness, of which only a hash is stored;
 * - it expires after 30 minutes, works once, and minting another replaces it;
 * - the token travels in the URL fragment, which browsers never send to the
 *   server, so it stays out of access logs, proxies and Referer headers;
 * - it works only while no administrator exists, and claiming it is atomic;
 * - the owner chooses their own password in the browser, so no generated
 *   credential is ever written to a file, a log or a shell history.
 */
export const setupLinkMinutes = 30;
const lock = 'instance-setup';

/** Whether any account currently holds an unexpired administrator role. */
export async function administratorExists(db: Database) {
  const row = await db.prepare(`SELECT EXISTS (
    SELECT 1 FROM (
      SELECT DISTINCT ON (user_id) state, starts_at, ends_at FROM staff_role_events
      WHERE role='administrator' ORDER BY user_id, created_at DESC, id DESC
    ) latest WHERE state='granted' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp()
  ) AS present`).get();
  return row?.present === true;
}

export async function setupStatus(db: Database = prismaConnection()) {
  return { required: !await administratorExists(db) };
}

/** Mints the only valid setup link; the token is returned once and never stored. */
export async function mintSetupLink(db: Database = prismaConnection(), minutes = setupLinkMinutes) {
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440) throw new Error('A setup link lasts 5 to 1,440 minutes.');
  const token = generateOpaqueToken();
  const expiresAt = await db.transaction(async () => {
    await db.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?,0))').get(lock);
    if (await administratorExists(db)) {
      throw new Error('An administrator already exists. Invite more people from /admin/invitations, or use npm run bootstrap:admin to recover access.');
    }
    await db.prepare('DELETE FROM instance_setup_links WHERE consumed_at IS NULL').run();
    const row = await db.prepare(`INSERT INTO instance_setup_links(token_hash, expires_at)
      VALUES (?, clock_timestamp() + (? * interval '1 minute')) RETURNING expires_at`).get(hashOpaqueToken(token), minutes);
    return new Date(String(row?.expires_at));
  });
  return { url: `${getPublicAppOrigin()}/setup#${token}`, expiresAt };
}

export type SetupClaim = { token: string; email: string; name?: string | null; password: string };

/**
 * Claims the link and creates the first administrator. Input is validated
 * before the link is consumed, so a typo does not burn it; a link that was
 * consumed but whose account could not be created must be minted again.
 */
export async function claimSetupLink(input: SetupClaim, db: Database = prismaConnection()) {
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
  const password = validatePasswordPolicy(input.password);
  if (!password.ok) throw new HttpError(400, password.message);
  const name = input.name?.trim().slice(0, 60) || undefined;
  const tokenHash = hashOpaqueToken(input.token);
  await db.transaction(async () => {
    await db.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?,0))').get(lock);
    if (await administratorExists(db)) throw new HttpError(409, 'Setup is already complete. Sign in instead.');
    const claimed = await db.prepare(`UPDATE instance_setup_links SET consumed_at=clock_timestamp()
      WHERE token_hash=? AND consumed_at IS NULL AND expires_at>clock_timestamp() RETURNING token_hash`).get(tokenHash);
    if (!claimed) throw new HttpError(403, 'This setup link is invalid, expired or already used. Mint a new one on the server with npm run setup:link.');
  });
  const admin = await bootstrapAdminAccount({ email, name, password: password.value, actorRef: 'setup-link' });
  await db.prepare('UPDATE instance_setup_links SET consumed_by=? WHERE token_hash=?').run(admin.userId, tokenHash);
  return admin;
}
