const test=require('node:test'),assert=require('node:assert/strict');
const {editorialDatabaseUrl}=require('./editorial-local-config.cjs');
test('legacy fixtures accept only explicitly named local databases on the dedicated test port',()=>{
 const previous=process.env.EDITORIAL_TEST_DATABASE_URL;
 try{
  for(const name of ['egi_editorial_test','egi_editorial_test_1796455000000']){const value='postgres://fixture:fixture@127.0.0.1:55436/'+name;process.env.EDITORIAL_TEST_DATABASE_URL=value;assert.equal(editorialDatabaseUrl(),value);}
  for(const value of [undefined,'postgres://fixture:fixture@example.com:55436/egi_editorial_test','postgres://fixture:fixture@127.0.0.1:5432/egi_editorial_test','postgres://fixture:fixture@127.0.0.1:55436/main','postgres://fixture:fixture@127.0.0.1:55436/egi_editorial_test_suffix']){if(value===undefined)delete process.env.EDITORIAL_TEST_DATABASE_URL;else process.env.EDITORIAL_TEST_DATABASE_URL=value;assert.throws(()=>editorialDatabaseUrl());}
 }finally{if(previous===undefined)delete process.env.EDITORIAL_TEST_DATABASE_URL;else process.env.EDITORIAL_TEST_DATABASE_URL=previous;}
});
