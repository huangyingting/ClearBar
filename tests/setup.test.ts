import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { administratorExists, claimSetupLink, mintSetupLink } from '../server/account-admission/setup';
import { openIdentityFixture } from './fixtures/identity';

const tokenOf = (url: string) => url.slice(url.indexOf('#') + 1);
const owner = { email: 'owner@example.test', name: 'ClearBar Owner', password: 'a long owner passphrase' };

test('a fresh install is claimed only with the operator one-time link, once, and never after an administrator exists', async t => {
  const f = await openIdentityFixture();
  t.after(() => f.close());
  const browser = f.browser();
  assert.deepEqual(await (await browser.request('/api/setup')).json(), { required: true });
  assert.equal((await browser.request('/api/setup', { token: 'guessed-'.repeat(6), ...owner })).status, 403, 'Without a minted link there is nothing to claim.');

  const first = await mintSetupLink(f.db);
  assert.match(first.url, /\/setup#[A-Za-z0-9_-]{43}$/, 'The token travels in the fragment, never in the path or query.');
  assert.ok(first.expiresAt.getTime() - Date.now() <= 30 * 60_000 + 5000);
  const stored = await f.db.prepare('SELECT token_hash FROM instance_setup_links').all();
  assert.equal(stored.length, 1);
  assert.notEqual(stored[0].token_hash, tokenOf(first.url), 'Only a hash is stored.');

  const second = await mintSetupLink(f.db);
  assert.equal((await browser.request('/api/setup', { token: tokenOf(first.url), ...owner })).status, 403, 'Minting again replaces the earlier link.');
  assert.equal((await browser.request('/api/setup', { token: tokenOf(second.url), ...owner, password: 'short' })).status, 400);
  assert.equal((await browser.request('/api/setup', { token: tokenOf(second.url), ...owner }, 'POST', { Origin: 'https://attacker.example' })).status, 403);

  const claimed = await browser.request('/api/setup', { token: tokenOf(second.url), ...owner });
  assert.equal(claimed.status, 201, 'Invalid input did not burn the link.');
  const session = await browser.bootstrap();
  assert.equal(session.user?.email, owner.email, 'The new administrator is signed in.');
  assert.ok(session.capabilities.staff?.roles.includes('administrator'));
  assert.equal(await administratorExists(f.db), true);
  assert.deepEqual(await (await f.browser().request('/api/setup')).json(), { required: false });

  assert.equal((await f.browser().request('/api/setup', { token: tokenOf(second.url), ...owner, email: 'second@example.test' })).status, 409);
  await assert.rejects(mintSetupLink(f.db), /administrator already exists/);
  const audit = await f.db.prepare(`SELECT actor_ref FROM staff_audit_events WHERE action='staff.role.granted'`).all();
  assert.deepEqual(audit.map(row => row.actor_ref), ['setup-link']);
});

test('racing claims of one link create exactly one administrator, and expired links are refused', async t => {
  const f = await openIdentityFixture();
  t.after(() => f.close());
  const expired = await mintSetupLink(f.db, 5);
  await f.db.prepare("UPDATE instance_setup_links SET created_at=created_at - interval '10 minutes', expires_at=expires_at - interval '10 minutes'").run();
  await assert.rejects(claimSetupLink({ token: tokenOf(expired.url), ...owner }, f.db), (error: { status?: number }) => error.status === 403);

  const link = await mintSetupLink(f.db);
  const results = await Promise.allSettled([1, 2, 3].map(index =>
    claimSetupLink({ token: tokenOf(link.url), ...owner, email: `racer${index}@example.test` }, f.db)));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  const administrators = await f.db.prepare(`SELECT count(DISTINCT user_id)::integer AS count FROM staff_role_events WHERE role='administrator' AND state='granted'`).get();
  assert.equal(administrators?.count, 1);
});

test('the compiled operator command prints the link only to its own terminal and refuses once setup is complete', async t => {
  const f = await openIdentityFixture();
  t.after(() => f.close());
  const run = (command: string) => promisify(execFile)(process.execPath, ['dist-server/account-admission/setup-cli.js', command],
    { env: { PATH: process.env.PATH, NODE_ENV: 'production', DATABASE_URL: f.config.databaseUrl, APP_URL: 'https://studio.example.test' }, timeout: 20_000 });
  assert.deepEqual(JSON.parse((await run('status')).stdout), { event: 'setup.status', required: true });
  const printed = (await run('link')).stdout;
  const url = printed.match(/https:\/\/studio\.example\.test\/setup#([A-Za-z0-9_-]{43})/);
  assert.ok(url, printed);
  await claimSetupLink({ token: url[1], ...owner }, f.db);
  await assert.rejects(run('link'), (error: { stderr?: string }) => /administrator already exists/.test(error.stderr ?? ''));
});
