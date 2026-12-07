const token=require('../middlewares/verifyToken'),role=require('../middlewares/verifyRoleName');
const h=require('../modules/editorial_curation/handlers/api_handler');
module.exports=server=>{
  const admin=role(['superadmin','editor_in_chief','author']);
  server.get('/api/v1/curation/:page',h.published);
  server.get('/api/v1/cms/curation/:page',token,admin,h.read);
  server.put('/api/v1/cms/curation/:page',token,admin,h.save);
  server.post('/api/v1/cms/curation/:page/publish',token,role(['superadmin','editor_in_chief']),h.publish);
  server.post('/api/v1/cms/curation/:page/preview',token,admin,h.preview);
};
