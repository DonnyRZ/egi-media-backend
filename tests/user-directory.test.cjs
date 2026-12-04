const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
process.env.ENCRYPTION_KEY = 'local-directory-regression-only';
const { encrypt } = require('../src/helpers/utils/crypto_helper');
const logger = require('../src/helpers/utils/logger');
logger.info = logger.error = () => {};
const pg = new PGlite();
require('../src/helpers/databases/postgresql/connection').getConnection = async () => pg;
const DB = require('../src/helpers/databases/postgresql/db');
const Domain = require('../src/modules/user/repositories/queries/domain');
const domain = new Domain(new DB('local-directory-regression'));
const ids = [1, 2, 3, 4].map(value => '82000000-0000-4000-8000-' + String(value).padStart(12, '0'));
before(async () => {
  await pg.exec('CREATE TABLE users(id uuid PRIMARY KEY,email text,full_name text,role text,login_provider text,email_verified_at timestamptz,last_login_at timestamptz,created_at timestamptz,updated_at timestamptz,deleted_at timestamptz)');
  for (const [index, name, role, encoded] of [[0, 'Budi', 'superadmin', true], [1, 'Ana', 'author', true], [2, 'Zara', 'author', false], [3, 'Hidden', 'author', true]]) {
    const email = name.toLowerCase() + '@example.com';
    await pg.query('INSERT INTO users(id,email,full_name,role,created_at,deleted_at) VALUES($1,$2,$3,$4,$5,$6)', [ids[index], encoded ? encrypt(email) : email, name, role, `2026-12-0${index + 1}T00:00:00Z`, index === 3 ? new Date().toISOString() : null]);
  }
});
after(() => pg.close());
const list = values => domain.getUsers({ page: 1, limit: 10, sort: 'newest', ...values });

test('search matches encrypted and plaintext email before pagination and counting', async () => {
  const first = await list({ search: '@EXAMPLE.COM', limit: 1 });
  assert.equal(first.err, null); assert.equal(first.data.meta.total, 3); assert.equal(first.data.meta.total_pages, 3);
  assert.equal(first.data.items[0].email, 'zara@example.com');
  const next = await list({ search: '@example.com', page: 2, limit: 1 });
  assert.equal(next.data.items[0].id, ids[1]);
  const exact = await list({ search: 'ANA@EXAMPLE.COM' });
  assert.equal(exact.data.items.length, 1); assert.equal(exact.data.items[0].id, ids[1]);
});

test('names match partial queries and wildcard characters stay literal', async () => {
  const result = await list({ search: 'ud' });
  assert.equal(result.data.meta.total, 1); assert.equal(result.data.items[0].full_name, 'Budi');
  assert.equal((await list({ search: '%' })).data.meta.total, 0);
  assert.equal((await list({ search: 'hidden' })).data.meta.total, 0);
});

test('role filtering and name order use readable names across storage formats', async () => {
  const result = await list({ role: 'author', sort: 'name' });
  assert.equal(result.data.meta.total, 2);
  assert.deepEqual(result.data.items.map(user => user.full_name), ['Ana', 'Zara']);
  const oldest = await list({ search: 'example', sort: 'oldest' });
  assert.deepEqual(oldest.data.items.map(user => user.id), ids.slice(0, 3));
});
