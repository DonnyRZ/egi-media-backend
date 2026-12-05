const assert = require('node:assert/strict');

function editorialDatabaseUrl() {
  const value = process.env.EDITORIAL_TEST_DATABASE_URL;
  assert.ok(value, 'Pass an explicitly isolated editorial test database');
  const url = new URL(value);
  assert.ok(['postgres:', 'postgresql:'].includes(url.protocol));
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.port, '55436');
  assert.match(url.pathname, /^\/egi_editorial_test(?:_[0-9]+)?$/);
  return value;
}

module.exports = { editorialDatabaseUrl };
