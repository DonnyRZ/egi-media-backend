const {randomUUID}=require('crypto');
const Command=require('./command'),Query=require('../queries/query');
const wrapper=require('../../../../helpers/utils/wrapper');
const {notifyEditorsOfSubmission}=require('../../../../helpers/utils/reviewNotifier');
const {isEditorialLead}=require('../../../../helpers/utils/cms-permissions');
const {contentError}=require('../../../../helpers/utils/editorial-write');
const {InternalServerError,NotFoundError,ForbiddenError}=require('../../../../helpers/errors');
function translations(input,patch=false){
 const translationValues={},updatedTranslationFields=[];
 for(const locale of ['en','uz'])for(const field of ['title','description']){
  if(!input?.[locale]||(patch&&input[locale][field]===undefined))continue;
  const key=field+'_'+locale;translationValues[key]=input[locale][field]??null;updatedTranslationFields.push(key);
 }
 return {translationValues,updatedTranslationFields};
}
function visibility(payload){
 if(payload.actor_role==='author'){
  if(payload.status==='published')throw new ForbiddenError('Video harus disetujui Pemimpin Redaksi. Gunakan tindakan Terbitkan pada versi yang disetujui.');
  return {status:payload.status==='draft'?'draft':'review',is_active:false};
 }
 if(payload.status==='draft'||payload.status==='review')return {status:payload.status,is_active:false};
 return payload.is_active===false?{status:'review',is_active:false}:{status:'published',is_active:true};
}
class YoutubeCommandDomain{
 constructor(db){this.db=db;this.command=new Command(db);this.query=new Query(db);}
 async existing(id,actorId,role){
  const result=await this.query.findOneById(id);if(!result)throw new InternalServerError('Tidak dapat memuat video.');
  const video=result.rows[0];if(!video)throw new NotFoundError('Video tidak ditemukan.');
  if(!isEditorialLead(role)&&video.author_id!==actorId)throw new ForbiddenError('Penulis hanya dapat mengubah videonya sendiri.');return video;
 }
 async addYoutubeVideo(payload){try{
  const result=await this.command.insertOne({id:randomUUID(),actor:payload,title:payload.title,description:payload.description||null,url:payload.url,author_id:payload.actor_id,created_at:new Date(),metadata:payload,...translations(payload.translations),...visibility(payload)});
  if(!result)throw new InternalServerError('Video belum dapat disimpan.');
  if(result.rows[0].status==='review')void notifyEditorsOfSubmission({db:this.db,actorId:payload.actor_id,actorName:payload.actor_name,resourceLabel:'video',title:payload.title});
  return wrapper.data(result.rows[0]);
 }catch(error){return wrapper.error(contentError(error));}}
 async updateYoutubeVideo(payload){try{
  const video=await this.existing(payload.id,payload.actor_id,payload.actor_role);
  const result=await this.command.updateOne({id:payload.id,actor:payload,expected_version:payload.expected_version??video.editorial_version,title:payload.title,description:payload.description||null,url:payload.url,metadata:payload,...translations(payload.translations,true),...visibility({...payload,status:payload.actor_role==='author'?payload.status||'draft':payload.status})});
  if(!result)throw new InternalServerError('Video belum dapat diperbarui.');
  if(result.rows[0].status==='review'&&video.status!=='review')void notifyEditorsOfSubmission({db:this.db,actorId:payload.actor_id,actorName:payload.actor_name,resourceLabel:'video',title:payload.title});
  return wrapper.data(result.rows[0]);
 }catch(error){return wrapper.error(contentError(error));}}
 async deleteYoutubeVideo(payload){try{
  const video=await this.existing(payload.id,payload.actor_id,payload.actor_role);
  const result=await this.command.deleteOne(payload.id,payload,video.editorial_version);
  if(!result)throw new InternalServerError('Video belum dapat dihapus.');return wrapper.data(result.rows[0]);
 }catch(error){return wrapper.error(contentError(error));}}
}
module.exports=YoutubeCommandDomain;
