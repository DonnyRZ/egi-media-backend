const {guardContent,guardSubmissionPublication}=require('../../../../helpers/utils/editorial-write');
const {buildAuditLogQuery}=require('../../../../helpers/utils/audit_log');
const {ConflictError}=require('../../../../helpers/errors');
const TABLES={article:'articles',video:'youtube_videos'};
class Command{
 constructor(db){this.db=db;}
 async review(kind,current,payload,actor){
  const table=TABLES[kind],approved=payload.action==='approve',status=approved?'approved':'draft';
  const update={query:'UPDATE '+table+' SET status=$2,approved_version=CASE WHEN $3 THEN editorial_version ELSE NULL END,approved_by=CASE WHEN $3 THEN $4::uuid ELSE NULL END,approved_at=CASE WHEN $3 THEN now() ELSE NULL END,review_note=$5'+(kind==='video'?',is_active=false':',updated_at=now()')+" WHERE id=$1 AND editorial_version=$6 AND status::text=ANY($7::text[]) RETURNING id,status,editorial_version,approved_version,approved_by,approved_at,review_note",
   values:[current.id,status,approved,actor.actor_id,payload.note||null,payload.expected_version,approved?['review']:['review','approved']],minRowCount:1,rowCountError:new ConflictError('Antrean pemeriksaan sudah berubah. Muat ulang konten.')};
  const audit=buildAuditLogQuery({user_id:actor.actor_id,table_name:table,record_id:current.id,action:approved?'APPROVED':'REVISION_REQUESTED',article_title:current.title,old_data:{status:current.status,editorial_version:current.editorial_version},new_data:{status,editorial_version:payload.expected_version,note:payload.note||null},ip_address:actor.ip_address,user_agent:actor.user_agent});
  const result=await this.db.executeTransaction([guardContent(kind,current.id,actor,payload.expected_version),update,audit],{throwOnError:true});return result[1].rows[0];
 }
 async videoStatus(current,payload,actor){
  const published=payload.status==='published';
  const update={query:'UPDATE youtube_videos SET status=$2,is_active=$3,approved_version=CASE WHEN $3 THEN approved_version ELSE NULL END,approved_by=CASE WHEN $3 THEN approved_by ELSE NULL END,approved_at=CASE WHEN $3 THEN approved_at ELSE NULL END WHERE id=$1 RETURNING id,status,is_active,editorial_version,approved_version,approved_by,approved_at,review_note',values:[current.id,payload.status,published]};
  const audit=buildAuditLogQuery({user_id:actor.actor_id,table_name:'youtube_videos',record_id:current.id,action:published?'PUBLISHED':payload.status==='review'?'SUBMITTED_FOR_REVIEW':'REVERTED_TO_DRAFT',article_title:current.title,old_data:{status:current.status},new_data:{status:payload.status},ip_address:actor.ip_address,user_agent:actor.user_agent});
  const guards=[guardContent('video',current.id,actor,payload.expected_version,false,payload.status),...(payload.from_submission?[guardSubmissionPublication('video',current.id,payload.expected_version)]:[])];
  const result=await this.db.executeTransaction([...guards,update,audit],{throwOnError:true});return result[guards.length].rows[0];
 }
}
module.exports=Command;
