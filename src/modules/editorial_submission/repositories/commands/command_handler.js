const Domain=require('./domain'),model=require('./command_model');
const resource=require('../queries/query_model').resource;
const {BadRequestError}=require('../../../../helpers/errors');
function validate(schema,input){const result=schema.validate(input,{abortEarly:false});if(result.error)throw new BadRequestError('Periksa data pengajuan, versi, tindakan, dan catatan.');return result.value;}
module.exports=class Handler {
 constructor(db){this.domain=new Domain(db);}
 submit(page,body,actor){const payload=validate(model.submission(page),body);return this.domain.submit(page,{...payload,media_version:payload.media_version??null},actor);}
 decide(params,body,actor){const target=validate(resource,params),payload=validate(model.decision,body);if(target.kind==='curation'&&payload.expected_version!==1)throw new BadRequestError('Versi pengajuan kurasi tidak valid.');return this.domain.decide(target.kind,target.id,payload,actor);}
};
