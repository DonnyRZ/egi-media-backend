const DB=require('../../../helpers/databases/postgresql/db'),config=require('../../../config/global_config');
const Handler=require('../repositories/commands/command_handler'),model=require('../repositories/commands/command_model');
const {sendResponse}=require('../../../helpers/utils/response'),wrapper=require('../../../helpers/utils/wrapper');
const {BadRequestError,InternalServerError}=require('../../../helpers/errors');
const {contentError}=require('../../../helpers/utils/editorial-write');
const handler=new Handler(new DB(config.get('/postgresqlUrl')));
function action(kind,status=false){return async(req,res)=>{try{
 const id=model.id.validate(req.params.id),body=(status?model.status:model.review).validate(req.body,{abortEarly:false});
 if(id.error||body.error)throw new BadRequestError('Periksa ID, versi konten, tindakan, dan catatan revisi.');
 const actor={actor_id:req.userMeta.id,actor_role:req.userMeta.role,ip_address:req.ip,user_agent:req.get('user-agent')};
 const data=status?await handler.videoStatus(id.value,body.value,actor):await handler.review(kind,id.value,body.value,actor);
 return sendResponse(wrapper.data(data),res);
 }catch(error){const checked=contentError(error);return sendResponse(wrapper.error(['ForbiddenError','BadRequestError','ConflictError','NotFoundError'].includes(checked.constructor?.name)?checked:new InternalServerError('Tindakan editorial belum dapat disimpan.')),res);}};}
module.exports={article:action('article'),video:action('video'),videoStatus:action('video',true)};
