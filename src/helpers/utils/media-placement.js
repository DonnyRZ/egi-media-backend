const {ForbiddenError,ConflictError,BadRequestError}=require('../errors');
async function validateMediaPlacement(db,payload,categoryId){
  if(payload.media_placement===undefined)return;
  if(!['superadmin','editor_in_chief','author'].includes(payload.actor_role))throw new ForbiddenError('Anda tidak memiliki akses kurasi media.');
  if(!categoryId)throw new BadRequestError('Select a media first');
  const result=await db.executeQuery('SELECT version FROM media_publications WHERE category_id=$1',[categoryId]);
  if(!result?.rows.length)throw new BadRequestError('Media not found');
  if(result.rows[0].version!==payload.media_version)throw new ConflictError('Pengaturan media berubah. Muat ulang sebelum menyimpan.');
}
function mediaPlacementQueries(articleId,payload){
  if(payload.media_placement===undefined)return [];
  return [{query:'SELECT set_media_article_placement($1,$2,$3,$4)',values:[articleId,payload.media_placement?.slot||null,payload.media_placement?.position||1,payload.media_version]}];
}
module.exports={validateMediaPlacement,mediaPlacementQueries};
