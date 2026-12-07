const Curation=require('./curation_domain');
const Workflow=require('../../../editorial_workflow/repositories/commands/domain');
const ContentQuery=require('../../../editorial_workflow/repositories/queries/query');
const Article=require('../../../article/repositories/commands/domain');
const {ForbiddenError,NotFoundError,ConflictError,BadRequestError}=require('../../../../helpers/errors');
class Domain {
 constructor(db){this.curation=new Curation(db);this.workflow=new Workflow(db);this.content=new ContentQuery(db);this.article=new Article(db);}
 submit(page,payload,actor){return this.curation.submit(page,payload,actor);}
 async decide(kind,id,payload,actor){
  if(!['superadmin','editor_in_chief'].includes(actor.actor_role))throw new ForbiddenError('Halaman ini khusus Pemimpin Redaksi dan Super Admin.');
  if(kind==='curation')return this.curation.decide(id,payload,actor);
  const current=await this.content.find(kind,id);if(!current)throw new NotFoundError('Pengajuan tidak ditemukan.');
  if(current.editorial_version!==payload.expected_version)throw new ConflictError('Versi pengajuan sudah berubah. Muat ulang antrean.');
  if(!['review','approved'].includes(current.status))throw new ConflictError('Pengajuan sudah ditindaklanjuti atau ditarik kembali.');
  if(payload.action==='revision')return this.workflow.review(kind,id,{...payload,action:'revision'},actor);
  if(payload.action!=='publish')throw new BadRequestError('Pilih tindakan pengajuan yang valid.');
  if(current.status==='review')await this.workflow.review(kind,id,{...payload,action:'approve'},actor);
  const publication={status:'published',expected_version:payload.expected_version,from_submission:true};
  if(kind==='video')return this.workflow.videoStatus(id,publication,actor);
  const result=await this.article.changeStatus({...actor,...publication,id});
  if(result.err)throw result.err;
  return result.data;
 }
}
module.exports=Domain;
