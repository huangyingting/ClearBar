import { BlockList, isIP } from 'node:net';
import { assertCsrf } from '../auth/csrf';
import { currentManagedAuthSession } from '../auth/session';
import { prismaConnection } from '../db/prisma';
import { HttpError } from '../http-error';
import { IdentityLimits } from '../identity/limits';
import { currentStaffRoles } from '../next/staff';
import { getPublicAppOrigin } from './links';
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
  return session;
}
