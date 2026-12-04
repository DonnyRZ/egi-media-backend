const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const { PGlite } = require('@electric-sql/pglite');
process.env.ACCESS_TOKEN_SECRET = 'local-session-authorization-regression-only';
const logger = require('../src/helpers/utils/logger');
logger.info = logger.warn = logger.error = () => {};
const pg = new PGlite();
let unavailable = false;
const connection = require('../src/helpers/databases/postgresql/connection');
connection.getConnection = async () => { if (unavailable) throw Error('Local database unavailable'); return pg; };
const verifyToken = require('../src/middlewares/verifyToken');
const verifyRoleName = require('../src/middlewares/verifyRoleName');
const app = express();
app.get('/session', verifyToken, (req, res) => res.json({ id: req.userMeta.id, role: req.userMeta.role }));
app.get('/admin', verifyToken, verifyRoleName(['superadmin']), (req, res) => res.json({ ok: true }));
const id = '81000000-0000-4000-8000-000000000001';
let server, base;
const token = (userId = id, role = 'superadmin') => jwt.sign({ id: userId, role }, process.env.ACCESS_TOKEN_SECRET, { expiresIn: '10m' });
async function request(path, bearer) {
  const response = await fetch(base + path, { headers: bearer ? { Authorization: 'Bearer ' + bearer } : {} });
  return { status: response.status, body: await response.json() };
}
before(async () => {
  await pg.exec('CREATE TABLE users(id uuid PRIMARY KEY, role text NOT NULL, deleted_at timestamptz)');
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => { await new Promise(resolve => server.close(resolve)); await pg.close(); });

test('authorization uses the current database role rather than stale JWT permissions', async () => {
  await pg.query("INSERT INTO users(id,role) VALUES($1,'superadmin')", [id]);
  const signed = token();
  assert.equal((await request('/admin', signed)).status, 200);
  await pg.query("UPDATE users SET role='author' WHERE id=$1", [id]);
  assert.equal((await request('/admin', signed)).status, 403);
  assert.equal((await request('/session', signed)).body.role, 'author');
  await pg.query("UPDATE users SET role='superadmin' WHERE id=$1", [id]);
  assert.equal((await request('/session', token(id, 'author'))).body.role, 'superadmin');
});

test('soft-deleting an account immediately denies an already-issued access token', async () => {
  const signed = token();
  await pg.query('UPDATE users SET deleted_at=now() WHERE id=$1', [id]);
  assert.equal((await request('/admin', signed)).status, 401);
  assert.equal((await request('/session', signed)).status, 401);
});

test('missing, malformed, nonexistent and invalidly-signed sessions cannot authenticate', async () => {
  assert.equal((await request('/session')).status, 401);
  assert.equal((await request('/session', 'invalid')).status, 403);
  assert.equal((await request('/session', token('not-a-user-id'))).status, 401);
  assert.equal((await request('/session', token('81000000-0000-4000-8000-000000000099'))).status, 401);
});

test('a session database failure fails closed with a recoverable service error', async () => {
  unavailable = true;
  try {
    const result = await request('/session', token());
    assert.equal(result.status, 503);
    assert.equal(result.body.message, 'Authentication is temporarily unavailable');
    assert.equal('stack' in result.body, false);
  } finally { unavailable = false; }
});
