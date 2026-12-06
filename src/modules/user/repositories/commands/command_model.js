const joi = require("joi");

const updateUserParamType = joi.object({
  actor_id: joi.string().uuid().required(),
  id: joi.string().uuid().required(),
  full_name: joi.string().max(150).optional(),
  role: joi
    .string()
    .valid("superadmin", "editor_in_chief", "author", "member", "visitor")
    .optional(),
});

const deleteUserParamType = joi.object({
  actor_id: joi.string().uuid().required(),
  id: joi.string().uuid().required(),
});

const followParamType = joi.object({
  id: joi.string().uuid().required(),        // author_id dari path param
  follower_id: joi.string().uuid().required(), // user yang login (dari token)
});

const addAuthorParamType = joi.object({
  actor_id: joi.string().uuid().required(),
  email: joi.string().email().required(),
  password: joi.string().min(8).required(),
  full_name: joi.string().max(150).required(),
  role: joi.string().valid("author", "editor_in_chief", "superadmin").default("author"),
});

module.exports = {
  updateUserParamType,
  deleteUserParamType,
  followParamType,
  addAuthorParamType,
};
