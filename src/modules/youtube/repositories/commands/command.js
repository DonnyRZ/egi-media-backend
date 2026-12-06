const {guardContent}=require('../../../../helpers/utils/editorial-write');
const {buildAuditLogQuery}=require('../../../../helpers/utils/audit_log');
const META=['format','poster_landscape','poster_portrait','duration_seconds','category_id','program_id','episode_number'];
const TRANSLATIONS=['title_en','description_en','title_uz','description_uz'];
const REVIEW=['editorial_version','approved_version','approved_by','approved_at','review_note'];
const COLUMNS=['id','title','description','url','is_active','author_id','status','created_at',...TRANSLATIONS,...META];
const RETURNING=[...COLUMNS,...REVIEW].join(',');
class YoutubeCommand {
 constructor(db){this.db=db;}
 audit(payload,action){return buildAuditLogQuery({user_id:payload.actor.actor_id,table_name:'youtube_videos',record_id:payload.id,action,new_data:{title:payload.title,status:payload.status}});}
 async insertOne(payload){
  const values=COLUMNS.map(key=>META.includes(key)?payload.metadata?.[key]??null:payload[key]??null);
  const query=`INSERT INTO youtube_videos (${COLUMNS.join(',')}) VALUES (${COLUMNS.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING ${RETURNING}`;
  const results=await this.db.executeTransaction([guardContent('video',payload.id,payload.actor,null,true),{query,values},this.audit(payload,'CREATE')],{throwOnError:true});return results[1];
 }
 async updateOne(payload){
  const columns=['title','description','url','is_active','status',...TRANSLATIONS.filter(key=>payload.updatedTranslationFields.includes(key)),...META.filter(key=>payload.metadata?.[key]!==undefined)];
  const values=columns.map(key=>TRANSLATIONS.includes(key)?payload.translationValues[key]:META.includes(key)?payload.metadata[key]??null:payload[key]);values.push(payload.id);
  const query=`UPDATE youtube_videos SET ${columns.map((key,i)=>key+'=$'+(i+1)).join(',')},editorial_version=editorial_version+1,approved_version=NULL,approved_by=NULL,approved_at=NULL,review_note=NULL WHERE id=$${values.length} RETURNING ${RETURNING}`;
  const results=await this.db.executeTransaction([guardContent('video',payload.id,payload.actor,payload.expected_version),{query,values},this.audit(payload,'UPDATE')],{throwOnError:true});return results[1];
 }
 async deleteOne(id,actor,version){
  const results=await this.db.executeTransaction([guardContent('video',id,actor,version),{query:`DELETE FROM youtube_videos WHERE id=$1 RETURNING ${RETURNING}`,values:[id]},this.audit({id,actor},'DELETE')],{throwOnError:true});return results[1];
 }
}
module.exports=YoutubeCommand;
