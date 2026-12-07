const {randomUUID}=require('node:crypto');
class AuthorCommand {
 constructor(db){this.db=db;}
 guard(page,payload,actor){return {query:'SELECT guard_cms_author_draft($1,$2,$3,$4,$5)',values:[page,actor.actor_id,actor.actor_role,payload.revision,payload.base_revision]};}
 draft(page,payload,actor){return {query:`INSERT INTO cms_curation_author_drafts(page_key,author_id,revision,base_published_revision,base_media_version,slots)
  VALUES($1,$2,$3+1,$4,$5,$6) ON CONFLICT(page_key,author_id) DO UPDATE SET revision=excluded.revision,
  base_published_revision=excluded.base_published_revision,base_media_version=excluded.base_media_version,slots=excluded.slots,updated_at=now()
  RETURNING revision`,values:[page,actor.actor_id,payload.revision,payload.base_revision,payload.media_version,payload.slots]};}
 audit(page,actor){return {query:`INSERT INTO audit_logs(id,user_id,table_name,action,new_data,resource_type,article_title,created_at)
  VALUES($1,$2,'cms_curation_author_drafts','UPDATE',$3,'Kurasi',$4,now())`,values:[randomUUID(),actor.actor_id,JSON.stringify({page,private_draft:true}),page==='home'?'Beranda EGI Media':page]};}
 save(page,payload,actor){return this.db.executeTransaction([this.guard(page,payload,actor),this.draft(page,payload,actor),this.audit(page,actor)],{throwOnError:true});}
}
module.exports=AuthorCommand;
