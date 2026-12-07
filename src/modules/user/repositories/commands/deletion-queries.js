const {ForbiddenError}=require('../../../../helpers/errors');
const {emailLookupCandidates}=require('../../../../helpers/utils/crypto_helper');
function actorGuard(actor){return {query:"SELECT id FROM users WHERE id=$1 AND role='superadmin' AND deleted_at IS NULL FOR SHARE",values:[actor],minRowCount:1,rowCountError:new ForbiddenError('Hanya Super Admin yang dapat menghapus pengguna.')};}
function reclaimDeletedEmail(email,actor){return {query:`WITH removed AS (
 DELETE FROM users WHERE email=ANY($1::text[]) AND deleted_at IS NOT NULL RETURNING id,full_name,role
 ) INSERT INTO audit_logs(id,user_id,table_name,resource_type,record_id,action,old_data,new_data,created_at)
 SELECT gen_random_uuid(),$2,'users','User',id,'DELETE',json_build_object('full_name',full_name,'role',role),
 json_build_object('deleted',true,'permanent',true,'reason','email_reused'),now() FROM removed`,values:[emailLookupCandidates(email),actor]};}
module.exports={actorGuard,reclaimDeletedEmail};
