const joi=require('joi');
module.exports=joi.object({lang:joi.string().valid('id','en','uz').default('id')});
