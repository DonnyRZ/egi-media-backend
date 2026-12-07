const Domain=require('./domain');
const AuthorDomain=require('./author_domain');
const {model}=require('./command_model');
const {BadRequestError}=require('../../../../helpers/errors');
class Handler {
  constructor(db){this.domain=new Domain(db);this.author=new AuthorDomain(db);}
  payload(page,body){
    const {value,error}=model(page).validate(body);
    if(error)throw new BadRequestError(error.message);
    return value;
  }
  save(page,body,user,publish,actor){const payload=this.payload(page,body);return actor?.actor_role==='author'&&!publish?this.author.save(page,payload,actor):this.domain.save(page,payload,user,publish);}
  preview(page,body){return this.domain.preview(page,this.payload(page,body));}
}
module.exports=Handler;
