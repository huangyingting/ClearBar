import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword, passwordNeedsRehash, verifyPassword } from '../server/account-admission/passwords';

test('passwords hash at the current cost, older hashes are flagged for upgrade, and stored parameters are bounded', async () => {
  const current = await hashPassword('a long enough passphrase');
  assert.match(current, /^scrypt\$16384\$8\$5\$/);
  assert.equal(passwordNeedsRehash(current), false);
  assert.equal(await verifyPassword('a long enough passphrase', current), true);
  const legacy = current.replace('$8$5$', '$8$1$');
  assert.equal(passwordNeedsRehash(legacy), true);
  const unbounded = current.replace('scrypt$16384$', 'scrypt$1048576$');
  assert.equal(await verifyPassword('a long enough passphrase', unbounded), false, 'A planted hash cannot demand unbounded work.');
});
