# 72 - First administrator for an internet-exposed install

**Status:** implemented on 2026-12-19. Migration 45 adds `instance_setup_links`.

## The problem

A self-hosted install needs one administrator before anyone can be invited,
and it is usually reachable from the internet before that person exists.
There are three common ways to create that first administrator, and each has a
known failure:

- **First visitor becomes the administrator** (an open setup wizard). Scanners
  look for unfinished installs and claim them first. In the WordPress
  "WPSetup" attacks, scanners finished other people's setup wizards with
  credentials of their own and took the sites over
  ([SecurityWeek](https://www.securityweek.com/new-wpsetup-attack-targets-fresh-wordpress-installs/)).
- **A generated password in a file or a log** (GitLab's
  `initial_root_password`, Jenkins' `initialAdminPassword`). The secret then
  sits on disk or in log storage, and somebody has to copy it. This studio's
  own production bootstrap leaked such a password into an operator session
  ([70](70-azure-private-beta-activation.md)).
- **A password chosen on the command line.** It ends up in shell history or
  process listings unless every operator remembers to use standard input.

## The design

Authority to create the first administrator comes from a shell on the server,
which only the operator has. The secret the owner keeps, their password, is
chosen in the browser and is never handled by the server operator. Jenkins
follows the same model, with an unlock code obtainable only from the server
([docs](https://www.jenkins.io/doc/book/installing/other/)), and so does
Keycloak, whose bootstrap administrator is created by a server command and
treated as temporary
([docs](https://www.keycloak.org/server/bootstrap-admin-recovery)).

1. While no account holds an unexpired administrator role, preflight adds a
   `setup` hint and reports `features.administrator: false`. The hint contains
   no secret.
2. On the host or inside the app container, the operator runs:

   ```bash
   npm run setup:link
   # or, in a release image:
   node dist-server/account-admission/setup-cli.js link
   ```

   The command prints `https://<APP_URL>/setup#<token>` to that terminal only.
   The link expires in 30 minutes and works once. Minting another link
   replaces the previous one, and minting is refused once an administrator
   exists.
3. The owner opens the link and chooses an email address, a display name and a
   password, which must meet the password policy. The new administrator is
   signed in and sent to Account to turn on two-step verification.

## Safeguards

| Risk | Safeguard |
|---|---|
| Claiming a fresh install without authority | `/setup` does nothing without a link minted on the server. `GET /api/setup` reveals only whether setup is still needed. |
| Guessing a link | 256 random bits, a 30-minute lifetime, one active link at a time, and the public authentication rate limit per address. |
| Leaking the link | The token is in the URL fragment, which browsers never send to the server, so it stays out of access logs, proxies and `Referer` headers. The page removes it from the address bar as soon as it reads it. Only a SHA-256 hash is stored. |
| Replaying or racing a claim | The claim consumes the link with one conditional update under an advisory lock, and only while no administrator exists. Concurrent claims create exactly one administrator. |
| Burning a link on a typo | The email address and password are validated before the link is consumed. |
| Cross-site submission | Requests whose `Origin` is neither the public origin nor the request origin are refused. |
| A leaked generated credential | There is none. The owner types their own password; the server stores only its hash. |
| Audit | The role grant is recorded with actor `setup-link` in the staff audit trail, and the claim logs `setup.administrator.claimed` with no personal data. |

## Recovery and automation

- `npm run bootstrap:admin -- --email <address> --password-stdin` remains for
  unattended provisioning and for recovery. It now refuses `--password` on the
  command line.
- The bootstrap administrator role lasts 90 days, like every staff grant.
  Renew it with `bootstrap:admin --email <address>`; no password is needed for
  an existing account.
- If every administrator role has expired, setup is required again. A new
  setup link can then promote an existing account by its email address, which
  also sets a new password.
- Losing two-step verification still needs the operator: a database-side
  credential reset that is not part of this flow.

## What this changes for the operated VM

Production already has an administrator, so preflight reports
`administrator: true` and `/setup` shows "Setup is already complete". The
retired credentials file, `/etc/interview-studio/bootstrap-admin.credentials`,
should still be deleted after the owner changes the exposed password.
