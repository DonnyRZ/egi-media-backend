const wrapper = require("../../../../helpers/utils/wrapper");
const logger = require("../../../../helpers/utils/logger");
const { encrypt } = require("../../../../helpers/utils/crypto_helper");
const { buildAuditLogQuery } = require("../../../../helpers/utils/audit_log");
const { InternalServerError, ConflictError,ForbiddenError } = require("../../../../helpers/errors");
const { protectionQueries } = require('./protection-queries');
const {actorGuard,reclaimDeletedEmail}=require('./deletion-queries');
const ctx = "User-Command";

class Command {
  constructor(db) {
    this.db = db;
  }

  async mutateWithAudit(query, values, audit, guards = []) {
    let results;
    try {
      results = await this.db.executeTransaction([
        ...guards,
        { query, values, minRowCount: 1 },
        { ...buildAuditLogQuery(audit), minRowCount: 1 },
      ], { throwOnError: true });
    } catch (error) {
      if (error instanceof ConflictError||error instanceof ForbiddenError) throw error;
      if(error.code==='23505')throw new ConflictError('Email sudah digunakan pengguna lain.');
      throw new InternalServerError("Unable to save user and audit log");
    }
    if (!results) throw new InternalServerError("Unable to save user and audit log");
    return results[guards.length];
  }

  // ─── Insert User (digunakan oleh superadmin untuk menambah author) ──────────
  async insertUser(document, audit) {
    try {
      const query = `
        INSERT INTO users (
          id, email, password_hash, full_name, role,
          login_provider, email_verified_at, last_login_at,
          created_at, updated_at, deleted_at
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8,
          $9, $10, $11
        )
        RETURNING id, email, full_name, role, login_provider, email_verified_at, last_login_at, created_at, updated_at
      `;

      const values = [
        document.id,
        // Email is a sensitive field: store it encrypted so it matches the
        // encrypted lookup performed on login (db.findOne encrypts the filter).
        encrypt(document.email),
        document.password_hash,
        document.full_name,
        document.role,
        document.login_provider,
        document.email_verified_at,
        document.last_login_at,
        document.created_at,
        document.updated_at,
        document.deleted_at,
      ];

      const result = await this.mutateWithAudit(query, values, audit,[{query:'LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE'},actorGuard(audit.user_id),reclaimDeletedEmail(document.email,audit.user_id)]);
      return wrapper.data(result.rows[0]);
    } catch (error) {
      logger.error(ctx, "insertUser", "Error inserting user", error);
      return wrapper.error(error);
    }
  }

  // ─── Update User (full_name dan/atau role) ──────────────────────────────────
  async updateUser({ id, full_name, role,email,password_hash }, audit) {
    try {
      const setClauses = [];
      const values = [];
      let idx = 1;
      if(email!==undefined){setClauses.push(`email = $${idx}`);values.push(encrypt(email));idx++;}
      if(password_hash!==undefined){setClauses.push(`password_hash = $${idx}`);values.push(password_hash);idx++;}

      if (full_name !== undefined) {
        setClauses.push(`full_name = $${idx}`);
        values.push(full_name);
        idx++;
      }

      if (role !== undefined) {
        setClauses.push(`role = $${idx}`);
        values.push(role);
        idx++;
      }

      setClauses.push(`updated_at = NOW()`);
      values.push(id);

      const query = `
        UPDATE users
        SET ${setClauses.join(", ")}
        WHERE id = $${idx}
          AND deleted_at IS NULL
        RETURNING id, email, full_name, role, login_provider, email_verified_at, last_login_at, created_at, updated_at
      `;

      const guards=protectionQueries(id, role === undefined || role === 'superadmin');
      if(email!==undefined||password_hash!==undefined)guards.push({query:"SELECT id FROM users WHERE id=$1 AND role='superadmin' AND deleted_at IS NULL FOR SHARE",values:[audit.user_id],minRowCount:1,rowCountError:new ForbiddenError('Hanya Super Admin yang dapat mengubah email dan kata sandi pengguna.')});
      const result = await this.mutateWithAudit(query, values, audit, guards);

      if (!result || result.rowCount === 0) {
        return wrapper.error("User not found");
      }

      return wrapper.data(result.rows[0]);
    } catch (error) {
      logger.error(ctx, "updateUser", "Error updating user", error);
      return wrapper.error(error);
    }
  }

  // ─── Permanently delete User ─────────────────────────────────────
  async hardDeleteUser(id, audit) {
    try {
      const query = `
        DELETE FROM users
        WHERE id = $1
          AND deleted_at IS NULL
      `;

      const result = await this.mutateWithAudit(query, [id], audit, [...protectionQueries(id, false),actorGuard(audit.user_id)]);

      if (!result || result.rowCount === 0) {
        return wrapper.error("User not found");
      }

      return wrapper.data(true);
    } catch (error) {
      logger.error(ctx, "hardDeleteUser", "Error permanently deleting user", error);
      return wrapper.error(error);
    }
  }

  // ─── Insert Follow Record ────────────────────────────────────────────────────
  async insertFollow({ author_id, follower_id }) {
    try {
      const query = `
        INSERT INTO author_followers (author_id, follower_id, created_at)
        VALUES ($1, $2, NOW())
      `;

      await this.db.executeQuery(query, [author_id, follower_id]);
      return wrapper.data(true);
    } catch (error) {
      logger.error(ctx, "insertFollow", "Error inserting follow record", error);
      return wrapper.error(error);
    }
  }

  // ─── Delete Follow Record ────────────────────────────────────────────────────
  async deleteFollow({ author_id, follower_id }) {
    try {
      const query = `
        DELETE FROM author_followers
        WHERE author_id = $1
          AND follower_id = $2
      `;

      const result = await this.db.executeQuery(query, [author_id, follower_id]);

      if (!result || result.rowCount === 0) {
        return wrapper.error("Follow record not found");
      }

      return wrapper.data(true);
    } catch (error) {
      logger.error(ctx, "deleteFollow", "Error deleting follow record", error);
      return wrapper.error(error);
    }
  }
}

module.exports = Command;
