# 73 - Full code review (2026-12-19)

A review of the whole repository for security issues, correctness gaps, dead
code and inaccurate documentation, done after the ClearBar rename and the
core-loop work in [#70](https://github.com/huangyingting/ClearBar/issues/70).

## How it was reviewed

- **Dependencies:** `npm audit` reports 0 known vulnerabilities, for
  production and development dependencies alike.
- **Secrets:** no keys, tokens or private keys in tracked files or in history.
- **Injection:**
  - SQL is parameterized everywhere. The only `${…}` interpolations are fixed
    projections, clocks and casts.
  - No `dangerouslySetInnerHTML` is used.
  - The one `new Function` runs learner code inside a sandboxed, opaque-origin
    iframe with a `connect-src 'none'` policy and a two-second worker timeout.
- **API routes:** all 133 were inventoried. Member mutations go through
  shared helpers that check the session and CSRF. The unauthenticated setup and
  sign-in routes check origin and rate limits instead. Owner-scoped data is queried by owner. Staff routes require a
  fresh TOTP-backed staff session. The worker tick uses a constant-time token
  comparison. The Stripe webhook verifies signatures and timestamps. Media is
  served from an allowlist.
- **Sessions:** HttpOnly, `SameSite=Lax` and `Secure` cookies, hashed session
  tokens, and scrypt password hashes with a dummy hash for unknown accounts.

## Fixed

| Finding | Severity | Fix |
|---|---|---|
| Public authentication rate limits (sign-in, registration, reset, invitations, setup) keyed on the first `X-Forwarded-For` entry, which the client controls. Behind a proxy that appends to the header, a client could choose a new bucket for each request. The operated Caddy overwrites the header, so production was not exposed; self-hosted installs could be. | Medium | `clientAddress` reads `X-Forwarded-For` from the right, skips the `TRUST_PROXY` hops, and uses the first other address (`server/account-admission/guard.ts`, with unit tests). |
| No clickjacking protection. Staff, account and setup pages could be framed. | Medium | Every response carries `Content-Security-Policy` (`frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'` plus the OAuth providers), `X-Frame-Options: DENY`, `nosniff`, a same-origin referrer policy and a `Permissions-Policy` (`next.config.ts`, with a browser test). |
| HSTS lasted one day. | Low | One year at the edge ([58](58-canonical-https-ingress.md)). |
| The exam countdown could show more than the turn limit (10:01), because server time is known only to the second. This failed CI. | Low | The countdown is capped at the limit. |
| Members could not delete a mock interview. The archive stops at 100 interviews, which a heavy user can reach. | Gap | `DELETE /api/mocks/:id` and a Delete action on the report. An AI result for a deleted interview settles as superseded rather than unknown. |
| Dead code: an unused test email sink with its global, an obsolete media-copy script, and five unused exports. 23 unused imports and locals. | Cleanup | Removed. `tsc --noUnusedLocals` is clean outside tests. |
| The README said the site was behind a 503 and described "topic-adaptive three/five-turn" mocks. Its AI example used a retired model and key authentication. `.env.example` taught the password-on-terminal bootstrap and omitted `PRIVATE_BETA_PRO_ACCESS`. PREMIUM-WORKFLOWS described the old keyword follow-ups. The FAQ described the old heuristic. | Docs | Corrected to the live invite-only beta, the AI interviewer and whole-interview grading, Entra ID configuration, and the setup link. |

## Not changed, with reasons

- **The script policy is not restricted yet.** The Next.js App Router injects
  inline scripts, and the code runner needs `'unsafe-eval'` and blob workers.
  A nonce-based `script-src` needs middleware-generated nonces and a separate
  origin for the runner, so it is a project of its own. React escaping,
  `object-src 'none'` and `base-uri 'self'` limit the current exposure.
- **Invitation administration does not require MFA.** This is deliberate, as
  documented in [70](70-azure-private-beta-activation.md): a new
  administrator must be able to invite before enrolling TOTP. After setup, the
  first administrator lands on Account with a prompt to turn on two-step
  verification.
- **Password hashing.** scrypt uses N=2^14, r=8, which meets the interactive
  baseline. Hashes carry their own parameters, so the cost can be raised later
  without a migration.
- **A busy AI concurrency slot cancels a request instead of queueing it.**
  Mock interviews then fall back to the rubric follow-up, so nobody is blocked,
  and grading can be retried. A waiting queue would be better at higher
  traffic.
- **Product metrics load every interview into memory.** This is fine at beta
  scale, but should become SQL aggregates before a public launch.
