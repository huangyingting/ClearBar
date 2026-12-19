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

## Second round: items first left open

The first round left five items open. All five are now fixed, and a second
pass found four more.

| Finding | Severity | Fix |
|---|---|---|
| The script policy allowed any inline script. The App Router injects inline scripts, and the code runner needed `'unsafe-eval'` and blob workers on the application origin. | Medium | `proxy.ts` issues a fresh nonce per request, and pages run under `script-src 'self' 'nonce-…' 'strict-dynamic'` with no `'unsafe-eval'`. The runner document moved from `srcdoc` to `/runner`, which keeps its own policy in a response header inside the opaque-origin sandbox ([47](47-bounded-browser-example-runner.md)). Pages are rendered per request so the nonce reaches every script. A browser test fails on any CSP violation. |
| Invitation administration did not require MFA, although an invitation grants access to the product. | Medium | It now requires an active authenticator confirmed within ten minutes on the current session, like staff work. The error links to Account. A new administrator enrolls TOTP first, as the setup flow already prompts ([70](70-azure-private-beta-activation.md)). |
| Password sign-in was limited per address only, so a spray from many addresses could try unlimited passwords for one account. | Medium | 30 failed sign-ins per account every 15 minutes, across all addresses. Only failures count. While an account is throttled even the correct password is refused, so the limit cannot be bypassed by guessing. |
| Unauthenticated JSON routes (sign-in, registration, invitation claims, password reset, email verification) read request bodies without a size limit. There is no limit at the edge either. | Medium | Those routes, and the remaining routes that used `request.json()`, read through `readJson` with an 8 KiB cap. |
| scrypt used N=2^14, r=8, p=1. | Low | p=5, the OWASP-equivalent setting. Stored parameters are bounded on verification, and older hashes are upgraded on the next successful sign-in. |
| A busy AI concurrency slot cancelled the request. | Low | The worker waits up to two minutes for a slot and renews its job claim while it waits ([66](66-managed-ai-native-worker.md)). |
| Product signals loaded every interview, including transcripts, into application memory, and were available to staff without a fresh MFA check. | Low | One SQL statement computes the four aggregates in PostgreSQL. The endpoint requires the same fresh MFA as other staff work. A database test covers the definitions. |
| Unexpected route errors logged only the error class, which made production 500s hard to diagnose. | Operations | The log also carries the PostgreSQL error code and constraint, and the throwing frame. Messages are still not logged, because they can quote user input. |

## Accepted trade-offs

- **Dynamic rendering.** Nonces require every page to be rendered per request,
  so pages are no longer served from the static cache. Static assets are
  unaffected, and pages are small.
- **Targeted lockout.** Someone who knows a member's email address can make
  password sign-in refuse that account for up to 15 minutes by failing 30
  times. Google sign-in is unaffected, and the network limit slows the attempt.
