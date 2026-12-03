const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
test('curation migration is additive, revision guard rejects stale writes and rollback preserves MAIN tables',async()=>{
 const db=new PGlite();
 try{
  await db.exec('CREATE TABLE users(id uuid PRIMARY KEY); CREATE TABLE media_publications(category_id uuid PRIMARY KEY);');
  await db.exec(fs.readFileSync(path.join(__dirname,'../src/migrations/042_cms_curation_drafts.sql'),'utf8'));
  await db.query('SELECT assert_curation_revision($1,$2)',['home',0]);
  await db.query("UPDATE cms_curation_drafts SET revision=revision+1,draft=$1 WHERE page_key='home'",[{hero:[],trending:[],featuredVideo:[],videos:[]}]);
  await assert.rejects(db.query('SELECT assert_curation_revision($1,$2)',['home',0]),error=>error.code==='40001');
  const media='2141b118-c246-4a49-9568-614123db3919';await db.query('INSERT INTO media_publications VALUES($1)',[media]);
  await db.query('SELECT assert_curation_revision($1,$2)',[media,0]);
  await db.query('DELETE FROM media_publications WHERE category_id=$1',[media]);
  assert.equal((await db.query('SELECT page_key FROM cms_curation_drafts')).rows.length,1,'deleted media draft cascades, home remains');
  await db.exec(fs.readFileSync(path.join(__dirname,'../src/migrations/042_cms_curation_drafts.rollback.sql'),'utf8'));
  assert.equal((await db.query("SELECT to_regclass('cms_curation_drafts') AS table_name")).rows[0].table_name,null);
  assert.equal((await db.query("SELECT to_regclass('media_publications') AS table_name")).rows[0].table_name,'media_publications');
 }finally{await db.close()}
});
