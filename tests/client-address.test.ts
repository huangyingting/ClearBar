import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientAddress } from '../server/account-admission/guard';

const request = (forwarded?: string) => new Request('https://studio.example/api/auth/password/login', { headers: forwarded ? { 'x-forwarded-for': forwarded } : {} });

test('rate limits key on the address the trusted ingress saw, never one the client chose', () => {
  const env = { TRUST_PROXY: '127.0.0.1/32,10.0.0.0/8' };
  assert.equal(clientAddress(request('203.0.113.9'), env), '203.0.113.9');
  assert.equal(clientAddress(request('198.51.100.1, 203.0.113.9'), env), '203.0.113.9', 'A forged leftmost entry is ignored.');
  assert.equal(clientAddress(request('198.51.100.1, 203.0.113.9, 10.1.2.3'), env), '203.0.113.9', 'Trusted proxy hops are skipped.');
  assert.equal(clientAddress(request('not-an-address, 203.0.113.9'), env), '203.0.113.9');
  assert.equal(clientAddress(request('2001:db8::1'), env), '2001:db8::1');
  assert.equal(clientAddress(request(), env), '127.0.0.1');
});
