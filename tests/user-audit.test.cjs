const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const logger=require('../src/helpers/utils/logger');logger.info=logger.error=logger.warn=()=>{};
const pg=new PGlite();
const connection=require('../src/helpers/databases/postgresql/connection');
const client={query:(sql,values)=>pg.query(sql,values),release:()=>{}};
connection.getConnection=async()=>({...client,connect:async()=>client});
const DB=require('../src/helpers/databases/postgresql/db');
const Domain=require('../src/modules/user/repositories/commands/domain');
const Command=require('../src/modules/user/repositories/commands/command');
const {insertAuditLog}=require('../src/helpers/utils/audit_log');
const domain=new Domain(new DB('in-memory-user-audit'));
const actor=randomUUID(),password='LocalAuditRegression!Aa9';
let id;
const payload=suffix=>({actor_id:actor,email:'qa-'+suffix+'@example.test',password,full_name:'Audit '+suffix,role:'author',ip_address:'127.0.0.1, 10.0.0.1',user_agent:'Local user audit test'});
before(async()=>{
 await pg.exec(`CREATE TABLE users(id uuid PRIMARY KEY,email text,password_hash text,full_name text,role text,
  login_provider text,email_verified_at timestamptz,last_login_at timestamptz,created_at timestamptz,updated_at timestamptz,deleted_at timestamptz);
  CREATE TABLE audit_logs(id uuid PRIMARY KEY,user_id uuid REFERENCES users(id),table_name text,resource_type text,record_id uuid,
   action text,old_data json,new_data json,ip_address text,user_agent text,article_title text,created_at timestamptz);
 `);
 await pg.query("INSERT INTO users(id,full_name,role) VALUES($1,'Audit actor','superadmin')",[actor]);
});
after(()=>pg.close());
test('user create/edit/delete atomically record actual actor and safe before/after snapshots',async()=>{
 const created=await domain.addAuthor(payload('created'));assert.equal(created.err,null);id=created.data.id;
 assert.equal((await domain.updateUser({id,actor_id:actor,full_name:'Audit renamed',role:'superadmin'})).err,null);
 assert.equal((await domain.deleteUser({id,actor_id:actor})).err,null);
 const rows=(await pg.query('SELECT user_id,table_name,resource_type,action,old_data,new_data,ip_address FROM audit_logs WHERE record_id=$1 ORDER BY created_at',[id])).rows;
 assert.deepEqual(rows.map(row=>row.action),['CREATE','UPDATE','DELETE']);
 for(const row of rows){assert.equal(row.user_id,actor);assert.equal(row.table_name,'users');assert.equal(row.resource_type,'User');assert.equal(JSON.stringify(row).includes(password),false);assert.equal(/password_hash|access_token|refresh_token/i.test(JSON.stringify(row)),false);}
 assert.equal(rows[0].ip_address,'127.0.0.1');assert.equal(rows[1].old_data.full_name,'Audit created');assert.equal(rows[1].old_data.role,'author');assert.equal(rows[1].new_data.full_name,'Audit renamed');assert.equal(rows[1].new_data.role,'superadmin');assert.equal(rows[2].old_data.full_name,'Audit renamed');assert.equal(rows[2].new_data.deleted,true);
});
test('audit insert failure rolls back user creation instead of leaving an unaudited account',async()=>{
 await pg.exec("ALTER TABLE audit_logs ADD CONSTRAINT reject_create CHECK(action<>'CREATE') NOT VALID");
 try{assert.ok((await domain.addAuthor(payload('rollback-create'))).err);assert.equal((await pg.query('SELECT id FROM users WHERE full_name=$1',['Audit rollback-create'])).rows.length,0);}finally{await pg.exec('ALTER TABLE audit_logs DROP CONSTRAINT reject_create');}
});
test('audit failure rolls back both a role update and a permanent deletion',async()=>{
 const created=await domain.addAuthor(payload('rollback-change'));assert.equal(created.err,null);const target=created.data.id;
 for(const [action,mutate]of [
  ['UPDATE',()=>domain.updateUser({id:target,actor_id:actor,full_name:'Must roll back',role:'superadmin'})],
  ['DELETE',()=>domain.deleteUser({id:target,actor_id:actor})],
 ]){
  await pg.exec(`ALTER TABLE audit_logs ADD CONSTRAINT reject_change CHECK(action<>'${action}') NOT VALID`);
  try{assert.ok((await mutate()).err);const row=(await pg.query('SELECT full_name,role,deleted_at FROM users WHERE id=$1',[target])).rows[0];assert.equal(row.full_name,'Audit rollback-change');assert.equal(row.role,'author');assert.equal(row.deleted_at,null);}finally{await pg.exec('ALTER TABLE audit_logs DROP CONSTRAINT reject_change');}
 }
});
test('a vanished target cannot create a phantom update audit',async()=>{
 const missing=randomUUID(),command=new Command(new DB('in-memory-user-audit'));
 const result=await command.updateUser({id:missing,full_name:'Missing'}, {user_id:actor,table_name:'users',record_id:missing,action:'UPDATE'});
 assert.ok(result.err);assert.equal((await pg.query('SELECT id FROM audit_logs WHERE record_id=$1',[missing])).rows.length,0);
});
test('standalone audit inserts retain their existing builder contract',async()=>{
 const result=await insertAuditLog(new DB('in-memory-user-audit'),{user_id:actor,table_name:'articles',record_id:randomUUID(),action:'UPDATE',new_data:{title:'Standalone record'},ip_address:'127.0.0.1, 10.1.1.1'});
 assert.equal(result.err,null);const row=(await pg.query('SELECT article_title,resource_type,ip_address FROM audit_logs WHERE id=$1',[result.data.id])).rows[0];assert.equal(row.article_title,'Standalone record');assert.equal(row.resource_type,'Article');assert.equal(row.ip_address,'127.0.0.1');
});
