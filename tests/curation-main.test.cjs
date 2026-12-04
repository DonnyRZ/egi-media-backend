const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),{Pool}=require('pg');
const connection=process.env.CMS_CURATION_TEST_DATABASE_URL,base=process.env.CMS_CURATION_TEST_API_URL;
const target=connection&&new URL(connection);
const expectedApi=target?.pathname==='/cms_main_correction'?'http://127.0.0.1:5105':
  /^\/cms_all_main_\d{8}$/.test(target?.pathname||'')?'http://127.0.0.1:5106':null;
assert.ok(target&&['postgres:','postgresql:'].includes(target.protocol)&&target.hostname==='127.0.0.1'&&target.port==='55442'&&expectedApi,'Isolated MAIN clone required');
assert.equal(base,expectedApi,'Matching local test API required');
const token=process.env.CMS_CURATION_TEST_TOKEN,author=process.env.CMS_CURATION_TEST_AUTHOR_TOKEN;
assert.ok(token&&author,'Explicit local test credentials required');
const pool=new Pool({connectionString:connection});
const ids={media:randomUUID(),articles:Array.from({length:7},randomUUID),videos:Array.from({length:3},randomUUID)};
let user,initialHome,started,profile,homeDocument;
async function request(path,method='GET',body,auth=token){
 const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {status:response.status,body:await response.json()};
}
const cms=()=>'/api/v1/cms/curation/'+ids.media;
const payload=(revision=0)=>({revision,media_version:profile.version,slots:{lead:[ids.articles[3]],supporting:[ids.articles[2],ids.articles[1]],viral:[ids.articles[0]],videos:ids.videos.slice(0,2)}});
before(async()=>{
 started=new Date();user=JSON.parse(Buffer.from(token.split('.')[1],'base64url')).id;
 initialHome=(await pool.query('SELECT page_key,category_id,revision,draft,base_media_version,published,updated_by,published_at,updated_at FROM cms_curation_drafts WHERE page_key=$1',['home'])).rows[0];
 await pool.query('INSERT INTO categories(id,name,slug) VALUES($1,$2,$3)',[ids.media,'MAIN curation test',ids.media]);
 await pool.query("UPDATE media_publications SET is_enabled=true WHERE category_id=$1",[ids.media]);
 for(let i=0;i<ids.articles.length;i++)await pool.query(`INSERT INTO articles(id,author_id,category_id,title,slug,content,status,translation_status,published_at)
  VALUES($1,$2,$3,$4,$5,'<p>Temporary MAIN curation test</p>',$6,$7,now()+($8::int*interval '1 hour'))`,
 [ids.articles[i],user,ids.media,'Temporary curation story '+i,ids.articles[i],i===4?'draft':'published',i===5?'none':'ready',i===6?24:-i-1]);
 for(let i=0;i<3;i++)await pool.query(`INSERT INTO youtube_videos(id,author_id,category_id,title,url,is_active,status,format,created_at)
  VALUES($1,$2,$3,'Temporary curation video','https://youtu.be/dQw4w9WgXcQ',true,'published',$4,now())`,[ids.videos[i],user,ids.media,i===2?'short':'horizontal']);
 profile=(await request('/api/v1/cms/media/'+ids.media)).body.data;
 homeDocument=(await request('/api/v1/cms/curation/home')).body.data;
});
after(async()=>{
 try{
  await pool.query('DELETE FROM cms_curation_drafts WHERE page_key=$1',[ids.media]);
  await pool.query('DELETE FROM cms_curation_drafts WHERE page_key=$1',['home']);
  if(initialHome)await pool.query(`INSERT INTO cms_curation_drafts(page_key,category_id,revision,draft,base_media_version,published,updated_by,published_at,updated_at)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,Object.values(initialHome));
  await pool.query("DELETE FROM audit_logs WHERE table_name='cms_curation_drafts' AND created_at>=$1 AND (record_id=$2 OR record_id IS NULL)",[started,ids.media]);
  await pool.query('DELETE FROM youtube_videos WHERE id=ANY($1::uuid[])',[ids.videos]);
  await pool.query('DELETE FROM articles WHERE id=ANY($1::uuid[])',[ids.articles]);
  await pool.query('DELETE FROM categories WHERE id=$1',[ids.media]);
 }finally{await pool.end()}
});
test('MAIN curation authorization, draft isolation, native media publishing and conflicts',async()=>{
 assert.equal((await request(cms(),'GET',undefined,null)).status,401);
 assert.equal((await request(cms(),'PUT',payload(),author)).status,403);
 const original=(await request('/api/v1/media/'+ids.media+'/landing')).body.data;
 const saved=await request(cms(),'PUT',payload());assert.equal(saved.status,200,JSON.stringify(saved.body));assert.equal(saved.body.data.revision,1);
 assert.equal((await request('/api/v1/curation/'+ids.media,'GET',undefined,null)).body.data.slots,null);
 assert.equal((await request('/api/v1/media/'+ids.media+'/landing')).body.data.lead.id,original.lead.id);
 const preview=await request(cms()+'/preview','POST',payload(1));assert.equal(preview.status,200,JSON.stringify(preview.body));
 assert.equal(preview.body.data.media.lead.id,ids.articles[3]);assert.deepEqual(preview.body.data.media.supporting.map(article=>article.id),ids.articles.slice(1,3).reverse());
 assert.equal((await request(cms(),'PUT',payload())).status,409,'stale revision rejected');
 for(const invalid of [ids.articles[4],ids.articles[5],ids.articles[6]]){const value=payload(1);value.slots.lead=[invalid];assert.equal((await request(cms(),'PUT',value)).status,400);}
 const duplicate=payload(1);duplicate.slots.supporting[0]=duplicate.slots.lead[0];assert.equal((await request(cms(),'PUT',duplicate)).status,400);
 const vertical=payload(1);vertical.slots.videos=[ids.videos[2]];assert.equal((await request(cms(),'PUT',vertical)).status,400);
 const layout=payload(1);layout.slots.newSection=[];assert.equal((await request(cms(),'PUT',layout)).status,400,'layout cannot be authored');
 const published=await request(cms()+'/publish','POST',payload(1));assert.equal(published.status,200,JSON.stringify(published.body));assert.equal(published.body.data.revision,2);
 const actual=(await request('/api/v1/media/'+ids.media+'/landing')).body.data;
 assert.equal(actual.lead.id,ids.articles[3]);assert.deepEqual(actual.supporting.map(article=>article.id),[ids.articles[2],ids.articles[1]]);
 assert.equal(actual.viral[0].id,ids.articles[0]);assert.deepEqual((await request('/api/v1/curation/'+ids.media,'GET',undefined,null)).body.data.slots.videos,ids.videos.slice(0,2));
 assert.equal((await request('/api/v1/cms/curation/home')).body.data.revision,homeDocument.revision,'other page unchanged');
 assert.equal((await pool.query("SELECT count(*)::int AS count FROM audit_logs WHERE table_name='cms_curation_drafts' AND record_id=$1",[ids.media])).rows[0].count,2);
 const history=(await pool.query("SELECT id,user_id,action,resource_type,old_data,new_data FROM audit_logs WHERE table_name='cms_curation_drafts' AND record_id=$1 ORDER BY created_at,id",[ids.media])).rows;
 assert.deepEqual(history.map(log=>log.action),['UPDATE','PUBLISHED']);
 for(const log of history){assert.equal(log.user_id,user);assert.equal(log.resource_type,'Kurasi');assert.equal(log.new_data.page,ids.media);assert.deepEqual(log.new_data.slots,payload(1).slots);}
 assert.equal(history[0].old_data.revision,0);assert.equal(history[1].old_data.revision,1);assert.deepEqual(history[1].old_data.draft,payload(1).slots);
 const auditDetail=await request('/api/v1/audit-logs/'+history[1].id);assert.equal(auditDetail.status,200);assert.equal(auditDetail.body.data.action,'PUBLISHED');assert.deepEqual(auditDetail.body.data.new_data.slots,payload(1).slots);
 const auditFilter=await request('/api/v1/audit-logs?resource_type=Kurasi&action=PUBLISHED&limit=100');assert.equal(auditFilter.status,200);assert.ok(auditFilter.body.data.some(log=>log.id===history[1].id));
 profile=(await request('/api/v1/cms/media/'+ids.media)).body.data;
 const race=await Promise.all([request(cms(),'PUT',payload(2)),request(cms(),'PUT',payload(2))]);assert.deepEqual(race.map(result=>result.status).sort(),[200,409]);
 const modified={version:profile.version,display_name:profile.display_name,logo_url:profile.logo_url,accent_color:profile.accent_color,network_order:profile.network_order,is_enabled:true,
  module_topic_ids:profile.module_topic_ids,topic_leads:profile.topic_leads,topics:profile.topics.map(({id,navigation_order,navigation_active})=>({id,navigation_order,navigation_active})),
  lead_id:ids.articles[3],supporting_ids:[ids.articles[2],ids.articles[1]],viral_ids:[ids.articles[0]]};
 assert.equal((await request('/api/v1/cms/media/'+ids.media,'PUT',modified)).status,200);
 assert.equal((await request(cms()+'/publish','POST',payload(3))).status,409,'existing MAIN media version guard preserved');
});
test('homepage video/article selections publish independently and public reads omit ineligible content',async()=>{
 const home={revision:homeDocument.revision,media_version:null,slots:{hero:[ids.articles[1]],trending:[ids.articles[2]],featuredVideo:[ids.videos[0]],videos:[ids.videos[1]]}};
 const before=(await request('/api/v1/curation/home','GET',undefined,null)).body.data;
 assert.equal((await request('/api/v1/cms/curation/home','PUT',home)).status,200);
 assert.deepEqual((await request('/api/v1/curation/home','GET',undefined,null)).body.data,before);
 home.revision++;const result=await request('/api/v1/cms/curation/home/publish','POST',home);assert.equal(result.status,200,JSON.stringify(result.body));
 assert.equal((await request('/api/v1/curation/home','GET',undefined,null)).body.data.slots.hero[0],ids.articles[1]);
 await pool.query("UPDATE articles SET status='archived' WHERE id=$1",[ids.articles[1]]);
 const filtered=(await request('/api/v1/curation/home','GET',undefined,null)).body.data;assert.equal(filtered.slots.hero[0],null);assert.ok(!filtered.articles.some(article=>article.id===ids.articles[1]));
});
