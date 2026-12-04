const { UnauthorizedError } = require("../helpers/errors");
const { sendResponse } = require("../helpers/utils/response");
const { getToken, verifyAccessToken } = require("../helpers/auth/jwt_helper");
const { ERROR } = require("../helpers/http-status/status_code");
const wrapper = require("../helpers/utils/wrapper");
const { getSessionUser } = require("../modules/auth/repositories/queries/query_handler");

const verifyToken = async (req, res, next) => {
  const result = { err: null, data: null };

  // 1. Coba ambil dari Authorization
  let token = getToken(req.headers["authorization"]);

  // 2. Kalau tidak ada, ambil dari cookies
  if (!token) {
    token = req.cookies?.token || req.cookies?.accessToken || null;
  }

  if (!token) {
    result.err = new UnauthorizedError("User Unauthorized");
    return wrapper.response(res, "fail", result, "Invalid", ERROR.UNAUTHORIZED);
  }

  const checkedToken = await verifyAccessToken(token);

  if (checkedToken.err) {
    return sendResponse(checkedToken, res, ERROR.FORBIDDEN);
  }

  const activeUser = await getSessionUser({ user_id: checkedToken.data?.id });
  if (activeUser.err) return sendResponse(activeUser, res);
  req.userMeta = { ...checkedToken.data, ...activeUser.data };
  next();
};

module.exports = verifyToken;
