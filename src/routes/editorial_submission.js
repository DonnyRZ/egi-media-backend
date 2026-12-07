const token=require('../middlewares/verifyToken'),permission=require('../middlewares/verifyPermission'),role=require('../middlewares/verifyRoleName');
const handler=require('../modules/editorial_submission/handlers/api_handler');
module.exports=server=>{
 server.get('/api/v1/cms/submissions',token,permission('submissions.review'),handler.list);
 server.get('/api/v1/cms/submissions/:kind/:id',token,permission('submissions.review'),handler.detail);
 server.post('/api/v1/cms/submissions/:kind/:id/decision',token,permission('submissions.review'),handler.decide);
 server.post('/api/v1/cms/curation/:page/submit',token,role(['author']),handler.submit);
 server.get('/api/v1/cms/curation/:page/submission',token,permission('curation.manage'),handler.latest);
};
