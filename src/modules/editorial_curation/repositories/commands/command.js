const {randomUUID}=require('node:crypto');
class Command {
  constructor(db){this.db=db;}
  lock(page,revision){return {query:'SELECT assert_curation_revision($1,$2)',values:[page,revision]};}
  publisher(user){return {query:'SELECT guard_cms_curation_publisher($1)',values:[user]};}
  draft(page,payload,user){return {query:`UPDATE cms_curation_drafts SET draft=$2,base_media_version=$3,
    revision=revision+1,updated_by=$4,updated_at=now() WHERE page_key=$1 RETURNING revision`,
    values:[page,payload.slots,payload.media_version||null,user]};}
  publish(page,payload,user){return {query:`UPDATE cms_curation_drafts SET published=$2,draft=NULL,base_media_version=NULL,
    revision=revision+1,published_revision=revision+1,updated_by=$3,published_at=now(),updated_at=now() WHERE page_key=$1 RETURNING revision`,values:[page,payload.slots,user]};}
  audit(page,payload,user,publish,before){return {query:`INSERT INTO audit_logs(id,user_id,table_name,record_id,action,old_data,new_data,resource_type,article_title,created_at)
    VALUES($1,$2,'cms_curation_drafts',$3,$4,$5,$6,'Kurasi',$7,now())`,
    values:[randomUUID(),user,page==='home'?null:page,publish?'PUBLISHED':'UPDATE',JSON.stringify(before),JSON.stringify({page,slots:payload.slots}),page==='home'?'Beranda EGI Media':page]};}
  execute(queries){return this.db.executeTransaction(queries,{throwOnError:true});}
}
module.exports=Command;
