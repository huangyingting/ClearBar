import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bump, latestVersion, nextRelease, parseVersion, type Git } from '../scripts/release-version.ts';

test('release versions ignore non-semver tags and sort numerically', () => {
  assert.deepEqual(latestVersion(['v0.9.9', 'v0.10.2', 'v1.0.0-rc.1', 'v0.10.10', 'transfer-dcdab67']), { major: 0, minor: 10, patch: 10 });
  assert.equal(parseVersion('v01.2.3'), null);
  assert.equal(parseVersion('release-1'), null);
});

test('release bumps major for breaking changes, minor for features, otherwise patch', () => {
  const version = { major: 1, minor: 2, patch: 3 };
  assert.equal(bump(version, ['fix: bug']), 'v1.2.4');
  assert.equal(bump(version, ['Harden account security']), 'v1.2.4');
  assert.equal(bump(version, ['feat(whiteboard): click to connect']), 'v1.3.0');
  assert.equal(bump(version, ['feat(api)!: endpoint']), 'v2.0.0');
  assert.equal(bump(version, ['chore: migrate\n\nBREAKING CHANGE: schema']), 'v2.0.0');
  assert.equal(bump(null, []), 'v0.1.0');
});

test('a tagged commit keeps its tag, commits since the last tag decide the bump, and divergent history falls back to the head commit', () => {
  const repository = (calls: Record<string, string | Error>): Git => args => {
    const answer = calls[args.slice(0, 2).join(' ')] ?? calls[args[0]];
    if (answer === undefined) throw new Error(`unexpected git ${args.join(' ')}`);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  assert.equal(nextRelease('sha', repository({ 'tag --points-at': 'v0.1.1', 'tag --list': 'v0.1.0' })), 'v0.1.1');
  assert.equal(nextRelease('sha', repository({ 'tag --points-at': '', 'tag --list': '' })), 'v0.1.0');
  assert.equal(nextRelease('sha', repository({ 'tag --points-at': '', 'tag --list': 'v0.1.0', 'merge-base': '',
    log: 'fix: one\n\0feat: two\nbody line\n\nsecond paragraph\0' })), 'v0.2.0');
  assert.equal(nextRelease('sha', repository({ 'tag --points-at': '', 'tag --list': 'v0.1.0', 'merge-base': new Error('not ancestor'),
    show: 'chore: cleanup' })), 'v0.1.1');
});
