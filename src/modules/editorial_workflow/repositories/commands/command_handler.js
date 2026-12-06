const Domain=require('./domain');
module.exports=class Handler{constructor(db){this.domain=new Domain(db);}review(...args){return this.domain.review(...args);}videoStatus(...args){return this.domain.videoStatus(...args);}};
