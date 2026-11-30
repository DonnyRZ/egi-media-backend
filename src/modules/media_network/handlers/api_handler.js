const joi=require('joi');
const DB=require('../../../helpers/databases/postgresql/db');
const config=require('../../../config/global_config');
const QueryDomain=require('../repositories/queries/domain');
const CommandDomain=require('../repositories/commands/domain');
const model=require('../repositories/commands/command_model');
const wrapper=require('../../../helpers/utils/wrapper');
const {sendResponse}=require('../../../helpers/utils/response');
const {BadRequestError,InternalServerError}=require('../../../helpers/errors');
const db=new DB(config.get('/postgresqlUrl'));
const query=new QueryDomain(db);const command=new CommandDomain(db);
const params=joi.object({kind:joi.string().valid('categories','topics','articles','kolom'),key:joi.string().max(255),lang:joi.string().valid('id','en','uz').default('id'),layout:joi.string().valid('desktop','compact').default('desktop'),cursor:joi.string().max(1000),exclude_ids:joi.string().max(6000).pattern(/^[0-9a-f,-]*$/i).allow(''),limit:joi.number().integer().min(1).max(12).default(4),page:joi.number().integer().min(1).max(100000),as_of:joi.string().isoDate(),anchor_id:joi.string().uuid()}).without('page','cursor').with('anchor_id','page').with('as_of','page');
function handle(action){return async(req,res)=>{try{
  const {value,error}=params.validate(req.query);if(error)throw new BadRequestError(error.message);
  if(value.exclude_ids){const ids=value.exclude_ids.split(',');if(ids.length>128||ids.some(id=>joi.string().uuid().validate(id).error))throw new BadRequestError('exclude_ids must contain at most 128 UUIDs');}
  res.setHeader('Cache-Control','no-store');
  return sendResponse(wrapper.data(await action(req,value)),res);
}catch(error){return sendResponse(wrapper.error(error?.constructor?.name.endsWith('Error')&&['BadRequestError','ConflictError','NotFoundError','ForbiddenError'].includes(error.constructor.name)?error:new InternalServerError('Unable to load media data')),res);}};}
module.exports={
  list:handle((req,p)=>query.list(p.lang)),
  resolve:handle((req,p)=>{if(!p.kind||!p.key)throw new BadRequestError('kind and key are required');return query.resolve(p.kind,p.key,p.lang);}),
  profile:handle((req,p)=>query.profile(req.params.id,p.lang,Boolean(req.userMeta))),
  landing:handle((req,p)=>query.landing(req.params.id,p)),
  latest:handle((req,p)=>query.latest(req.params.id,p)),
  save:handle(async(req)=>{const {value,error}=model.profile.validate(req.body);if(error)throw new BadRequestError(error.message);return command.save(req.params.id,value);}),
  placement:handle(async(req)=>({placement:(await query.query.articlePlacement(req.params.id))[0]||null})),
};
