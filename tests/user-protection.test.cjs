const {test,before,beforeEach,after}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');const pg=new PGlite();
const logger=require('../src/helpers/utils/logger');logger.info=logger.error=logger.warn=()=>{};
const connection=require('../src/helpers/databases/postgresql/connection'),client={query:(sql,values)=>pg.query(sql,values),release(){}};
connection.getConnection=async()=>({...client,connect:async()=>client});
const DB=require('../src/helpers/databases/postgresql/db'),Domain=require('../src/modules/user/repositories/commands/domain'),Command=require('../src/modules/user/repositories/commands/command');
const {ForbiddenError,ConflictError,InternalServerError}=require('../src/helpers/errors');
const db=new DB('in-memory-user-protection'),domain=new Domain(db),command=new Command(db),a=randomUUID(),b=randomUUID(),author=randomUUID();
const audit=(target,action)=>({user_id:a,table_name:'users',record_id:target,resource_type:'User',action});
before(async()=>pg.exec(`CREATE TABLE users(id uuid PRIMARY KEY,email text,password_hash text,full_name text,role text,login_provider text,email_verified_at timestamptz,last_login_at timestamptz,created_at timestamptz,updated_at timestamptz,deleted_at timestamptz);
 CREATE TABLE audit_logs(id uuid PRIMARY KEY,user_id uuid REFERENCES users(id),table_name text,resource_type text,record_id uuid,action text,old_data json,new_data json,ip_address text,user_agent text,article_title text,created_at timestamptz);`));
beforeEach(async()=>{await pg.exec('TRUNCATE TABLE audit_logs,users');for(const [id,name,role]of [[a,'Admin A','superadmin'],[b,'Admin B','superadmin'],[author,'Author','author']])await pg.query('INSERT INTO users(id,full_name,role) VALUES($1,$2,$3)',[id,name,role]);});
after(()=>pg.close());
test('current account cannot delete itself or change its role, but can save its name',async()=>{
 assert.ok((await domain.deleteUser({id:a,actor_id:a})).err instanceof ForbiddenError);
 assert.ok((await domain.updateUser({id:a,actor_id:a,role:'author'})).err instanceof ForbiddenError);
 const edited=await domain.updateUser({id:a,actor_id:a,full_name:'Admin renamed',role:'superadmin'});assert.equal(edited.err,null);assert.equal(edited.data.full_name,'Admin renamed');
 assert.equal((await pg.query('SELECT action FROM audit_logs')).rows.length,1);
});
test('a delete transaction refuses to remove the last remaining active superadmin',async()=>{
 assert.equal((await command.softDeleteUser(b,audit(b,'DELETE'))).err,null);
 const result=await command.softDeleteUser(a,audit(a,'DELETE'));assert.ok(result.err instanceof ConflictError);
 assert.equal((await pg.query("SELECT id FROM users WHERE role='superadmin' AND deleted_at IS NULL")).rows.length,1);
 assert.equal((await pg.query('SELECT id FROM audit_logs')).rows.length,1);
});
test('role demotion protects the last superadmin while permitting an ordinary account update',async()=>{
 assert.equal((await command.updateUser({id:b,role:'author'},audit(b,'UPDATE'))).err,null);
 assert.ok((await command.updateUser({id:a,role:'member'},audit(a,'UPDATE'))).err instanceof ConflictError);
 assert.equal((await command.updateUser({id:author,full_name:'Author renamed'},audit(author,'UPDATE'))).err,null);
 assert.equal((await pg.query('SELECT role FROM users WHERE id=$1',[a])).rows[0].role,'superadmin');
});
test('soft-deleted admins do not satisfy the remaining-superadmin guard',async()=>{
 await pg.query('UPDATE users SET deleted_at=now() WHERE id=$1',[b]);
 assert.ok((await command.softDeleteUser(a,audit(a,'DELETE'))).err instanceof ConflictError);
 assert.equal((await pg.query('SELECT id FROM audit_logs')).rows.length,0);
});
test('audit failures still roll back protected mutations and remain server errors',async()=>{
 await pg.exec("ALTER TABLE audit_logs ADD CONSTRAINT reject_delete CHECK(action<>'DELETE') NOT VALID");
 try{const result=await command.softDeleteUser(b,audit(b,'DELETE'));assert.ok(result.err instanceof InternalServerError);assert.equal((await pg.query('SELECT deleted_at FROM users WHERE id=$1',[b])).rows[0].deleted_at,null);}finally{await pg.exec('ALTER TABLE audit_logs DROP CONSTRAINT reject_delete');}
});
