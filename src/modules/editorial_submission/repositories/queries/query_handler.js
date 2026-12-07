const Domain=require('./domain'),model=require('./query_model');
const {BadRequestError}=require('../../../../helpers/errors');
function validate(schema,input){const result=schema.validate(input,{abortEarly:false});if(result.error)throw new BadRequestError('Periksa jenis, status, dan parameter pengajuan.');return result.value;}
module.exports=class Handler {
 constructor(db){this.domain=new Domain(db);}
 list(params){return this.domain.list(validate(model.list,params));}
 detail(params){const resource=validate(model.resource,params);return this.domain.detail(resource.kind,resource.id);}
 latest(page,actor){return this.domain.latest(page,actor);}
};
