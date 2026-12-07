const joi=require('joi');
const {model}=require('../../../editorial_curation/repositories/commands/command_model');
const submission=page=>model(page).append({base_revision:joi.number().integer().min(0).required(),client_request_id:joi.string().uuid().required(),note:joi.string().trim().max(2000).allow('').default('')});
const decision=joi.object({action:joi.string().valid('publish','revision').required(),expected_version:joi.number().integer().min(1).required(),note:joi.string().trim().max(3000).when('action',{is:'revision',then:joi.required(),otherwise:joi.allow('',null).default('')})});
module.exports={submission,decision};
