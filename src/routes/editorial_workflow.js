const token=require('../middlewares/verifyToken'),permission=require('../middlewares/verifyPermission');
const h=require('../modules/editorial_workflow/handlers/api_handler'),{permissionsFor}=require('../helpers/utils/cms-permissions');
module.exports=server=>{
 server.get('/api/v1/cms/access',token,permission('articles.write'),(req,res)=>res.json({success:true,data:{role:req.userMeta.role,permissions:permissionsFor(req.userMeta.role)}}));
 server.post('/api/v1/cms/articles/:id/approval',token,permission('articles.approve'),h.article);
 server.post('/api/v1/cms/youtube-videos/:id/approval',token,permission('videos.approve'),h.video);
 server.patch('/api/v1/cms/youtube-videos/:id/status',token,permission('videos.write'),h.videoStatus);
};
