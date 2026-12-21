# Next.js standalone release

**Status: release and recovery checkpoint.** The upstream was disabled when this
checkpoint shipped; [70](70-azure-private-beta-activation.md) records its subsequent
password-only private-beta activation.

The production application container now starts the Next.js standalone server,
not the Express bundle. Migration and worker commands remain separately compiled
Node entrypoints from the same reviewed source tree.

## Build and artifact boundary

`npm run build:release` performs two explicit builds:

1. `next build` with `output: 'standalone'`, Prisma Client generation and
   deterministic copying of `.next/static`, public media and allowlisted private
   media into `.next/standalone`;
2. `build:workers`, which compiles only migration, queue, billing, AI, staff,
   privacy, preflight and usage entrypoints into `dist-server`.

The release artifact contains only:

```text
.next/standalone/
dist-server/
package.json
package-lock.json
```

The standalone preparation step explicitly removes `.next/standalone/data`.
Next output tracing had copied the repository data directory because legacy
SQLite modules remain reachable elsewhere in the source tree. A release must
never rely on ignore rules alone to prevent local databases, test payloads or
other runtime data from entering the artifact.

## Runtime image

The root Dockerfile and `deploy/azure-vm/Dockerfile.release` both:

- use the digest-pinned Node 24 Bookworm slim image;
- need no system packages: Prisma 7 queries through `@prisma/adapter-pg` without a native engine;
- run as UID 1000 with a read-only-compatible filesystem;
- omit Vite, tsx, TypeScript, esbuild, Prisma CLI and source files;
- start `node server.js` from the standalone root;
- retain `dist-server` only for reviewed migration and worker commands;
- check `/api/ready` on the loopback application port.

The Compose staging runtime supplies PostgreSQL and the complete Auth.js
Google/Facebook/MFA and participant-policy configuration. It no longer enables
local/demo application authority.

## Container acceptance

`tests/container.test.ts` builds the exact root image and verifies:

- the application process is non-root and serves the Auth.js Next bootstrap;
- source, environment files, legacy `dist`, Vite entrypoints and traced `data`
  are absent;
- development/build tools are absent while migration/privacy worker entrypoints
  remain;
- the legacy identity lifecycle worker is absent and the Auth.js-only preflight
  succeeds without exposing private configuration;
- a database-backed Auth.js session can save owned state through Next Route
  Handlers;
- application restart preserves the exact owned state;
- an authenticated PostgreSQL custom-format backup can be encrypted with
  AES-256-GCM, rejects tampering, restores into an isolated database and serves
  the same owned state through a second read-only Next container.

Queue installation still runs only through the controlled migration command.
Provider secrets are injected at runtime and are not present in either artifact
or image layers.

## Remaining cutover work

All legacy Vite, React Router, Express, Auth0/OIDC broker, and SQLite
service-runtime code and tests have been removed from the repository; only the
explicit read-only `server/db/legacy-import.ts` maintenance utility uses
built-in `node:sqlite` for offline snapshot inspection. Authentic Google/Facebook
provider acceptance remains required before enabling those providers. Exact-SHA
password-only Azure activation and live smoke evidence are recorded in
[70](70-azure-private-beta-activation.md); that bounded beta does not require OAuth.
