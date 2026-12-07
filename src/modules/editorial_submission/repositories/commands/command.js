const {randomUUID}=require('node:crypto');
const {ConflictError,BadRequestError}=require('../../../../helpers/errors');
class Command {
 constructor(db){this.db=db;}
 actor(actor){return {query:'SELECT guard_cms_editorial_actor($1,$2,true)',values:[actor.actor_id,actor.actor_role]};}
 recipients(){return {query:"SELECT id FROM users WHERE role::text IN ('superadmin','editor_in_chief') AND deleted_at IS NULL FOR SHARE",minRowCount:1,rowCountError:new BadRequestError('Belum ada peninjau aktif untuk menerima pengajuan.')};}
 supersede(page,actor){return {query:"UPDATE cms_curation_submissions SET status='superseded',reviewed_at=now() WHERE page_key=$1 AND requested_by=$2 AND status='pending'",values:[page,actor.actor_id]};}
 insert(id,page,payload,actor){return {query:`INSERT INTO cms_curation_submissions(id,client_request_id,page_key,requested_by,slots,
  base_published_revision,base_published_slots,base_media_version,draft_revision,note)
  SELECT $1,$2,$3,$4,$5,$6,d.published,$7,$8,$9 FROM cms_curation_drafts d WHERE d.page_key=$3
  RETURNING id,status,draft_revision`,values:[id,payload.client_request_id,page,actor.actor_id,payload.slots,payload.base_revision,payload.media_version,payload.revision+1,payload.note||'']};}
 notifyLeads(id,page,title,actor){return {query:`INSERT INTO notifications(id,user_id,title,message,channel,status,sent_at,created_at,action_url)
  SELECT gen_random_uuid(),u.id,'Pengajuan perubahan kurasi',coalesce(a.full_name,'Penulis')||' mengajukan perubahan pada '||$2,
   'in_app','sent',now(),now(),'/cms/pengajuan?kind=curation&id='||$1::text
  FROM users u JOIN users a ON a.id=$3 WHERE u.role::text IN ('superadmin','editor_in_chief') AND u.deleted_at IS NULL`,values:[id,title,actor.actor_id]};}
 lock(id){return {query:"SELECT id FROM cms_curation_submissions WHERE id=$1 AND status='pending' FOR UPDATE",values:[id],minRowCount:1,rowCountError:new ConflictError('Pengajuan sudah ditindaklanjuti atau digantikan. Muat antrean terbaru.')};}
 baseline(request){return {query:'SELECT page_key FROM cms_curation_drafts WHERE page_key=$1 AND published_revision=$2 FOR UPDATE',values:[request.page_key,request.base_published_revision],minRowCount:1,rowCountError:new ConflictError('Susunan publik sudah berubah sejak pengajuan ini dibuat. Minta Penulis meninjau dan mengajukan ulang.')};}
 resolve(request,actor,publish,note){return {query:`UPDATE cms_curation_submissions SET status=$2,reviewed_by=$3,review_note=$4,reviewed_at=now()
  WHERE id=$1 AND status='pending' RETURNING id,status`,values:[request.id,publish?'published':'revision',actor.actor_id,note||null],minRowCount:1,rowCountError:new ConflictError('Pengajuan sudah berubah.')};}
 clearPrivate(request){return {query:'DELETE FROM cms_curation_author_drafts WHERE page_key=$1 AND author_id=$2 AND revision=$3',values:[request.page_key,request.requested_by,request.draft_revision]};}
 notifyAuthor(request,publish,note){return {query:`INSERT INTO notifications(id,user_id,title,message,channel,status,sent_at,created_at,action_url)
  SELECT gen_random_uuid(),u.id,$2,$3,'in_app','sent',now(),now(),$4 FROM users u WHERE u.id=$1 AND u.deleted_at IS NULL`,values:[request.requested_by,publish?'Pengajuan kurasi telah diterbitkan':'Pengajuan kurasi perlu revisi',publish?'Susunan halaman yang Anda ajukan sudah tampil di situs.':note,'/cms/kurasi?page='+encodeURIComponent(request.page_key)]};}
 audit(request,actor,action,note){return {query:`INSERT INTO audit_logs(id,user_id,table_name,record_id,action,new_data,resource_type,article_title,created_at)
  VALUES($1,$2,'cms_curation_submissions',$3,$4,$5,'Pengajuan Redaksi',$6,now())`,values:[randomUUID(),actor.actor_id,request.id,action,JSON.stringify({page:request.page_key,note:note||null}),request.page_key==='home'?'Beranda EGI Media':request.page_key]};}
 execute(operations){return this.db.executeTransaction(operations,{throwOnError:true});}
}
module.exports=Command;
