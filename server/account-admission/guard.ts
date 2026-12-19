import { BlockList, isIP } from 'node:net';
import { assertCsrf } from '../auth/csrf';
import { currentManagedAuthSession } from '../auth/session';
import type { Database } from '../db/connection';
import { prismaConnection } from '../db/prisma';
import { HttpError } from '../http-error';
import { IdentityLimits } from '../identity/limits';
import { currentStaffRoles } from '../next/staff';
import { getPublicAppOrigin } from './links';
import { normalizeEmail } from './policy';
import { resolveSessionOriginAndSecret } from './session';

/**
 * The client address for rate limits. X-Forwarded-For is read from the right:
 * entries added by the proxies listed in TRUST_PROXY are skipped, and the first
 * other address is the client as the trusted ingress saw it. The leftmost
 * entries are whatever the client sent and are never trusted, so a client
 * cannot pick its own rate-limit bucket.
 */
export function clientAddress(request: Request, env: Readonly<Record<string, string | undefined>> = process.env): string {
  const trusted = new BlockList();
  for (const entry of (env.TRUST_PROXY ?? '').split(',').map(value => value.trim()).filter(Boolean)) {
    const [address, prefix] = entry.split('/'), family = isIP(address);
    if (!family) continue;
    const type = family === 4 ? 'ipv4' : 'ipv6';
    if (prefix === undefined) trusted.addAddress(address, type);
    else trusted.addSubnet(address, Number(prefix), type);
  }
  const hops = (request.headers.get('x-forwarded-for') ?? '').split(',').map(value => value.trim()).filter(value => isIP(value));
  for (let index = hops.length - 1; index >= 0; index -= 1) {
    if (!trusted.check(hops[index], isIP(hops[index]) === 4 ? 'ipv4' : 'ipv6')) return hops[index];
  }
  return hops[0] ?? '127.0.0.1';
}

export async function enforcePublicAuthRateLimit(
  request: Request,
  bucketSuffix: string,
): Promise<Response | null> {
  const resolved = resolveSessionOriginAndSecret();
  if (!resolved) return null;
  const ip = clientAddress(request);
  const decision = await new IdentityLimits(prismaConnection(), resolved.secret).consume(
    'network',
    `${bucketSuffix}:${ip}`,
  );
  if (!decision.allowed) {
    return Response.json(
      {
        error: 'rate_limited',
        message: 'Too many authentication attempts. Try again shortly.',
      },
      {
        status: 429,
        headers: {
          'Cache-Control': 'private, no-store',
          'Retry-After': String(decision.retryAfter),
        },
      },
    );
  }
  return null;
}

export function assertMutationOriginOrCsrf(
  request: Request,
  session: Awaited<ReturnType<typeof currentManagedAuthSession>>,
): void {
  if (request.headers.get('X-CSRF-Token')) {
    assertCsrf(request, session);
    return;
  }
  const originHeader = request.headers.get('origin')?.trim();
  if (originHeader) {
    let requestOrigin: string | null = null;
    try {
      requestOrigin = new URL(request.url).origin;
    } catch {
      requestOrigin = null;
    }
    const allowedOrigins = new Set<string>([getPublicAppOrigin()]);
    if (requestOrigin) allowedOrigins.add(requestOrigin);
    const resolved = resolveSessionOriginAndSecret();
    if (resolved) allowedOrigins.add(resolved.origin);
    if (!allowedOrigins.has(originHeader)) {
      throw new HttpError(403, 'Cross-origin mutation request rejected.');
    }
  }
}

/**
 * Failed sign-ins per account, across all addresses, so that a password spray
 * from many addresses cannot try more than 30 passwords for one account every
 * 15 minutes. Only failures count, and a correct password is still refused
 * while the account is throttled, so the limit cannot be bypassed by guessing.
 */
export async function passwordLoginThrottled(email: string) {
  const resolved = resolveSessionOriginAndSecret();
  if (!resolved || !email) return null;
  const blocked = await new IdentityLimits(prismaConnection(), resolved.secret).exhausted('account-security', `password-login:${normalizeEmail(email)}`);
  return blocked && Response.json(
    { error: 'rate_limited', message: 'Too many sign-in attempts for this account. Try again later, or reset your password.' },
    { status: 429, headers: { 'Cache-Control': 'private, no-store', 'Retry-After': String(blocked.retryAfter) } },
  );
}

export async function recordFailedPasswordLogin(email: string) {
  const resolved = resolveSessionOriginAndSecret();
  if (!resolved || !email) return;
  await new IdentityLimits(prismaConnection(), resolved.secret).consume('account-security', `password-login:${normalizeEmail(email)}`);
}

export async function requireInvitationAdmin(request: Request, mutation = false) {
  const session = await currentManagedAuthSession(request);
  if (!session) {
    throw new HttpError(401, 'Authentication required.');
  }
  if (session.status !== 'active' || session.user.emailVerified === null) {
    throw new HttpError(403, 'Administrator access requires an active verified account.');
  }
  if (mutation) {
    assertMutationOriginOrCsrf(request, session);
  }
  const db = prismaConnection();
  const roles = await currentStaffRoles(db, session.userId);
  if (!roles.includes('administrator')) {
    throw new HttpError(403, 'Administrator access required.');
  }
  // Invitations grant access to the product, so they need the same two-step
  // verification as staff work.
  if (!await hasFreshMfa(db, session)) {
    throw new HttpError(403, 'Invitation administration needs two-step verification. In Account, turn on an authenticator or confirm a current code; it stays valid for ten minutes.');
  }
  return session;
}

const mfaFreshnessMs = 10 * 60_000;

/** An enrolled authenticator, confirmed within the last ten minutes on this session. */
export async function hasFreshMfa(db: Database, session: { tokenHash: string; userId: string }) {
  return Boolean(await db.prepare(`SELECT 1 AS ok FROM managed_totp_credentials t
    JOIN managed_sessions m ON m.token=?
    WHERE t.user_id=? AND t.status='active'
      AND m.mfa_at > floor(extract(epoch from clock_timestamp())*1000)::bigint - ?`).get(session.tokenHash, session.userId, mfaFreshnessMs));
}
