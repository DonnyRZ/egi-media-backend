const token=require('../middlewares/verifyToken');
const role=require('../middlewares/verifyRoleName');
const h=require('../modules/media_network/handlers/api_handler');
module.exports=server=>{
  const admin=role(['superadmin']);
  server.get('/api/v1/media',h.list);
  server.get('/api/v1/media/resolve',h.resolve);
  server.get('/api/v1/media/:id/landing',h.landing);
  server.get('/api/v1/media/:id/latest',h.latest);
  server.get('/api/v1/media/:id',h.profile);
  server.get('/api/v1/cms/media/:id',token,admin,h.profile);
  server.put('/api/v1/cms/media/:id',token,admin,h.save);
  server.get('/api/v1/cms/articles/:id/media-placement',token,admin,h.placement);
};
