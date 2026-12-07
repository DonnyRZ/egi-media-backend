const Command=require('./author_command');
const Reader=require('../queries/domain');
const Validator=require('./domain');
const {BadRequestError}=require('../../../../helpers/errors');
class AuthorDomain {
 constructor(db){this.command=new Command(db);this.reader=new Reader(db);this.validator=new Validator(db);}
 async save(page,payload,actor){
  if(payload.base_revision===undefined)throw new BadRequestError('Muat ulang kurasi untuk mendapatkan versi susunan situs terbaru.');
  await this.validator.validate(page,payload);
  await this.command.save(page,payload,actor);
  return this.reader.read(page,actor);
 }
}
module.exports=AuthorDomain;
