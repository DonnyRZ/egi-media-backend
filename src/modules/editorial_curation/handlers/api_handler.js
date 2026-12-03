const DB=require('../../../helpers/databases/postgresql/db');
const config=require('../../../config/global_config');
const Query=require('../repositories/queries/query_handler');
const Command=require('../repositories/commands/command_handler');
const wrapper=require('../../../helpers/utils/wrapper');
const {sendResponse}=require('../../../helpers/utils/response');
const {InternalServerError}=require('../../../helpers/errors');
const db=new DB(config.get('/postgresqlUrl')),query=new Query(db),command=new Command(db);
function handle(action){return async(req,res)=>{try{
  res.setHeader('Cache-Control','no-store');return sendResponse(wrapper.data(await action(req)),res);
}catch(error){return sendResponse(wrapper.error(['BadRequestError','ConflictError','NotFoundError'].includes(error.constructor?.name)?error:new InternalServerError('Tidak dapat memuat atau menyimpan susunan.')),res);}};}
function write(publish){return handle(req=>{
  return command.save(req.params.page,req.body,req.userMeta?.id||null,publish);
});}
const preview=handle(req=>command.preview(req.params.page,req.body));
module.exports={read:handle(req=>query.read(req.params.page)),published:handle(req=>query.published(req.params.page,req.query)),save:write(false),publish:write(true),preview};
