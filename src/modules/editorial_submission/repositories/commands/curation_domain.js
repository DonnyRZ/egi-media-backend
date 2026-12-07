const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const Command=require('./command'),Query=require('../queries/curation_query');
const Curation=require('../../../editorial_curation/repositories/commands/domain');
const AuthorCommand=require('../../../editorial_curation/repositories/commands/author_command');
const Reader=require('../../../editorial_curation/repositories/queries/domain');
const {ForbiddenError,NotFoundError,ConflictError,BadRequestError}=require('../../../../helpers/errors');
class CurationDomain {
 constructor(db){this.command=new Command(db);this.query=new Query(db);this.curation=new Curation(db);this.author=new AuthorCommand(db);this.reader=new Reader(db);}
 same(request,page,payload){return request.page_key===page&&request.base_media_version===payload.media_version&&isDeepStrictEqual(request.slots,payload.slots)&&request.base_published_revision===payload.base_revision&&request.note===(payload.note||'');}
 response(request){return {id:request.id,status:request.status,draft_revision:request.draft_revision};}
 async existing(page,payload,actor){
  const found=await this.query.byClient(payload.client_request_id,actor.actor_id);
  if(found&&!this.same(found,page,payload))throw new ConflictError('Identitas pengajuan sudah digunakan untuk perubahan lain.');
  return found;
 }
 async submit(page,payload,actor){
  if(actor.actor_role!=='author')throw new ForbiddenError('Pengajuan perubahan ini khusus Penulis.');
  const prior=await this.existing(page,payload,actor);if(prior)return this.response(prior);
  const profile=await this.curation.validate(page,payload),id=randomUUID();
  const current=await this.reader.query.document(page);
  if(current.published&&isDeepStrictEqual(current.published,payload.slots))throw new BadRequestError('Belum ada perubahan susunan untuk diajukan.');
  const operations=[this.author.guard(page,payload,actor),this.command.recipients(),this.author.draft(page,payload,actor),
   this.command.supersede(page,actor),this.command.insert(id,page,payload,actor),
   this.command.notifyLeads(id,page,profile?.display_name||'Beranda EGI Media',actor),
   this.command.audit({id,page_key:page},actor,'SUBMITTED_FOR_REVIEW',payload.note)];
  try{await this.command.execute(operations);}catch(error){const duplicate=await this.existing(page,payload,actor);if(duplicate)return this.response(duplicate);throw error;}
  return this.response(await this.query.byId(id));
 }
 async decide(id,payload,actor){
  if(!['superadmin','editor_in_chief'].includes(actor.actor_role))throw new ForbiddenError('Halaman ini khusus Pemimpin Redaksi dan Super Admin.');
  const request=await this.query.byId(id);if(!request)throw new NotFoundError('Pengajuan tidak ditemukan.');
  if(request.status!=='pending')throw new ConflictError('Pengajuan sudah ditindaklanjuti atau digantikan.');
  const publish=payload.action==='publish';
  if(!publish&&!payload.note?.trim())throw new BadRequestError('Catatan revisi wajib diisi.');
  const before=[this.command.actor(actor),this.command.lock(id)];
  const after=[...(publish?[this.command.clearPrivate(request)]:[]),this.command.resolve(request,actor,publish,payload.note),this.command.notifyAuthor(request,publish,payload.note),this.command.audit(request,actor,publish?'PUBLISHED':'REVISION_REQUESTED',payload.note)];
  if(publish){const document=await this.reader.query.document(request.page_key);
   await this.curation.save(request.page_key,{slots:request.slots,revision:document.revision,media_version:request.base_media_version},actor.actor_id,true,{before:[...before,this.command.baseline(request)],after});
  }else await this.command.execute([...before,...after]);
  return this.response(await this.query.byId(id));
 }
}
module.exports=CurationDomain;
