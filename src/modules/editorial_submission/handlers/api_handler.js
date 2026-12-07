const DB=require('../../../helpers/databases/postgresql/db'),config=require('../../../config/global_config');
const Query=require('../repositories/queries/query_handler'),Command=require('../repositories/commands/command_handler');
const {contentError}=require('../../../helpers/utils/editorial-write');
const wrapper=require('../../../helpers/utils/wrapper'),{sendResponse}=require('../../../helpers/utils/response');
const db=new DB(config.get('/postgresqlUrl')),query=new Query(db),command=new Command(db);
const actor=req=>({actor_id:req.userMeta.id,actor_role:req.userMeta.role,ip_address:req.ip,user_agent:req.get('user-agent')});
function handle(action){return async(req,res)=>{try{res.setHeader('Cache-Control','no-store');return sendResponse(wrapper.data(await action(req)),res);}catch(error){return sendResponse(wrapper.error(contentError(error)),res);}};}
module.exports={list:handle(req=>query.list(req.query)),detail:handle(req=>query.detail(req.params)),latest:handle(req=>query.latest(req.params.page,actor(req))),submit:handle(req=>command.submit(req.params.page,req.body,actor(req))),decide:handle(req=>command.decide(req.params,req.body,actor(req)))};
