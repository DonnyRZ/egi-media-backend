const Domain=require('./domain'),model=require('./query_model');
const {BadRequestError}=require('../../../../helpers/errors');
class Handler {
  constructor(db){this.domain=new Domain(db);}
  read(page){return this.domain.read(page);}
  published(page,params){
    const {value,error}=model.validate(params);
    if(error)throw new BadRequestError(error.message);
    return this.domain.published(page,value.lang);
  }
}
module.exports=Handler;
