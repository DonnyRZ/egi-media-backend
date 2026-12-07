const joi=require('joi');
const list=joi.object({kind:joi.string().valid('all','article','video','curation').default('all'),state:joi.string().valid('pending','published','revision').default('pending'),search:joi.string().trim().max(200).allow('').default(''),page:joi.number().integer().min(1).default(1),limit:joi.number().integer().min(1).max(100).default(20)});
const resource=joi.object({kind:joi.string().valid('article','video','curation').required(),id:joi.string().uuid().required()});
module.exports={list,resource};
