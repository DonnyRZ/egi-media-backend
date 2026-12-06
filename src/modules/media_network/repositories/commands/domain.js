const Query=require('../queries/query');
const {BadRequestError,ConflictError,InternalServerError}=require('../../../../helpers/errors');
class Domain {
  constructor(db){this.db=db;this.query=new Query(db);}
  async save(key,payload,transactionTail=[]){
    const current=await this.query.publication(key);
    if(!current)throw new BadRequestError('Media not found');
    if(current.version!==payload.version)throw new ConflictError('Pengaturan media berubah. Muat ulang sebelum menyimpan.');
    const topics=await this.query.topics(current.id);const owned=new Set(topics.map(t=>t.id));
    if(payload.topics.some(t=>!owned.has(t.id))||payload.module_topic_ids.some(id=>!owned.has(id)))throw new BadRequestError('Choose topics from this media');
    const activation=new Map(topics.map(topic=>[topic.id,topic.navigation_active]));for(const topic of payload.topics)activation.set(topic.id,topic.navigation_active);
    if(payload.module_topic_ids.some(id=>!activation.get(id)&&!current.module_topic_ids.includes(id)))throw new BadRequestError('Pilih topik aktif untuk carousel media.');
    const opening=[payload.lead_id,...payload.supporting_ids].filter(Boolean);
    if(new Set(opening).size!==opening.length)throw new BadRequestError('Opening stories must be different');
    const viral=payload.viral_ids?.filter(Boolean);
    if(viral&&(new Set(viral).size!==viral.length||viral.some(id=>opening.includes(id))))throw new BadRequestError('Artikel Viral harus berbeda dari Berita utama dan Sorotan');
    const ids=[...new Set([...opening,...(viral||[]),...Object.values(payload.topic_leads)])];
    const valid=await this.query.rows('SELECT id FROM articles WHERE id=ANY($1::uuid[]) AND category_id=$2 AND deleted_at IS NULL',[ids,current.id]);
    if(valid.length!==ids.length)throw new BadRequestError('Choose stories from this media');
    if(viral?.length){
      const published=await this.query.articles(current.id,{preferred:viral,onlyPreferred:true,limit:3});
      if(published.length!==viral.length)throw new BadRequestError('Pilih artikel Viral yang sudah published, terjemahan siap, dan waktu publikasinya sudah tiba');
    }
    for(const [topic,article] of Object.entries(payload.topic_leads)){
      if(!owned.has(topic))throw new BadRequestError('Invalid module topic');
      const match=await this.query.rows('SELECT article_id FROM article_topics WHERE article_id=$1 AND topic_id=$2',[article,topic]);
      if(!match.length)throw new BadRequestError('Featured story must belong to its module topic');
    }
    const queries=[{query:'SELECT assert_media_version($1,$2)',values:[current.id,payload.version]},
      {query:`UPDATE media_publications SET display_name=$2,logo_url=$3,accent_color=$4,network_order=$5,is_enabled=$6,module_topic_ids=$7,topic_leads=$8,version=version+1,updated_at=now() WHERE category_id=$1 AND version=$9 RETURNING version`,values:[current.id,payload.display_name,payload.logo_url||null,payload.accent_color,payload.network_order,payload.is_enabled,payload.module_topic_ids,payload.topic_leads,payload.version]}];
    queries.push({query:"DELETE FROM category_editorial_slots WHERE category_id=$1 AND slot IN ('lead','supporting')",values:[current.id]});
    const slots=[['lead',1,payload.lead_id],...payload.supporting_ids.map((id,i)=>['supporting',i+1,id])];
    for(const [slot,position,id] of slots.filter(x=>x[2]))queries.push({query:'INSERT INTO category_editorial_slots(category_id,slot,position,article_id) VALUES($1,$2,$3,$4)',values:[current.id,slot,position,id]});
    if(payload.viral_ids!==undefined){
      queries.push({query:"DELETE FROM category_editorial_slots WHERE category_id=$1 AND slot='viral'",values:[current.id]});
      payload.viral_ids.forEach((id,index)=>{if(id)queries.push({query:"INSERT INTO category_editorial_slots(category_id,slot,position,article_id) VALUES($1,'viral',$2,$3)",values:[current.id,index+1,id]});});
    }
    for(const t of payload.topics)queries.push({query:'UPDATE topics SET navigation_order=$2,navigation_active=$3 WHERE id=$1 AND category_id=$4',values:[t.id,t.navigation_order,t.navigation_active,current.id]});
    const result=await this.db.executeTransaction([...queries,...transactionTail],{throwOnError:transactionTail.length>0});
    if(!result){const next=await this.query.publication(key);if(next.version!==payload.version)throw new ConflictError('Pengaturan media berubah. Muat ulang.');throw new InternalServerError('Could not save media');}
    return {version:result[1].rows[0].version};
  }
}
module.exports=Domain;
