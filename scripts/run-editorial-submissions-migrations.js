'use strict';
require('dotenv').config({quiet:true});
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Pool}=require('pg'),config=require('../src/config/global_config');
const expected=process.argv[2];
if(!expected)throw new Error('Pass the expected database name explicitly. Back up the database first.');
const pool=new Pool({connectionString:config.get('/postgresqlUrl')});
async function migrate(){
 const client=await pool.connect();
 try{
  if((await client.query('SELECT current_database() name')).rows[0].name!==expected)throw new Error('Database target mismatch');
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(hashtext('cms-editorial-submissions-migrations'))");
  await client.query('CREATE TABLE IF NOT EXISTS editorial_schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
  for(const version of ['045_editorial_submissions','046_editorial_delivery']){
   const sql=fs.readFileSync(path.join(__dirname,'../src/migrations',version+'.sql'),'utf8'),checksum=crypto.createHash('sha256').update(sql).digest('hex');
   const previous=(await client.query('SELECT checksum FROM editorial_schema_migrations WHERE version=$1',[version])).rows[0];
   if(previous){if(previous.checksum!==checksum)throw new Error('Applied migration checksum mismatch: '+version);continue;}
   await client.query(sql);
   await client.query('INSERT INTO editorial_schema_migrations(version,checksum) VALUES($1,$2)',[version,checksum]);
  }
  await client.query('COMMIT');console.log('Editorial submission migrations verified for '+expected);
 }catch(error){await client.query('ROLLBACK');throw error;}
 finally{client.release();}
}
migrate().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>pool.end());
