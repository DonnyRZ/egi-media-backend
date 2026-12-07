const QueryDomain=require('../queries/domain');
const Command=require('./command');
const MediaCommand=require('../../../media_network/repositories/commands/domain');
const MediaReader=require('../../../media_network/repositories/queries/domain');
const {BadRequestError,ConflictError}=require('../../../../helpers/errors');
class Domain {
  constructor(db){this.reader=new QueryDomain(db);this.command=new Command(db);this.media=new MediaCommand(db);this.mediaReader=new MediaReader(db);}
  async preview(page,payload){
    await this.validate(page,payload);
    if(page==='home')return {media:null};
    const profile=await this.mediaReader.profile(page);
    const slots=Object.entries(payload.slots).filter(([name])=>['lead','supporting','viral'].includes(name))
      .flatMap(([slot,ids])=>ids.flatMap((article_id,index)=>article_id?[{slot,position:index+1,article_id}]:[]));
    const media=await this.mediaReader.landing(page,{lang:'id',layout:'desktop'},{...profile,slots});
    const selected=await this.reader.content(page,payload.slots);
    const byId=new Map([...media.videos,...selected.videos].map(video=>[video.id,video]));
    const ids=[...new Set([...payload.slots.videos.filter(Boolean),...media.videos.map(video=>video.id)])];
    return {media:{...media,videos:ids.flatMap(id=>byId.has(id)?[byId.get(id)]:[]).slice(0,12)}};
  }
  async validate(page,payload){
    const media=await this.reader.page(page);
    if(media&&media.version!==payload.media_version)throw new ConflictError('Media sudah berubah. Muat ulang kurasi.');
    const entries=Object.entries(payload.slots);
    const articles=entries.filter(([name])=>!['videos','featuredVideo'].includes(name)).flatMap(([,ids])=>ids.filter(Boolean));
    const videos=[...(payload.slots.videos||[]),...(payload.slots.featuredVideo||[])].filter(Boolean);
    if(new Set(articles).size!==articles.length||new Set(videos).size!==videos.length)throw new BadRequestError('Konten tidak boleh mengisi dua posisi dalam susunan yang sama.');
    const [a,v]=await Promise.all([this.reader.query.eligibleArticles(articles,media?.id||null),this.reader.query.eligibleVideos(videos,media?.id||null)]);
    if(a.length!==articles.length||v.length!==videos.length)throw new BadRequestError('Pilih konten terbit dari media yang sesuai. Slot video ini hanya menerima video horizontal.');
    return media;
  }
  async save(page,payload,user,publish=false,extra={before:[],after:[]}){
    const media=await this.validate(page,payload);
    const before=await this.reader.query.document(page);
    const operations=[...extra.before,...(publish?[this.command.publisher(user)]:[]),this.command.lock(page,payload.revision),publish?this.command.publish(page,payload,user):this.command.draft(page,payload,user),this.command.audit(page,payload,user,publish,before),...extra.after];
    try{
      if(publish&&media){
        const topics=await this.reader.query.topics(media.id);
        await this.media.save(media.id,{...media,topics,lead_id:payload.slots.lead[0]||null,
          supporting_ids:payload.slots.supporting,viral_ids:payload.slots.viral},operations);
      }else await this.command.execute(operations);
    }catch(error){if(error.code==='40001'||error.message==='MEDIA_VERSION_CONFLICT')throw new ConflictError('Susunan atau media sudah berubah. Muat ulang sebelum menyimpan.');throw error;}
    return {...await this.reader.read(page),revision:payload.revision+1};
  }
}
module.exports=Domain;
