import { emptyState } from '../../../shared/domain';
import { configuredSocialProviders, loadAuthSettings } from '../../../server/auth/config';
import { communityParticipationEnabled, peerPracticeEnabled } from '../../../server/next/capabilities';
import { isAccountEmailDeliveryConfigured } from '../../../server/account-admission/email';
import { getAccountAdmissionMode } from '../../../server/account-admission/policy';
import { issueCsrf } from '../../../server/auth/csrf';
import { authUserFromManagedSession, currentManagedAuthSession } from '../../../server/auth/session';
import { prismaConnection } from '../../../server/db/prisma';
import { StateRepository } from '../../../server/db/state-repository';
import { Entitlements } from '../../../server/entitlements';
import { nextBillingCapability } from '../../../server/next/billing';
import { nextAiCapability } from '../../../server/next/ai';
import { currentStaffRoles } from '../../../server/next/staff';
import { loadParticipantPolicy } from '../../../server/participant-policy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const db = prismaConnection();
    const session = await currentManagedAuthSession(request);
    const user = session ? authUserFromManagedSession(session) : null;
    const csrf = await issueCsrf(request, session);
    const active = user?.identity?.status === 'active';
    const billing = nextBillingCapability();
    const ai = nextAiCapability();
    const participantPolicy = loadParticipantPolicy();
    const auth = loadAuthSettings();
    if (process.env.NODE_ENV === 'production' && !auth) {
      throw new Error('Authentication is not configured.');
    }
    if (process.env.NODE_ENV === 'production' && !participantPolicy) {
      throw new Error('The operated participant policy is not configured.');
    }
    const [state, access, staffRoles] = await Promise.all([
      user && active ? new StateRepository(db).read(user.id) : Promise.resolve(emptyState()),
      new Entitlements(db).view(user?.id ?? null),
      user && active ? currentStaffRoles(db, user.id) : Promise.resolve([]),
    ]);
    return Response.json({
      user,
      state,
      capabilities: {
        ai: Boolean(ai),
        commerce: 'disabled',
        community: communityParticipationEnabled() ? 'managed' : 'read-only',
        peerPractice: peerPracticeEnabled(),
        aiModel: ai?.model ?? null,
        ...(ai ? { aiPolicy: ai } : {}),
        fieldMetrics: false,
        auth: {
          mode: 'managed',
          system: 'authjs',
          providers: configuredSocialProviders(auth),
          legacyLink: false,
          securityLifecycle: Boolean(auth),
          admissionMode: getAccountAdmissionMode(),
          emailDelivery: isAccountEmailDeliveryConfigured(),
        },
        ...(staffRoles.length ? { staff: { roles: staffRoles } } : {}),
        ...(participantPolicy ? { participantPolicy } : {}),
        ...(billing ? { billing } : {}),
        access,
      },
      csrf: csrf.token,
    }, {
      headers: {
        'Cache-Control': 'private, no-store',
        ...(csrf.cookie ? { 'Set-Cookie': csrf.cookie } : {}),
      },
    });
  } catch (error) {
    console.error(JSON.stringify({ event: 'bootstrap.failed', reason: error instanceof Error ? error.name : 'unknown' }));
    return Response.json({ error: 'The ClearBar is unavailable. Try again later.' }, {
      status: 503,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }
}
