const {ForbiddenError,ConflictError,NotFoundError,InternalServerError,BadRequestError}=require('../errors');
const {isEditorialLead}=require('./cms-permissions');
function guardContent(kind,id,actor,version,creating=false,status=null){
 return {query:'SELECT guard_cms_content_write($1,$2,$3,$4,$5,$6,$7)',values:[kind,id,actor.actor_id||actor.author_id,actor.actor_role,version??null,creating,status]};
}
function contentError(error){
 if(error.code==='42501')return new ForbiddenError(error.message);
 if(error.code==='40001')return new ConflictError(error.message);
 if(error.code==='P0002')return new NotFoundError(error.message);
 return error instanceof ForbiddenError||error instanceof ConflictError||error instanceof NotFoundError||error instanceof BadRequestError?error:new InternalServerError('Tindakan editorial belum dapat disimpan.');
}
function canPublishVersion(role,item){
 return isEditorialLead(role)||Boolean(role==='author'&&item.status==='approved'&&item.approved_version===item.editorial_version);
}
function assertStatus(role,item,status){
 if(status==='approved')throw new ForbiddenError('Gunakan tindakan persetujuan Pemimpin Redaksi.');
 if(['published','scheduled'].includes(status)&&!canPublishVersion(role,item))throw new ForbiddenError('Versi konten ini belum disetujui Pemimpin Redaksi.');
}
module.exports={guardContent,contentError,canPublishVersion,assertStatus};
