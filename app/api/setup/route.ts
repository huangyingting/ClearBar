import { enforcePublicAuthRateLimit } from '../../../server/account-admission/guard';
import { getPublicAppOrigin } from '../../../server/account-admission/links';
import { applySessionCookies, createDirectDatabaseSession } from '../../../server/account-admission/session';
import { claimSetupLink, setupStatus } from '../../../server/account-admission/setup';
import { prismaClient } from '../../../server/db/prisma';
import { HttpError } from '../../../server/http-error';
import { readJson, routeError } from '../../../server/next/response';

export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'private, no-store' };

/** Whether this install still needs its first administrator; reveals nothing else. */
export async function GET() {
  try {
    return Response.json(await setupStatus(), { headers: noStore });
  } catch (error) {
    return routeError(error, 'setup.status.failed');
  }
}

/** Claims the operator's one-time setup link and signs the new administrator in. */
export async function POST(request: Request) {
  try {
    const origin = request.headers.get('origin');
    if (origin && origin !== getPublicAppOrigin() && origin !== new URL(request.url).origin) {
      throw new HttpError(403, 'Cross-origin setup request rejected.');
    }
    const limited = await enforcePublicAuthRateLimit(request, 'instance-setup');
    if (limited) return limited;
    const body = await readJson(request, 4096) as Record<string, unknown>;
    const text = (value: unknown) => typeof value === 'string' ? value : '';
    const admin = await claimSetupLink({ token: text(body?.token), email: text(body?.email), name: text(body?.name) || null, password: text(body?.password) });
    const identity = await prismaClient().managed_accounts.findUnique({ where: { user_id: admin.userId }, select: { contact_identity_id: true } });
    const headers = new Headers(noStore);
    if (identity?.contact_identity_id) {
      applySessionCookies(headers, await createDirectDatabaseSession({ userId: admin.userId, identityId: identity.contact_identity_id }));
    }
    console.log(JSON.stringify({ event: 'setup.administrator.claimed', created: admin.created }));
    return Response.json({ ok: true, authenticated: !!identity?.contact_identity_id }, { status: 201, headers });
  } catch (error) {
    return routeError(error, 'setup.claim.failed');
  }
}
