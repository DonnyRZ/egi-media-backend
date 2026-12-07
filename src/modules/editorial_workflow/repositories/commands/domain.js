const Query=require('../queries/query'),Command=require('./command');
const {NotFoundError,ForbiddenError,BadRequestError}=require('../../../../helpers/errors');
const {isEditorialLead}=require('../../../../helpers/utils/cms-permissions');
const {assertStatus}=require('../../../../helpers/utils/editorial-write');
class Domain{
 constructor(db){this.query=new Query(db);this.command=new Command(db);}
 async review(kind,id,payload,actor){
  if(!isEditorialLead(actor.actor_role))throw new ForbiddenError('Hanya Pemimpin Redaksi dan Super Admin yang dapat memberikan persetujuan.');
  const current=await this.query.find(kind,id);if(!current)throw new NotFoundError('Konten tidak ditemukan.');
  if(current.status!=='review'&&!(current.status==='approved'&&payload.action==='revision'))throw new BadRequestError('Konten harus diajukan untuk pemeriksaan terlebih dahulu.');
  return this.command.review(kind,current,payload,actor);
 }
 async videoStatus(id,payload,actor){
  const current=await this.query.find('video',id);if(!current)throw new NotFoundError('Video tidak ditemukan.');
  if(!isEditorialLead(actor.actor_role)&&current.author_id!==actor.actor_id)throw new ForbiddenError('Penulis hanya dapat mengubah videonya sendiri.');
  assertStatus(actor.actor_role,current,payload.status);
  return this.command.videoStatus(current,payload,actor);
 }
}
module.exports=Domain;
