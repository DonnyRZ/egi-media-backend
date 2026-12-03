const Query=require('./query');
const ArticleDomain=require('../../../article/repositories/queries/domain');
const {NotFoundError,BadRequestError}=require('../../../../helpers/errors');
class Domain {
  constructor(db){this.query=new Query(db);this.mapper=new ArticleDomain(db);}
  localized(row,lang){return {...row,name:row['name_'+lang]||row.name,slug:row['slug_'+lang]||row.slug};}
  async list(lang){return (await this.query.publications()).map(row=>this.localized(row,lang));}
  async resolve(kind,key,lang='id'){
    if(kind==='categories'){const media=await this.query.publication(key);return media?this.profile(media.id,lang):null;}
    if(kind==='kolom'){
      const rows=await this.query.rows("SELECT category_id FROM columns WHERE (id::text=$1 OR slug=$1 OR slug_en=$1 OR slug_uz=$1) AND deleted_at IS NULL AND status='published' AND translation_status='ready' AND isfinite(published_at) AND published_at<=now() LIMIT 1",[key]);
      return rows[0]?.category_id?this.profile(rows[0].category_id,lang):null;
    }
    const sql=kind==='topics'
      ? 'SELECT category_id FROM topics WHERE id::text=$1 OR slug=$1 OR slug_en=$1 OR slug_uz=$1 LIMIT 1'
      : "SELECT category_id FROM articles WHERE (id::text=$1 OR slug=$1 OR slug_en=$1 OR slug_uz=$1) AND deleted_at IS NULL AND status='published' AND translation_status='ready' AND isfinite(published_at) AND published_at<=now() LIMIT 1";
    const rows=await this.query.rows(sql,[key]);return rows[0]?.category_id?this.profile(rows[0].category_id,lang):null;
  }
  async profile(key,lang='id',privateRead=false){
    const profile=await this.query.publication(key);
    if(!profile)throw new NotFoundError('Media not found');
    const [topics,slots]=await Promise.all([this.query.topics(profile.id),this.query.slots(profile.id,privateRead)]);
    return {...this.localized(profile,lang),topics:topics.filter(t=>privateRead||t.navigation_active).map(t=>this.localized(t,lang)),slots};
  }
  mapArticle(row,lang){
    const article=this.mapper.mapListItem(row,lang);
    return {...article,author:{id:row.author_id,full_name:'Tim Redaksi'},category:{...article.category,slug:row.category_slug},topic_name:row['topic_name_'+lang]||row.topic_name};
  }
  async landing(key,{lang='id',layout='desktop'}={},profileOverride=null){
    const media=profileOverride||await this.profile(key,lang);
    const asOf=new Date().toISOString();const pageSize=layout==='compact'?3:4;
    const used=[];
    const take=async(options)=>{
      let rows=await this.query.articles(media.id,{...options,asOf,exclude:[...used,...(options.avoid||[]),...(options.reserve||[])]});
      if(!rows.length&&options.avoid?.length)rows=await this.query.articles(media.id,{...options,asOf,exclude:[...used,...(options.reserve||[])]});
      used.push(...rows.map(a=>a.id));return rows.map(a=>this.mapArticle(a,lang));
    };
    const leadPin=media.slots.find(s=>s.slot==='lead');
    const supportPins=media.slots.filter(s=>s.slot==='supporting'&&s.position<=3);
    const viralPins=media.slots.filter(s=>s.slot==='viral'&&s.position<=3).sort((a,b)=>a.position-b.position).map(s=>s.article_id);
    const openingPins=[leadPin?.article_id,...supportPins.map(s=>s.article_id)];
    const reserve=viralPins.filter(id=>!openingPins.includes(id));
    const lead=(await take({preferred:leadPin?[leadPin.article_id]:[],avoid:leadPin?[]:supportPins.map(s=>s.article_id),reserve,limit:1}))[0]||null;
    const supporting=[];
    for(let position=1;position<=3;position++){
      const pin=supportPins.find(s=>s.position===position);
      const items=await take({preferred:pin?[pin.article_id]:[],avoid:supportPins.filter(s=>s.position>position).map(s=>s.article_id),reserve,limit:1});
      supporting.push(...items);
    }
    // Viral is a manual publication-specific selection, without an automatic fill.
    const viral=await take({preferred:viralPins,onlyPreferred:true,limit:3});
    const latest=await take({limit:pageSize});
    const modules=[];
    const moduleTopics=media.topics;
    // CMS selections open the carousel; remaining active topics follow navigation order.
    const moduleIds=[...new Set([...media.module_topic_ids,...moduleTopics.map(topic=>topic.id)])];
    for(const id of moduleIds){
      const rawTopic=moduleTopics.find(t=>t.id===id);if(!rawTopic)continue;
      const topic=this.localized(rawTopic,lang);
      const articles=await take({topic:id,preferred:media.topic_leads[id]?[media.topic_leads[id]]:[],limit:3});
      if(articles.length)modules.push({topic,articles});
    }
    const videos=(await this.query.videos(media.id)).map(v=>({...v,title:v['title_'+lang]||v.title,description:v['description_'+lang]||v.description}));
    const last=latest.at(-1);
    const next=last?await this.query.articles(media.id,{exclude:used,asOf,limit:1,cursor:{id:last.id,published_at:last.published_at}}):[];
    const firstIds=new Set(latest.map(a=>a.id));const excluded=used.filter(id=>!firstIds.has(id));
    const pagination=await this.query.latestPage(media.id,{exclude:excluded,limit:pageSize,asOf});
    return {media,lead,supporting,viral,latest,modules,videos,exclude_ids:used,
      latest_pagination:{total:pagination.total,page_size:pageSize,as_of:asOf,exclude_ids:excluded},
      next_cursor:next.length?Buffer.from(JSON.stringify({id:last.id,published_at:last.published_at})).toString('base64url'):null};
  }
  async latest(key,{lang='id',cursor,exclude_ids='',limit=4,page,as_of,anchor_id}){
    const media=await this.query.publication(key);if(!media)throw new NotFoundError('Media not found');
    if(page!==undefined){
      const result=await this.query.latestPage(media.id,{exclude:exclude_ids?exclude_ids.split(','):[],limit:Number(limit),page:Number(page),asOf:as_of||null,anchor:anchor_id||null});
      return {items:result.items.map(a=>this.mapArticle(a,lang)),total:result.total,page:result.page,page_size:Number(limit)};
    }
    let position=null;
    try{if(cursor)position=JSON.parse(Buffer.from(cursor,'base64url').toString());}catch{throw new BadRequestError('Invalid continuation cursor');}
    if(position&&(!/^[0-9a-f-]{36}$/i.test(position.id)||!Number.isFinite(Date.parse(position.published_at))))throw new BadRequestError('Invalid continuation cursor');
    const excluded=exclude_ids?exclude_ids.split(','):[];
    const rows=await this.query.articles(media.id,{exclude:excluded,limit:Number(limit)+1,cursor:position});
    const items=rows.slice(0,Number(limit));const last=items.at(-1);
    return {items:items.map(a=>this.mapArticle(a,lang)),next_cursor:rows.length>Number(limit)?Buffer.from(JSON.stringify({id:last.id,published_at:last.published_at})).toString('base64url'):null};
  }
}
module.exports=Domain;
