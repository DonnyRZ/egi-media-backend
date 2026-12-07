const Query=require('./query');
const {BadRequestError,NotFoundError}=require('../../../../helpers/errors');
const ArticleDomain=require('../../../article/repositories/queries/domain');
class Domain {
  constructor(db){this.query=new Query(db);this.mapper=new ArticleDomain(db);}
  async page(key){
    if(key==='home')return null;
    if(!/^[0-9a-f-]{36}$/i.test(key))throw new BadRequestError('Invalid page');
    const profile=await this.query.publication(key);
    if(!profile?.is_enabled)throw new NotFoundError('Media not found');
    return profile;
  }
  async read(key,actor){
    await this.page(key);let document=await this.query.document(key);
    if(actor?.actor_role==='author'){
      const own=await this.query.authorDraft(key,actor.actor_id);
      document={...document,revision:own?.revision??0,draft:own?.slots??null,
        base_media_version:own?.base_media_version??null,published_revision:own?.base_published_revision??document.published_revision,
        actual_published_revision:document.published_revision,needs_rebase:Boolean(own&&own.base_published_revision!==document.published_revision)};
    }
    return {...document,...await this.content(key,document.draft||document.published)};
  }
  async content(key,slots,lang='id'){
    const entries=Object.entries(slots||{}),category=key==='home'?null:key;
    const articleIds=entries.filter(([name])=>!['videos','featuredVideo'].includes(name)).flatMap(([,ids])=>ids.filter(Boolean));
    const videoIds=[...(slots?.videos||[]),...(slots?.featuredVideo||[])].filter(Boolean);
    const [articles,videos]=await Promise.all([this.query.contentArticles(articleIds,category),this.query.contentVideos(videoIds,category)]);
    return {articles:articles.map(article=>this.mapper.mapListItem(article,lang)),videos:videos.map(video=>({...video,title:video['title_'+lang]||video.title,description:video['description_'+lang]||video.description}))};
  }
  async published(key,lang='id'){
    await this.page(key);const {published}=await this.query.document(key);
    if(!published)return {slots:null};
    const category=key==='home'?null:key;
    const entries=Object.entries(published);
    const articles=entries.filter(([name])=>!['videos','featuredVideo'].includes(name)).flatMap(([,ids])=>ids.filter(Boolean));
    const videos=[...(published.videos||[]),...(published.featuredVideo||[])].filter(Boolean);
    const [validArticles,validVideos]=await Promise.all([this.query.eligibleArticles(articles,category),this.query.eligibleVideos(videos,category)]);
    const allowedArticles=new Set(validArticles.map(row=>row.id)),allowedVideos=new Set(validVideos.map(row=>row.id));
    const slots=Object.fromEntries(entries.map(([name,ids])=>[name,ids.map(id=>(['videos','featuredVideo'].includes(name)?allowedVideos:allowedArticles).has(id)?id:null)]));
    return {slots,...await this.content(key,slots,lang)};
  }
}
module.exports=Domain;
