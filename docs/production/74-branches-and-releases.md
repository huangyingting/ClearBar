# 74 - Branches, pull requests and releases

**Status:** adopted on 2026-12-21. It follows the same model as the ReadWise
repository.

## Branches

| Branch | Who writes to it | Protection |
|---|---|---|
| `dev` | Day-to-day work, feature-branch pull requests, Dependabot | None. Pushes run Application CI. |
| `main` | Only pull requests from `dev` | Pull request required; the `CI summary` check must pass on an up-to-date branch; linear history; no force pushes or deletion; conversations resolved; rules apply to administrators too |

The `main` rules live in [`.github/branch-protection.json`](../../.github/branch-protection.json).
Apply them again after any change:

```bash
gh api -X PUT repos/huangyingting/ClearBar/branches/main/protection \
  --input .github/branch-protection.json
```

`CI summary` fails a pull request into `main` whose head is not this
repository's `dev`, so feature branches go to `dev` first.

## Flow

1. Work lands on `dev`, either pushed directly or merged from a feature branch.
2. Open a pull request from `dev` to `main`. Use squash or rebase, because
   `main` requires linear history.
3. Application CI runs again on the `main` push. When it passes, the **Release**
   workflow publishes a GitHub release:
   - **Tag:** `vMAJOR.MINOR.PATCH`, from the commits since the last tag
     (`scripts/release-version.ts`). `feat!:` or `BREAKING CHANGE:` bumps major,
     `feat:` bumps minor, and anything else bumps patch. The first release is
     `v0.1.0`.
   - **Assets:** `clearbar-<tag>.zip`, the exact compiled artifact that CI
     tested, and `clearbar-<tag>.zip.sha256`.
   - **Notes:** the CI run, the commit, and GitHub's generated changelog.
4. **Sync dev** merges `main` back into `dev`. Squash and rebase merges give
   `main` commits that `dev` lacks, and this keeps the next pull request free of
   conflicts.

A release can be published again by hand from the Actions tab (Release → Run
workflow), optionally for a given `main` commit. A commit that already has a
release is skipped.

## Dependabot

[`.github/dependabot.yml`](../../.github/dependabot.yml) opens weekly updates
against `dev` for npm (patch and minor grouped), GitHub Actions and the release
base image. The base image stays on the Node.js 24 LTS line. Dependabot opens
security updates against the default branch, so the hourly **Route Dependabot
pull requests to dev** workflow retargets them to `dev`. It is scheduled rather
than triggered by `pull_request_target`, which GitHub restricts on public
repositories, and it never checks out pull request code.

## Deployment

A release is not a deployment. Promoting a release to interview.genisisiq.com
remains an owner-approved step, because the VM holds the AI client certificate
and the database. Use the release asset instead of a temporary transfer
release:

1. Copy the asset URL and its SHA-256 from the release page.
2. On the VM, download the asset and check it against that SHA-256.
3. Build the image, back up, migrate and cut over as recorded in
   [70](70-azure-private-beta-activation.md).

Record each production promotion in 70, with the release tag.
