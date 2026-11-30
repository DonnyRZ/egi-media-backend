const joi=require('joi');
const uuid=joi.string().uuid();
module.exports={
  profile:joi.object({
    version:joi.number().integer().min(1).required(),display_name:joi.string().trim().min(1).max(100).required(),
    logo_url:joi.string().uri({scheme:['http','https']}).allow('',null),
    accent_color:joi.string().pattern(/^#[0-9a-f]{6}$/i).required(),network_order:joi.number().integer().min(0).max(1000).required(),
    is_enabled:joi.boolean().required(),module_topic_ids:joi.array().items(uuid).unique().max(2).required(),
    topic_leads:joi.object().pattern(uuid,uuid).default({}),
    lead_id:uuid.allow(null).required(),supporting_ids:joi.array().items(uuid.allow(null)).max(3).required(),
    viral_ids:joi.array().items(uuid.allow(null)).max(3).optional(),
    topics:joi.array().items(joi.object({id:uuid.required(),navigation_order:joi.number().integer().min(0).required(),navigation_active:joi.boolean().required()})).max(100).required(),
  }),
};
