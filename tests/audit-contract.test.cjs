const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');const {PGlite}=require('@electric-sql/pglite');
const {redactAuditData}=require('../src/helpers/utils/audit_data');const {buildAuditLogQuery}=require('../src/helpers/utils/audit_log');
const Domain=require('../src/modules/audit_log/repositories/queries/domain');const model=require('../src/modules/audit_log/repositories/queries/query_model');
const pg=new PGlite(),domain=new Domain({executeQuery:(sql,values)=>pg.query(sql,values)}),actor=randomUUID(),legacy=randomUUID(),modern=randomUUID(),unlabeled=randomUUID();
const secret='private-audit-fixture-credential';
const privateData=()=>({title:'Visible title',password_hash:secret,nested:{refreshToken:secret},items:[{API_KEY:secret,note:'Safe note'}],serialized:JSON.stringify({credentials:secret}),at:new Date('2026-01-02T03:04:05Z')});
before(async()=>{
 await pg.exec(`CREATE TABLE users(id uuid,full_name text,role text);
  CREATE TABLE audit_logs(id uuid,user_id uuid,table_name text,resource_type text,record_id uuid,action text,old_data json,new_data json,ip_address text,user_agent text,article_title text,created_at timestamptz);`);
 await pg.query("INSERT INTO users VALUES($1,'Audit actor','superadmin')",[actor]);
 for(const [id,action,resource]of [[legacy,'PUBLISH','Kurasi'],[modern,'PUBLISHED','Kurasi'],[unlabeled,'PUBLISH',null]])await pg.query(`INSERT INTO audit_logs(id,user_id,table_name,resource_type,record_id,action,old_data,new_data,created_at) VALUES($1,$2,'cms_curation_drafts',$3,$4,$5,$6::json,$7::json,now())`,[id,actor,resource,randomUUID(),action,JSON.stringify(JSON.stringify(privateData())),JSON.stringify(privateData())]);
});
after(()=>pg.close());
test('credential redaction preserves ordinary fields, dates, nested arrays and legacy JSON strings without mutating input',()=>{
 const source=privateData(),result=redactAuditData(source);assert.equal(JSON.stringify(result).includes(secret),false);assert.equal(result.title,'Visible title');assert.equal(result.items[0].note,'Safe note');assert.equal(result.at.toISOString(),'2026-01-02T03:04:05.000Z');assert.equal(source.password_hash,secret);assert.equal(source.nested.refreshToken,secret);
 const legacyValue=redactAuditData(JSON.stringify(source));assert.equal(typeof legacyValue,'string');assert.equal(legacyValue.includes(secret),false);assert.equal(JSON.parse(legacyValue).title,'Visible title');assert.equal(redactAuditData('not JSON {'), 'not JSON {');assert.equal(redactAuditData(null),null);
});
test('shared audit statements remove credentials before persistence while retaining publication timestamps',()=>{
 const statement=buildAuditLogQuery({user_id:actor,table_name:'articles',action:'UPDATE',old_data:privateData(),new_data:privateData()});assert.equal(statement.values[5].includes(secret),false);assert.equal(statement.values[6].includes(secret),false);assert.equal(JSON.parse(statement.values[5]).at,'2026-01-02T03:04:05.000Z');
});
test('Published/Kurasi filtering includes legacy and current rows, missing labels and consistent counts before pagination',async()=>{
 assert.equal(model.listAuditLogsParamType.validate({resource_type:'Kurasi',action:'PUBLISHED'}).error,undefined);
 const result=await domain.listAuditLogs({page:1,limit:2,resource_type:'Kurasi',action:'PUBLISHED'});assert.equal(result.err,null);assert.equal(result.data.length,2);assert.equal(result.meta.total,3);assert.equal(result.meta.total_pages,2);
 const second=await domain.listAuditLogs({page:2,limit:2,resource_type:'Kurasi',action:'PUBLISHED'});assert.equal(second.data.length,1);assert.equal(new Set([...result.data,...second.data].map(row=>row.id)).size,3);
 assert.equal((await domain.listAuditLogs({page:1,limit:10,resource_type:'User',action:'PUBLISHED'})).data.length,0);
});
test('list and detail sanitize legacy records read directly from storage without changing stored history',async()=>{
 const listed=await domain.listAuditLogs({page:1,limit:10});assert.equal(JSON.stringify(listed.data).includes(secret),false);
 const detail=await domain.getAuditLog({id:legacy});assert.equal(detail.err,null);assert.equal(JSON.stringify(detail.data).includes(secret),false);assert.equal(JSON.parse(detail.data.old_data).title,'Visible title');
 assert.ok(JSON.stringify((await pg.query('SELECT old_data,new_data FROM audit_logs WHERE id=$1',[legacy])).rows[0]).includes(secret),'Read-time redaction does not rewrite historical storage');
});
