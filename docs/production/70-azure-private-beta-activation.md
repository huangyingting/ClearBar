# Azure private-beta activation

**Status: activated on 2026-10-22** at
<https://interview.genisisiq.com>, on the approved existing Azure Southeast Asia
guest. This is an invite-only, free private beta, not a paid/public-production
launch or a claim of complete privacy, recovery or accessibility certification.

## Promoted release

| Evidence | Value |
| --- | --- |
| Application commit | `95d5bfa6a57e2969aeed467ca0e47a7d13124ce5` |
| Successful Application CI run | `39695236579` |
| Immutable CI artifact | `12391430972` |
| Artifact name | `compiled-release-95d5bfa6a57e2969aeed467ca0e47a7d13124ce5` |
| Downloaded ZIP SHA-256 | `dabb05c4480f9baf6bb7686c3f683e6b69fc5968d9a2d069215c49d9a8152153` |
| Runtime image ID | `sha256:a3ba4cf0f7ad554adabb14135d4e8d55319c8689367dd91a2257a70b3bba0262` |
| Application migrations | 42, with exact released checksums verified |
| Maintained queue count | 13 |

The application JavaScript was not rebuilt from source on the guest. The exact
successful CI ZIP was checksum-verified, its paths were restricted to the release
allowlist, and the runtime image was built with the reviewed
`deploy/azure-vm/Dockerfile.release`. Deployment tooling was fetched from the same
commit and checked against its local reviewed file hashes.

ZIP extraction under a private `umask 077` initially made the copied files
unreadable to the image's non-root user. The migration failed before changing
the database. Artifact directories were normalized to `0755` and files to
`0644`, then the image was rebuilt from the same verified bytes and UID 1000
read access was checked. Preserve non-root readability during future extraction;
do not apply those public artifact modes to private configuration or credentials.

## Activated boundary

- The Next.js application and privacy worker are enabled under systemd, with
  read-only, capability-dropped, resource-limited containers.
- The application listens only on `127.0.0.1:10006`. Existing shared Caddy
  configuration and sibling services were not changed.
- PostgreSQL runtime access has DML/queue authority, not superuser, role creation,
  database creation or schema creation authority.
- Registration requires an administrator invitation. Public signup is disabled;
  password-based invited registration does not require outbound email.
- Google/Facebook, outbound account mail, billing, managed AI, telemetry and
  community publishing remain disabled. No placeholder provider credentials
  were installed and no email was sent.
- The obsolete identity-worker unit was disabled and removed; its previous unit
  remains only in the private predeployment rollback snapshot.

The operator/controller is the approved owner, `huangyingting`; participants
must be at least 18, as in the deployment template. The privacy contact is the
application's signed-in `/support` flow, including its existing restricted-account
support access. It is not an unauthenticated contact channel or external helpdesk.
Requests and replies remain in-app, without email delivery or a response-time
promise.

The configured retention notice explicitly says records remain until reviewed
deletion completes and that physical erasure has no automated schedule. Deletion
has the implemented seven-day cooling-off period, with completion blocked pending
the required external/retention/recovery review; no completion date is promised.
The existing no-backup/no-RPO/no-RTO private-beta warning remains visible. These
bounded operational notices do not establish a jurisdiction-specific legal policy.

## Owner access and invitations

The real initial owner account was created by the compiled deployment CLI, not
through HTTP or a demo-data seed. Its login identifier is the authenticated
deployment owner's GitHub noreply alias, not a newly invented private inbox.
Outbound delivery to that identifier is not assumed.

The generated login identifier and password are stored **only on the VM** in:

```text
/etc/interview-studio/bootstrap-admin.credentials
```

That file and `runtime.env`, `service.env`, `migrate.env` and the database pgpass
files are root-owned and mode `0600`. Read the credentials only through private
administrator access to the VM; never copy them into repository files, issue
comments, chat, CI output or public logs.

1. Sign in at `/login`, then change the generated password in Account.
2. Enroll app-owned TOTP in Account before using the MFA-protected staff console.
   Since 2026-12-19 invitation administration also requires an active
   authenticator confirmed within the last ten minutes on the current session,
   in addition to an active verified account and an unexpired administrator role.
3. Use `/admin/invitations` to create expiring, email-bound invitations. With mail
   disabled, share each returned acceptance link privately with its intended
   recipient; do not publish it.
4. Remove the bootstrap credential file after the owner has changed and safely
   retained the password. Keep session/MFA keys stable across releases.

The bootstrap administrator grant is time-limited, not permanent. Review and
renew authorized administration through the reviewed deployment/staff workflow
before its expiry. A real contact inbox and provider credentials can be
configured privately later; neither is fabricated for this deployment.

## Operated evidence

The existing database contained zero accounts and zero community posts. A
root-only configuration/unit snapshot and encrypted custom-format database dump
were taken before migration under:

```text
/var/backups/interview-studio/pre-95d5bfa/
```

Migrations 38-42 preserved the existing account/post counts and content-version
snapshot count. No authored training material was edited or removed.

Observed after activation:

- Public HTTPS, `/api/ready` and anonymous `/api/bootstrap` return HTTP 200.
- Bootstrap truthfully reports invitation-only password admission and the
  disabled optional services.
- The owner can sign in with secure HttpOnly session cookies. Anonymous
  administration is denied, invitation listing is role-authorized, and the
  staff-session endpoint rejects a session without enrolled/fresh TOTP.
- Application and privacy-worker restart succeeded; the same authenticated owner
  session remained valid and its preparation workspace stayed empty.
- The deployment smoke session was explicitly revoked. Final counts were one
  real owner, zero demo users, zero posts, zero invitations and zero sessions.
- A real Chromium browser loaded the landing, login, privacy, support, learning,
  introductory lesson and community pages without JavaScript/API failures. Both
  self-hosted fonts loaded, all seven disciplines appeared, and the landing
  reflowed at 320 CSS pixels.
- Both supervised containers remained healthy, enabled and active.
- The encrypted predeployment dump decrypted completely, matched its original
  archive listing and parsed through `pg_restore` without connecting to a
  database. This is not a claim of a live recovery rehearsal or a maintained,
  off-host backup service.

## Rollback and follow-on configuration

The previous operated state was a hardened HTTPS 503, not a serving compatible
Next.js release. If this release fails, stop and disable only the application and
privacy-worker units; the unchanged Caddy site returns its existing hardened 503.
Do not downgrade the schema or start an old incompatible image against migration
42. Restoring the predeployment snapshot would discard subsequent user data and
requires an explicitly reviewed maintenance/recovery decision.

Keep this one-time local recovery snapshot private; it does not replace an
off-host backup/retention policy. The USD 200 shared-host budget and existing
ingress were not expanded.

Authentic Google/Facebook acceptance, a verified email sender, externally
reachable privacy/recovery contact, complete physical erasure, independently
reviewed content/accessibility and any paid/public-production expansion remain
separate work. Do not enable those features merely because the private upstream
is now serving.

## Release a3fbde3 (2026-11-27)

Promoted `a3fbde3ad3a36569a0358f20bcadd82eafa2256b`: assessment, exam
conditions, readiness, the verified AI examiner, judge evaluation,
post-interview reports, peer review, live peer mocks and the coding simulator.
Owner approvals are in [71](71-owner-approvals.md).

| Evidence | Value |
| --- | --- |
| Successful Application CI run | `45952180640` |
| CI artifact | `15178206287`, SHA-256 `5ad18a808851ad8981350beef9b643f8781f9558cc9f2f23de08f48be928e284` (verified locally and on the guest) |
| Runtime image ID | `sha256:154e9e2754ebe522ea35aafe28a1627dec8456600edd5964f17f06648947e7c9` |
| Application migrations | 44 (adds 43 reports/peer reviews and 44 live peer mocks) |
| Rollback snapshot | `/var/backups/interview-studio/pre-a3fbde3`: custom-format dump and listing, row counts, previous `release.env` and `service.env`, unit hashes |

Transfer: the guest has no inbound SSH, and policy disables public storage
access, so the exact CI zip was published as a temporary public pre-release
asset. The guest downloaded it, the checksum was verified against the CI
digest, and the release and tag were then deleted. The repository and its CI
artifacts are already public. Paths were restricted to the artifact allowlist
and normalized to `0755`/`0644` for non-root reads, and the image was built
with the reviewed `Dockerfile.release`, whose hash was checked. Installed units
were compared with the release commit before the cutover: four were identical,
and the AI worker was new.

Configuration changes, all root-only `0600`:
- `COMMUNITY_WRITES_ENABLED=true`, `PEER_PRACTICE_ENABLED=true`.
- Managed AI with the `interview-studio-ai` certificate identity. The
  certificate is `/etc/interview-studio/ai-client.pem`; it was generated on
  the guest, and only its public part was registered.

Before the cutover, a one-shot container from the new image obtained a token
and completed a chat request (HTTP 200).

Observed after the cutover:
- Preflight reports `ai: true`, `community: managed`, `peerPractice: true`
  and 44 migrations.
- Public `/api/ready`, `/evaluation`, `/peer-mocks` and `/interview-reports`
  return 200, and anonymous bootstrap reports the approved capabilities and
  consent notice.
- The app, the privacy worker and the new AI worker are active and healthy.
  The old release's recurring "Durable job infrastructure failed" messages
  stopped (#69).
- Row counts are unchanged (one owner account).

During the window, the host's `unattended-upgrade` restarted PostgreSQL at
06:54:45Z, which affected sibling databases too. The app and privacy worker
recovered on their own; systemd restarted the AI worker once.

Rollback: the schema is now at 44, so do not start the 752cfc7 image against
it. Restoring the dump discards later data and needs an explicit decision.

## Release 75f596c (2026-11-27)

Promoted `75f596c509c94abeb3642719737708210be539a5`: the reworked core-loop
interface ([UX review](../UX-REVIEW-2026-11.md)), exam focus mode, the updated
privacy notice and landing page, and private-beta Pro access.

| Evidence | Value |
| --- | --- |
| Successful Application CI run | `45989588670` |
| CI artifact | `15194495629`, SHA-256 `05498bab13e8d16fc7210fb84aaed4994d30460859434bb95548e6ab19b4eeaa` (verified locally and on the guest; the temporary transfer release was deleted afterwards) |
| Runtime image ID | `sha256:5a860eaa33df938cb61eaec12533c76c00199aee33df6970fa859d80fc6deacc` |
| Application migrations | 44 (unchanged; re-verified by the migrate unit) |
| Rollback snapshot | `/var/backups/interview-studio/pre-75f596c` |

Configuration changed: `PRIVATE_BETA_PRO_ACCESS=true`. The backfill issued
the audited `promotion`/`pro-v1` grant (2026-11-27 to 2027-05-26) to 1 of 1
active accounts.

Observed after the cutover:
- Preflight is ready.
- Public `/`, `/privacy`, `/evaluation`, `/peer-mocks`, `/interview-reports`
  and `/premium/mock` return 200.
- A real browser shows the new landing copy and a privacy notice that states
  the live AI processing and peer sharing, with no JavaScript errors.
- All three containers are healthy on `75f596c`, with no error lines.

`systemctl enable --now` does not restart a running unit, so the AI worker
briefly stayed on the previous image until an explicit restart. Future
cutovers restart it explicitly.

Rollback to `a3fbde3` is image-only (same schema): restore `release.env` and
`service.env` from the snapshot, then restart the three units.

## Release 552d33a (2026-11-28)

Promoted `552d33a044be0afed97776341f8ea084d896c534`: the landing page no longer
claims an examiner that "never flatters you"; it describes the mechanism. The
approvals record now includes the owner's confirmation of beta Pro access and
the scope of the AI ceilings.

| Evidence | Value |
| --- | --- |
| Successful Application CI run | `46113742553` |
| CI artifact | `15251490469`, SHA-256 `32cbb7e61bb4fea87ae6d0187bb0a40db27a736b8f81cad15ef825541dfe2e6f` (verified locally and on the guest; the transfer release was deleted) |
| Application migrations | 44 (unchanged) |
| Rollback snapshot | `/var/backups/interview-studio/pre-552d33a` |

All three containers are healthy on `552d33a`, and the live landing page shows
the corrected wording.

**Signed-in production check:** a session using the bootstrap administrator
credentials was opened and read on the guest (nothing printed or copied). It
showed:
- `access: pro`, with `mock.create`, `project.create` and `plan.create`
  allowed;
- AI, peer practice and managed community enabled;
- the peer and report APIs returning 200.

The session was then signed out and confirmed cleared, and no data was
written.

**Credential exposure:** while checking the credentials file layout, a
redaction filter failed and the bootstrap password appeared in the operator
session's tool output. It was not committed or logged by the application.
The owner should change the password in Account and then delete
`/etc/interview-studio/bootstrap-admin.credentials` (step 4 above).

## Release 9c95da1 (2026-12-19)

Promoted `9c95da120f99998d09d6b83a5d75f9056e2fd17b`, the core-loop pass in
[#70](https://github.com/huangyingting/ClearBar/issues/70):
- whole-interview grading and an AI interviewer;
- settlement of unresolved AI outcomes;
- readiness that counts only hard-to-fake evidence;
- an examiner evaluated on whole interviews, adversarial answers and repeat
  runs;
- a full-length exam with a hard time limit;
- usage policy `sandbox-ai-usage-v2`.

Managed AI moved to `gpt-6-luna` on `icsuaoaieus2`
([71](71-owner-approvals.md#amendment-of-2026-12-18-the-core-interview-loop)).

The VM had been deallocated since 2026-12-17. It was started at the owner's
request, and all three services came back healthy on `552d33a` before the
cutover.

| Evidence | Value |
| --- | --- |
| Successful Application CI run | `50418356753` |
| CI artifact | `17280299300`, SHA-256 `05cdecaf576b2e217908b2b89595fe3ac59956e1869c1c545139d40663c4dd6d` (verified locally and on the guest; the transfer release and tag were deleted) |
| Runtime image ID | `sha256:2ccc66f54f173407b22b8cc943fc5b4114d11207a041e6131464548a462e2d47` |
| Application migrations | 44 (unchanged) |
| Rollback snapshot | `/var/backups/interview-studio/pre-9c95da1` |

Identity: the `interview-studio-ai` app registration in tenant `cda45820-…`
(application ID `4c56f0df-9854-4118-ac56-e462ac719890`) holds only Cognitive
Services OpenAI User on `icsuaoaieus2`. Only the public part of the existing
VM certificate was registered on it (SHA-256 fingerprint `3B:D0:57:52:…:64:D9:BE`,
expiring 2027-11-27); the private key stayed root-only on the guest. Before the
cutover, a one-shot container from the new image obtained a token with that
certificate and completed a JSON-mode chat request to `gpt-6-luna-2026-09-22`
(HTTP 200, 2.3 s).

The cutover rewrote the managed AI settings in `service.env` to the new
endpoint, deployment, revision, prices, tenant, client and notice. It then
restarted all three units and re-ran the private-beta backfill, which was
idempotent: 1 of 1 accounts.

Observed after the cutover:
- Preflight reports `ai: true`, `community: managed`, `peerPractice: true`
  and 44 migrations.
- All three containers are healthy on `9c95da1`, with no error lines in the
  first minutes.
- `/api/ready`, `/`, `/evaluation`, `/premium/mock`, `/privacy` and
  `/interview-reports` return 200.
- Anonymous bootstrap reports model `gpt-6-luna`, consent
  `sandbox-ai-usage-v2`, 200 monthly units and the updated notice.
- The ledger now retains usage policies v1 and v2 and input policies v2 and
  v3. There were no reservations, so no window kept v1 limits.

No signed-in interview was run against production, so the owner's account
has no test data. The first real interview exercises the interviewer and the
examiner end to end.

Rollback to `552d33a` is image-only (same schema): restore `release.env` and
`service.env` from the snapshot, then restart the three units. Sessions
created by this release carry fields the older strict state schema rejects,
so roll forward instead once members have used it.

## Release d8db2cf (2026-12-19)

Promoted `d8db2cf02fce94f1e6bb3667fd206fa3b0c178aa`: one-time setup links for the
first administrator ([72](72-first-administrator.md),
[#77](https://github.com/huangyingting/ClearBar/issues/77)).

| Evidence | Value |
| --- | --- |
| Successful Application CI run | `50431678540` |
| CI artifact | `17287346352`, SHA-256 `028a22ab11778614484eaafce31dafbc6ce17bb147b8c0fae55c5560942d11bc` (verified locally and on the guest; the transfer release and tag were deleted) |
| Runtime image ID | `sha256:1518a92c292a46032fd5c8527184b98a0c67960a92019c058fe1a5e0e3c13948` |
| Application migrations | 45 (adds `instance_setup_links`) |
| Rollback snapshot | `/var/backups/interview-studio/pre-d8db2cf` |

Observed after the cutover:
- Preflight reports 45 migrations and `administrator: true`.
- All three containers are healthy on `d8db2cf`, with no error lines.
- `/setup` returns 200 and `GET /api/setup` reports `{"required":false}`.
- A claim with a made-up token is refused with 409, because setup is complete.
- `setup-cli.js status` inside the app container agrees, `setup-cli.js link`
  refuses because an administrator exists, and `instance_setup_links` is empty.

Rollback: the schema is now at 45, and earlier releases refuse to start
against a newer migration history, so do not start the `9c95da1` image against
it. Roll forward instead. Restoring the pre-cutover dump discards later data and
needs an explicit decision.

## Administrator sign-in email (2026-12-19)

At the owner's request, the administrator's sign-in email changed from the
GitHub no-reply alias to the owner's own address, in one checked transaction on
the guest. It updated `users.email`, `managed_accounts.contact_email` and the
password identity's email. The transaction first refused to proceed unless
exactly one account matched and the new address was unused.

Verification:
- Sign-in with the old address returns 401.
- Sign-in with the new address returns 200, and the session holds the
  administrator role.
- The session was signed out afterwards.

The staff audit trail has no action for an email change, so this record is the
audit entry. The password is unchanged; the owner still needs to change it in
Account before the credentials file is deleted.

**Credential exposure closed (2026-12-19).**
- The owner changed the administrator password in Account (recorded
  2026-12-19 03:46 UTC) and enrolled TOTP, with one authenticator and 10
  recovery codes.
- `/etc/interview-studio/bootstrap-admin.credentials` was then removed with
  `shred -u -z`. No backup snapshot contains a copy.
- The two copies of the old password in the local operator session transcript
  were overwritten in place.

The leaked password no longer works.

## Release dcdab67 (2026-12-19)

Promoted `dcdab67081f6fe940bb8979f29cc0a5aaa80690c`: the hardening from the
full code review ([73](73-code-review-2026-12.md)). This covers rate-limit
keys, security headers, a strict nonce script policy with the code runner on
`/runner`, MFA for invitation administration, a per-account sign-in limit,
bounded request bodies, scrypt p=5, AI capacity waiting, SQL product signals,
and deleting your own mock interviews. No migration.

| Evidence | Value |
| --- | --- |
| Successful Application CI run | `50457117002` |
| CI artifact | `17297797452`, SHA-256 `54ffeb36288b8392ebdb0958e850e0b40761413875396008d10ab284416dd7c8` (verified locally and on the guest; the transfer release and tag were deleted) |
| Runtime image ID | `sha256:354de8ad2d0e4b4e22c523b7a3ed0f1d9af717e628c623dea95132ce7999edd7` |
| Application migrations | 45 (unchanged) |
| Rollback snapshot | `/var/backups/interview-studio/pre-dcdab67` |

The cutover left `service.env` unchanged. The managed AI stays on
`gpt-6-luna`. The migrate, preflight and AI-worker units were reinstalled, with
only their names and documentation links changed. The Caddy site now sends
HSTS for one year. The previous site file is at
`/var/backups/interview-studio/interview.caddy.before-hsts`.

Observed after the cutover:
- Preflight reports 45 migrations, AI enabled and `administrator: true`.
- All three containers are healthy on `dcdab67`, with no error lines.
- Pages carry a per-request nonce with `'strict-dynamic'`.
- `/runner` carries its own policy with `X-Frame-Options: SAMEORIGIN`.
- `/`, `/login`, `/learn`, `/practice/code` and `/setup` load in Chromium
  without CSP violations.
- A 20 KB sign-in body is refused.

Rollback: there is no schema change, so restoring `release.env` from the
snapshot and restarting the services returns to `d8db2cf`. That release lacks
these security fixes, so roll forward if possible.

## Release v0.2.1 (889be25, 2026-12-21)

The first promotion from an automatic GitHub release
([74](74-branches-and-releases.md)). The VM downloaded `clearbar-v0.2.1.zip`
from the release and checked it against the published SHA-256, so no temporary
transfer release was needed. The release includes:
- the interview whiteboard with click-to-connect ([#79](https://github.com/huangyingting/ClearBar/issues/79));
- Prisma 7 with the pg driver adapter;
- pg-boss 12.43 and Next.js 16.5.3;
- release images without OpenSSL.

There is no migration.

| Evidence | Value |
| --- | --- |
| Release | [v0.2.1](https://github.com/huangyingting/ClearBar/releases/tag/v0.2.1), built by Application CI on `889be256ddee1541adeabcac91810d4035e7c019` |
| Release asset | `clearbar-v0.2.1.zip`, SHA-256 `c8a0cc0a06639339af5bafff8756a1011e2c2c15a0f9e4e4c1845bcae040ddde` (verified locally and on the guest) |
| Runtime image ID | `sha256:562745ac5ce85edc45a3ee7b082812291c007e3f9c8d0c518c85cd440dec2b15` |
| Application migrations | 45 (unchanged) |
| Rollback snapshot | `/var/backups/interview-studio/pre-889be25` |

Before the cutover, production held no whiteboards, practice diagrams or
peer-mock boards in the old format (one mock interview, none with a board), so
nothing needed clearing for the new whiteboard schema. `service.env` was left
unchanged.

Observed after the cutover:
- Preflight reports 45 migrations, AI enabled and `administrator: true`.
- All three containers are healthy on `889be25`, with no error lines. The AI
  worker reports `gpt-6-luna`.
- A wrong-password sign-in returns 401, which shows Prisma 7 serving queries
  through the adapter.
- `/`, `/login`, `/learn`, `/practice/system-design`, `/practice/code` and
  `/setup` load in Chromium without CSP violations or page errors.
- HSTS (one year), `X-Frame-Options: DENY` and the nonce script policy are in
  place.

Rollback: there is no schema change. Restoring `release.env` from the snapshot
and restarting the services returns to `dcdab67`. That release predates the
whiteboard format change, but production holds no boards, so rolling back is
safe.
