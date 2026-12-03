const Domain=require('./domain');
const {model}=require('./command_model');
const {BadRequestError}=require('../../../../helpers/errors');
class Handler {
  constructor(db){this.domain=new Domain(db);}
  payload(page,body){
    const {value,error}=model(page).validate(body);
    if(error)throw new BadRequestError(error.message);
    return value;
  }
  save(page,body,user,publish){return this.domain.save(page,this.payload(page,body),user,publish);}
  preview(page,body){return this.domain.preview(page,this.payload(page,body));}
}
module.exports=Handler;
