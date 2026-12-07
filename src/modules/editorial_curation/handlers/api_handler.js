const DB=require('../../../helpers/databases/postgresql/db');
const config=require('../../../config/global_config');
const Query=require('../repositories/queries/query_handler');
const Command=require('../repositories/commands/command_handler');
const wrapper=require('../../../helpers/utils/wrapper');
const {sendResponse}=require('../../../helpers/utils/response');
const {InternalServerError}=require('../../../helpers/errors');
const {contentError}=require('../../../helpers/utils/editorial-write');
const db=new DB(config.get('/postgresqlUrl')),query=new Query(db),command=new Command(db);
function handle(action){return async(req,res)=>{try{
  res.setHeader('Cache-Control','no-store');return sendResponse(wrapper.data(await action(req)),res);
}catch(error){const checked=contentError(error);return sendResponse(wrapper.error(['ForbiddenError','BadRequestError','ConflictError','NotFoundError'].includes(checked.constructor?.name)?checked:new InternalServerError('Tidak dapat memuat atau menyimpan susunan.')),res);}};}
const actor=req=>({actor_id:req.userMeta?.id,actor_role:req.userMeta?.role});
function write(publish){return handle(req=>{
  return command.save(req.params.page,req.body,req.userMeta?.id||null,publish,actor(req));
});}
const preview=handle(req=>command.preview(req.params.page,req.body));
module.exports={read:handle(req=>query.read(req.params.page,actor(req))),published:handle(req=>query.published(req.params.page,req.query)),save:write(false),publish:write(true),preview};
