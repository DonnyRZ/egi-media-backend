const Query = require("./query");
const wrapper = require("../../../../helpers/utils/wrapper");
const logger = require("../../../../helpers/utils/logger");
const { NotFoundError, UnauthorizedError } = require("../../../../helpers/errors");
const ctx = "Auth-Query-Domain";

class Auth {
  constructor(db) {
    this.query = new Query(db);
  }

  async getSessionUser({ user_id }) {
    if (typeof user_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user_id)) {
      return wrapper.error(new UnauthorizedError("Account is no longer available. Please sign in again."));
    }
    const result = await this.query.findSessionUserById(user_id);
    if (result.err) return result;
    if (!result.data) return wrapper.error(new UnauthorizedError("Account is no longer available. Please sign in again."));
    return result;
  }

  async getMe(payload) {
    const { user_id } = payload;

    const userResult = await this.query.findUserById(user_id);
    if (userResult.err) {
      logger.info(ctx, "getMe", "User not found", { user_id });
      return wrapper.error(new NotFoundError("User not found"));
    }

    const user = userResult.data;

    // Tidak mengembalikan password_hash ke client
    const { password_hash, ...safeUser } = user;

    logger.info(ctx, "getMe", "getMe success", { user_id });
    return wrapper.data(safeUser);
  }
}

module.exports = Auth;
