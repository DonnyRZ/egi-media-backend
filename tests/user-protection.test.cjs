const {test,before,beforeEach,after}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');const pg=new PGlite();
const logger=require('../src/helpers/utils/logger');logger.info=logger.error=logger.warn=()=>{};
const connection=require('../src/helpers/databases/postgresql/connection'),client={query:(sql,values)=>pg.query(sql,values),release(){}};
connection.getConnection=async()=>({...client,connect:async()=>client});
const DB=require('../src/helpers/databases/postgresql/db'),Domain=require('../src/modules/user/repositories/commands/domain'),Command=require('../src/modules/user/repositories/commands/command');
const {ForbiddenError,ConflictError,InternalServerError}=require('../src/helpers/errors');
const {encrypt}=require('../src/helpers/utils/crypto_helper'),hash=require('../src/helpers/utils/hash_helper');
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
 assert.equal((await command.hardDeleteUser(b,audit(b,'DELETE'))).err,null);
 const result=await command.hardDeleteUser(a,audit(a,'DELETE'));assert.ok(result.err instanceof ConflictError);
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
 assert.ok((await command.hardDeleteUser(a,audit(a,'DELETE'))).err instanceof ConflictError);
 assert.equal((await pg.query('SELECT id FROM audit_logs')).rows.length,0);
});
test('audit failures still roll back protected mutations and remain server errors',async()=>{
 await pg.exec("ALTER TABLE audit_logs ADD CONSTRAINT reject_delete CHECK(action<>'DELETE') NOT VALID");
 try{const result=await command.hardDeleteUser(b,audit(b,'DELETE'));assert.ok(result.err instanceof InternalServerError);assert.equal((await pg.query('SELECT deleted_at FROM users WHERE id=$1',[b])).rows[0].deleted_at,null);}finally{await pg.exec('ALTER TABLE audit_logs DROP CONSTRAINT reject_delete');}
});

test('superadmin updates email and password atomically without returning or auditing credentials',async()=>{
 const oldHash=await hash.generateHash('Previous!123'),newPassword='Changed!12345';
 await pg.query('UPDATE users SET email=$1,password_hash=$2 WHERE id=$3',[encrypt('before@example.test'),oldHash,author]);
 const result=await domain.updateUser({actor_id:a,id:author,email:'after@example.test',password:newPassword});assert.equal(result.err,null);
 const stored=(await pg.query('SELECT email,password_hash,role FROM users WHERE id=$1',[author])).rows[0];assert.equal(stored.email,encrypt('after@example.test'));assert.equal(await hash.compareHash(newPassword,stored.password_hash),true);assert.equal(await hash.compareHash('Previous!123',stored.password_hash),false);assert.equal(stored.role,'author');assert.equal(result.data.password_hash,undefined);
 const auditRow=(await pg.query('SELECT new_data FROM audit_logs WHERE record_id=$1',[author])).rows[0];assert.deepEqual(auditRow.new_data.updated_fields,['email','password']);assert.equal(JSON.stringify(auditRow).includes(newPassword),false);assert.equal(JSON.stringify(auditRow).includes(stored.password_hash),false);
});
test('leaving password omitted preserves the existing hash while an email duplicate changes nothing',async()=>{
 const original=await hash.generateHash('KeepThis!123');await pg.query('UPDATE users SET email=$1,password_hash=$2 WHERE id=$3',[encrypt('author@example.test'),original,author]);
 assert.equal((await domain.updateUser({actor_id:a,id:author,full_name:'New name'})).err,null);assert.equal((await pg.query('SELECT password_hash FROM users WHERE id=$1',[author])).rows[0].password_hash,original);
 await pg.query('UPDATE users SET email=$1 WHERE id=$2',[encrypt('occupied@example.test'),b]);const result=await domain.updateUser({actor_id:a,id:author,email:'occupied@example.test',password:'ShouldNotSave!123'});assert.ok(result.err instanceof ConflictError);const stored=(await pg.query('SELECT email,password_hash FROM users WHERE id=$1',[author])).rows[0];assert.equal(stored.email,encrypt('author@example.test'));assert.equal(stored.password_hash,original);
});
test('a writer cannot change credentials through a direct command even if an HTTP role check was bypassed or revoked',async()=>{
 const result=await domain.updateUser({actor_id:author,id:b,email:'forged@example.test',password:'Forbidden!123'});assert.ok(result.err instanceof ForbiddenError);const stored=(await pg.query('SELECT email,password_hash FROM users WHERE id=$1',[b])).rows[0];assert.equal(stored.email,null);assert.equal(stored.password_hash,null);assert.equal((await pg.query('SELECT id FROM audit_logs')).rows.length,0);
});
test('an audit failure rolls back email and password together',async()=>{
 const original=await hash.generateHash('Original!123');await pg.query('UPDATE users SET email=$1,password_hash=$2 WHERE id=$3',[encrypt('original@example.test'),original,author]);await pg.exec("ALTER TABLE audit_logs ADD CONSTRAINT reject_credential_audit CHECK(action<>'UPDATE') NOT VALID");
 try{assert.ok((await domain.updateUser({actor_id:a,id:author,email:'replacement@example.test',password:'Replacement!123'})).err);const stored=(await pg.query('SELECT email,password_hash FROM users WHERE id=$1',[author])).rows[0];assert.equal(stored.email,encrypt('original@example.test'));assert.equal(stored.password_hash,original);}finally{await pg.exec('ALTER TABLE audit_logs DROP CONSTRAINT reject_credential_audit')}
});
