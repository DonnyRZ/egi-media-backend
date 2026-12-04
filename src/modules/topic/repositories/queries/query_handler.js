const Domain = require("./domain");
const config = require("../../../../config/global_config");
const DB = require("../../../../helpers/databases/postgresql/db");

const db = new DB(config.get("/postgresqlUrl"));
const domain = new Domain(db);

const listTopics = (payload) => domain.listTopics(payload);
const listCmsTopics = (payload) => domain.listCmsTopics(payload);
const getTopic = (payload) => domain.getTopic(payload);

module.exports = {
  listTopics,
  listCmsTopics,
  getTopic,
};
