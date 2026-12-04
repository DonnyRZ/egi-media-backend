const Domain = require("./domain");
const config = require("../../../../config/global_config");
const DB = require("../../../../helpers/databases/postgresql/db");
const db = new DB(config.get("/postgresqlUrl"));
const domain = new Domain(db);

const getArticles = async (payload) => domain.getArticles(payload);
const getArticleById = async (payload) => domain.getArticleById(payload);
const getCmsArticleById = async (payload) => domain.getCmsArticleById(payload);
const getArticleBySlug = async (payload) => domain.getArticleBySlug(payload);
const getMyArticles = async (payload) => domain.getMyArticles(payload);
const getSavedArticles = async (payload) => domain.getSavedArticles(payload);
const getPersonalizedArticles = async (payload) => domain.getPersonalizedArticles(payload);
const getManageArticles = async (payload) => domain.getManageArticles(payload);
const getArticleStats = async (payload) => domain.getArticleStats(payload);
const getTranslationJobs = async (payload) => domain.getTranslationJobs(payload);

const getHomepageHighlights = async payload => domain.getHomepageHighlights(payload);

module.exports = {
  getHomepageHighlights,
  getArticles,
  getArticleById,
  getCmsArticleById,
  getArticleBySlug,
  getMyArticles,
  getSavedArticles,
  getPersonalizedArticles,
  getManageArticles,
  getArticleStats,
  getTranslationJobs,
};
