const Query=require('./query');
const CurationReader=require('../../../editorial_curation/repositories/queries/domain');
const {NotFoundError}=require('../../../../helpers/errors');
class Domain {
 constructor(db){this.query=new Query(db);this.curation=new CurationReader(db);}
 list(params){return this.query.list(params);}
 latest(page,actor){return this.query.latest(page,actor.actor_id);}
 async detail(kind,id){
  const summary=await this.query.summary(kind,id);if(!summary)throw new NotFoundError('Pengajuan tidak ditemukan.');
  if(kind==='curation'){
   const request=await this.query.byId(id);
   const [before,after]=await Promise.all([this.curation.content(request.page_key,request.base_published_slots),this.curation.content(request.page_key,request.slots)]);
   return {...summary,request,before:{slots:request.base_published_slots,...before},after:{slots:request.slots,...after}};
  }
  return {...summary,content:kind==='article'?await this.query.article(id):await this.query.video(id)};
 }
}
module.exports=Domain;
