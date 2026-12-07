const {test,before,beforeEach,after}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite'),pg=new PGlite();
const logger=require('../src/helpers/utils/logger');logger.info=logger.error=logger.warn=()=>{};
const connection=require('../src/helpers/databases/postgresql/connection'),client={query:(sql,values)=>pg.query(sql,values),release(){}};
connection.getConnection=async()=>({...client,connect:async()=>client});
const DB=require('../src/helpers/databases/postgresql/db'),Domain=require('../src/modules/user/repositories/commands/domain');
const {encrypt}=require('../src/helpers/utils/crypto_helper');const domain=new Domain(new DB('hard-delete-test')),admin=randomUUID(),writer=randomUUID(),article=randomUUID();
const migration=name=>fs.readFileSync(path.join(__dirname,'../src/migrations',name),'utf8');
before(async()=>{await pg.exec(`CREATE TABLE users(id uuid PRIMARY KEY,email text UNIQUE,password_hash text,full_name text,role text,login_provider text,email_verified_at timestamptz,last_login_at timestamptz,created_at timestamptz,updated_at timestamptz,deleted_at timestamptz);
 CREATE TABLE audit_logs(id uuid PRIMARY KEY,user_id uuid REFERENCES users(id),table_name text,resource_type text,record_id uuid,action text,old_data json,new_data json,ip_address text,user_agent text,article_title text,created_at timestamptz);
 CREATE TABLE articles(id uuid PRIMARY KEY,author_id uuid REFERENCES users(id),title text);
 CREATE TABLE columns(id uuid PRIMARY KEY,author_id uuid NOT NULL REFERENCES users(id),title text);
 CREATE TABLE user_profiles(user_id uuid PRIMARY KEY REFERENCES users(id));
 CREATE TABLE notifications(id uuid PRIMARY KEY,user_id uuid REFERENCES users(id));
 CREATE TABLE password_reset_tokens(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id));
 `);await pg.exec(migration('047_user_hard_delete.sql'));});
beforeEach(async()=>{await pg.exec('TRUNCATE audit_logs,articles,columns,user_profiles,notifications,password_reset_tokens,users');await pg.query("INSERT INTO users(id,email,full_name,role) VALUES($1,$2,'Admin','superadmin'),($3,$4,'Writer','author')",[admin,encrypt('admin@example.test'),writer,encrypt('writer@example.test')]);});
after(()=>pg.close());
const create=()=>domain.addAuthor({actor_id:admin,email:'writer@example.test',password:'Replacement!123',full_name:'Replacement',role:'author'});
test('permanent deletion removes the account and private data, preserving content and audit history',async()=>{
 await pg.query('INSERT INTO articles VALUES($1,$2,$3)',[article,writer,'Retained article']);await pg.query('INSERT INTO columns VALUES($1,$2,$3)',[randomUUID(),writer,'Retained column']);await pg.query('INSERT INTO user_profiles VALUES($1)',[writer]);await pg.query('INSERT INTO notifications VALUES($1,$2)',[randomUUID(),writer]);await pg.query('INSERT INTO password_reset_tokens VALUES($1,$2)',[randomUUID(),writer]);
 await pg.query("INSERT INTO audit_logs(id,user_id,action) VALUES($1,$2,'UPDATE')",[randomUUID(),writer]);
 assert.equal((await domain.deleteUser({actor_id:admin,id:writer})).err,null);
 assert.equal((await pg.query('SELECT id FROM users WHERE id=$1',[writer])).rowCount,0);
 for(const table of ['user_profiles','notifications','password_reset_tokens'])assert.equal((await pg.query('SELECT * FROM '+table)).rowCount,0);
 for(const table of ['articles','columns'])assert.equal((await pg.query('SELECT author_id FROM '+table)).rows[0].author_id,null);
 assert.equal((await pg.query("SELECT user_id FROM audit_logs WHERE action='UPDATE'")).rows[0].user_id,null);
 const replacement=await create();assert.equal(replacement.err,null);assert.notEqual(replacement.data.id,writer);assert.equal((await pg.query('SELECT author_id FROM articles')).rows[0].author_id,null);
});
test('reusing an old soft-deleted email purges that identity within the create transaction',async()=>{
 await pg.query('UPDATE users SET deleted_at=now() WHERE id=$1',[writer]);await pg.query('INSERT INTO articles VALUES($1,$2,$3)',[article,writer,'Old account article']);
 const result=await create();assert.equal(result.err,null);assert.notEqual(result.data.id,writer);assert.equal((await pg.query('SELECT id FROM users WHERE id=$1',[writer])).rowCount,0);
 assert.equal((await pg.query("SELECT new_data->>'permanent' permanent FROM audit_logs WHERE action='DELETE'")).rows[0].permanent,'true');
 assert.equal((await pg.query('SELECT author_id FROM articles')).rows[0].author_id,null);
});
test('audit failure rolls back account deletion, cascades and detached content together',async()=>{
 await pg.query('INSERT INTO articles VALUES($1,$2,$3)',[article,writer,'Retained']);await pg.query('INSERT INTO user_profiles VALUES($1)',[writer]);
 await pg.exec("ALTER TABLE audit_logs ADD CONSTRAINT reject_delete CHECK(action<>'DELETE') NOT VALID");
 try{assert.ok((await domain.deleteUser({actor_id:admin,id:writer})).err);assert.equal((await pg.query('SELECT author_id FROM articles')).rows[0].author_id,writer);assert.equal((await pg.query('SELECT * FROM user_profiles')).rowCount,1);assert.equal((await pg.query('SELECT id FROM users WHERE id=$1',[writer])).rowCount,1);}finally{await pg.exec('ALTER TABLE audit_logs DROP CONSTRAINT reject_delete');}
});
test('active duplicate email cannot be reused and its account is never deleted',async()=>{
 assert.ok((await create()).err);assert.equal((await pg.query('SELECT id FROM users WHERE id=$1',[writer])).rowCount,1);assert.equal((await pg.query('SELECT id FROM audit_logs')).rowCount,0);
});
test('failed creation restores a reclaimed soft-deleted account and all its associations',async()=>{
 await pg.query('UPDATE users SET deleted_at=now() WHERE id=$1',[writer]);await pg.query('INSERT INTO articles VALUES($1,$2,$3)',[article,writer,'Historical article']);
 await pg.exec("ALTER TABLE audit_logs ADD CONSTRAINT reject_create CHECK(action<>'CREATE') NOT VALID");
 try{assert.ok((await create()).err);assert.equal((await pg.query('SELECT author_id FROM articles')).rows[0].author_id,writer);assert.equal((await pg.query('SELECT id FROM users WHERE id=$1',[writer])).rowCount,1);assert.equal((await pg.query('SELECT id FROM audit_logs')).rowCount,0);}finally{await pg.exec('ALTER TABLE audit_logs DROP CONSTRAINT reject_create');}
});
