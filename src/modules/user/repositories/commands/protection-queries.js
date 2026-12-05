const { ConflictError } = require('../../../../helpers/errors');

function protectionQueries(id, preserveSuperadmin) {
  return [
    { query: 'LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE' },
    {
      query: `SELECT id FROM users
        WHERE id = $1 AND deleted_at IS NULL
          AND (role <> 'superadmin' OR $2::boolean OR
            (SELECT COUNT(*) FROM users WHERE role = 'superadmin' AND deleted_at IS NULL) > 1)`,
      values: [id, preserveSuperadmin],
      minRowCount: 1,
      rowCountError: new ConflictError('The last active superadmin cannot be removed or demoted'),
    },
  ];
}

module.exports = { protectionQueries };
