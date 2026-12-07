const test=require('node:test'),assert=require('node:assert/strict');
const Curation=require('../src/modules/editorial_submission/repositories/commands/curation_domain');
const {canPublishVersion}=require('../src/helpers/utils/editorial-write');
const author={actor_id:'a',actor_role:'author'};
test('approved authors still cannot publish, while both lead roles can',()=>{
 for(const role of ['author','member','visitor'])assert.equal(canPublishVersion(role,{status:'approved',editorial_version:2,approved_version:2}),false);
 for(const role of ['superadmin','editor_in_chief'])assert.equal(canPublishVersion(role),true);
});
test('retrying a curation submission returns its original receipt without revalidating or writing',async()=>{
 const domain=new Curation({}),payload={media_version:null,base_revision:3,slots:{hero:['article']},note:'Original',client_request_id:'client'},request={...payload,page_key:'home',base_media_version:null,base_published_revision:3,id:'request',status:'pending',draft_revision:4};
 domain.query.byClient=async()=>request;domain.curation.validate=()=>{throw Error('Retry must not validate changed live state');};
 assert.deepEqual(await domain.submit('home',payload,author),{id:'request',status:'pending',draft_revision:4});
 await assert.rejects(domain.submit('home',{...payload,note:'Different'},author),/sudah digunakan/);
 await assert.rejects(domain.submit('home',{...payload,slots:{hero:['other']}},author),/sudah digunakan/);
});
test('a writer cannot invoke a review decision and resolved requests reject another decision',async()=>{
 const domain=new Curation({});await assert.rejects(domain.decide('request',{action:'publish'},author),/khusus/);
 domain.query.byId=async()=>({status:'published'});
 await assert.rejects(domain.decide('request',{action:'publish'},{actor_role:'superadmin'}),/ditindaklanjuti/);
});
