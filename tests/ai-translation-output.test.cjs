const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
function service(output){
 const file=path.resolve(__dirname,'../src/services/aiTranslation.js'),localRequire=createRequire(file),module={exports:{}};let calls=0;
 const imports={
  '../helpers/utils/logger':{info(){},warn(){},error(){}},
  '../ai/providers/openai.adapter':{completeChat:async()=>{calls++;if(output instanceof Error)throw output;return {rawText:typeof output==='string'?output:JSON.stringify(output),model:'unit-fixture',attempt:1};}},
 };
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{module,exports:module.exports,require:name=>name in imports?imports[name]:localRequire(name)});
 return {translate:module.exports.translateArticle,calls:()=>calls};
}
function valid(){return {status:'success',result:{en:{title:'English title',summary:'English summary',content:'<p>English body.</p>'},uz:{title:'Uzbek title',summary:'Uzbek summary',content:'<p>Uzbek body.</p>'}}};}
test('malformed JSON and schema violations cannot escape as successful translations',async()=>{
 for(const output of ['bad JSON',{status:'success',result:{en:{title:'Only title'}}}]){
  const result=await service(output).translate('Judul','<p>Isi.</p>','Ringkasan');assert.equal(result.status,'processing_failed');assert.equal(result.result.en.title,'');assert.equal(result.result.uz.content,'');
 }
});
test('a provider success with an empty title, body or required summary is a processing failure',async()=>{
 for(const locale of ['en','uz'])for(const field of ['title','content','summary']){
  const output=valid();output.result[locale][field]='  ';const result=await service(output).translate('Judul','<p>Isi.</p>','Ringkasan');
  assert.equal(result.status,'processing_failed',locale+' '+field);assert.equal(result.meta.error,'AI_TRANSLATION_NOT_SUCCESS');assert.equal(result.result.en.title,'');
 }
});
test('empty translated summaries remain valid only when the source has no summary',async()=>{
 const output=valid();output.result.en.summary='';output.result.uz.summary='';
 const result=await service(output).translate('Judul','<p>Isi.</p>','  ');assert.equal(result.status,'success');assert.equal(result.result.en.summary,'');
 const complete=await service(valid()).translate('Judul','<p>Isi.</p>','Ringkasan');assert.equal(complete.status,'success');assert.equal(complete.result.uz.summary,'Uzbek summary');
});
test('provider-declared failures preserve failure status without retaining unusable translation data',async()=>{
 for(const status of ['invalid_input','processing_failed']){
  const output=valid();output.status=status;const result=await service(output).translate('Judul','<p>Isi.</p>','Ringkasan');assert.equal(result.status,status);assert.equal(result.result.en.title,'');
 }
 const error=Object.assign(new Error('Local provider unavailable'),{code:'AI_PROVIDER_UNAVAILABLE'});const result=await service(error).translate('Judul','<p>Isi.</p>');assert.equal(result.status,'processing_failed');assert.equal(result.meta.error,'AI_PROVIDER_UNAVAILABLE');
});
test('empty source input is rejected before calling the provider',async()=>{
 const fixture=service(valid());assert.equal((await fixture.translate(' ','<p>Isi.</p>')).status,'invalid_input');assert.equal(fixture.calls(),0);
});
