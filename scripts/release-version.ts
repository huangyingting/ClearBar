import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/**
 * The next release tag for a main commit, from the commits since the latest
 * vMAJOR.MINOR.PATCH tag: a breaking change (`feat!:` or `BREAKING CHANGE:`)
 * bumps major, a `feat:` bumps minor, and anything else bumps patch. A commit
 * that is already tagged keeps its tag, so rerunning a release is idempotent.
 */
export type Version = { major: number; minor: number; patch: number };
export type Git = (args: string[]) => string;

const semver = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function parseVersion(tag: string): Version | null {
  const match = semver.exec(tag);
  return match ? { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) } : null;
}

export function latestVersion(tags: string[]): Version | null {
  return tags.map(parseVersion).filter((version): version is Version => version !== null)
    .sort((a, b) => b.major - a.major || b.minor - a.minor || b.patch - a.patch)[0] ?? null;
}

export function formatVersion(version: Version) {
  return `v${version.major}.${version.minor}.${version.patch}`;
}

export function bump(version: Version | null, commits: string[]) {
  if (!version) return 'v0.1.0';
  if (commits.some(commit => /(?:^|\n)BREAKING[ -]CHANGE:|^[a-z]+(?:\([^)]+\))?!:/im.test(commit))) return `v${version.major + 1}.0.0`;
  if (commits.some(commit => /^feat(?:\([^)]+\))?:/im.test(commit))) return `v${version.major}.${version.minor + 1}.0`;
  return `v${version.major}.${version.minor}.${version.patch + 1}`;
}

export function nextRelease(sha: string, git: Git) {
  const existing = latestVersion(git(['tag', '--points-at', sha]).split('\n').filter(Boolean));
  if (existing) return formatVersion(existing);
  const latest = latestVersion(git(['tag', '--list', 'v[0-9]*']).split('\n').filter(Boolean));
  if (!latest) return bump(null, []);
  const tag = formatVersion(latest);
  let commits: string[];
  try {
    git(['merge-base', '--is-ancestor', tag, sha]);
    commits = git(['log', '--format=%s%n%b%x00', `${tag}..${sha}`]).split('\0').map(commit => commit.trim()).filter(Boolean);
  } catch {
    commits = [git(['show', '-s', '--format=%s%n%b', sha])];
  }
  return bump(latest, commits);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const git: Git = args => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  console.log(nextRelease(process.argv[2] || 'HEAD', git));
}
