const {InternalServerError}=require('../../../../helpers/errors');
const FIELDS='id,client_request_id,page_key,requested_by,slots,base_published_revision,base_published_slots,base_media_version,draft_revision,status,note,reviewed_by,review_note,created_at,reviewed_at';
class CurationQuery {
 constructor(db){this.db=db;}
 async rows(sql,values){const result=await this.db.executeQuery(sql,values);if(!result)throw new InternalServerError('Pengajuan belum dapat dimuat.');return result.rows;}
 async byId(id){return (await this.rows('SELECT '+FIELDS+' FROM cms_curation_submissions WHERE id=$1',[id]))[0]||null;}
 async byClient(id,user){return (await this.rows('SELECT '+FIELDS+' FROM cms_curation_submissions WHERE client_request_id=$1 AND requested_by=$2',[id,user]))[0]||null;}
 async latest(page,user){return (await this.rows('SELECT id,status,draft_revision,note,review_note,created_at,reviewed_at FROM cms_curation_submissions WHERE page_key=$1 AND requested_by=$2 ORDER BY created_at DESC,id DESC LIMIT 1',[page,user]))[0]||null;}
}
module.exports=CurationQuery;
