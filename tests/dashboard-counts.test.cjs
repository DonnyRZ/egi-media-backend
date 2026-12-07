const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite'),{randomUUID}=require('node:crypto');
const Query=require('../src/modules/article/repositories/queries/query');
const pg=new PGlite(),writer=randomUUID(),other=randomUUID(),media=randomUUID(),disabled=randomUUID();
const query=new Query({executeQuery:(sql,values)=>pg.query(sql,values)});
before(async()=>{
 await pg.exec(`CREATE TABLE articles(author_id uuid,status text,translation_status text,published_at timestamptz,deleted_at timestamptz);
 CREATE TABLE youtube_videos(author_id uuid,status text,is_active boolean);
 CREATE TABLE ads(scope text,category_id uuid,placement text,is_active boolean,image_url text);
 CREATE TABLE media_publications(category_id uuid,is_enabled boolean);`);
 await pg.query('INSERT INTO media_publications VALUES($1,true),($2,false)',[media,disabled]);
 for(const [author,status,translation,date,deleted]of [
  [writer,'draft','none',null,null],[other,'draft','none',null,null],
  [writer,'published','ready','2020-01-01',null],[other,'published','ready','2020-01-01',null],
  [writer,'published','pending','2020-01-01',null],[writer,'published','failed','2020-01-01',null],
  [writer,'published','ready','2099-01-01',null],[writer,'published','ready',null,null],
  [writer,'published','ready','infinity',null],[writer,'published','ready','2020-01-01','2020-01-02'],
  [writer,'review','none',null,null],[writer,'approved','none',null,null],
 ])await pg.query('INSERT INTO articles VALUES($1,$2,$3,$4,$5)',[author,status,translation,date,deleted]);
 for(const [author,status,active]of [[writer,'published',true],[other,'published',true],[writer,'draft',true],[writer,'review',false],[other,'published',false]]){
  await pg.query('INSERT INTO youtube_videos VALUES($1,$2,$3)',[author,status,active]);
 }
 for(const [scope,category,slot,active,image]of [
  ['homepage',null,'LEADERBOARD',true,'/a.png'],['homepage',null,'IN_FEED',true,'/b.png'],
  ['category',media,'HERO_BELOW',true,'/c.png'],['category',media,'MEDIA_VIRAL',true,'/d.png'],
  ['homepage',null,'SIDEBAR_RECTANGLE',true,'/legacy.png'],['category',media,'IN_FEED',true,'/old.png'],
  ['category',disabled,'LEADERBOARD',true,'/disabled.png'],['homepage',null,'LATEST_VIDEOS',false,'/off.png'],
  ['homepage',null,'HERO_BELOW',true,'   '],['category',randomUUID(),'MEDIA_VIRAL',true,'/missing.png'],
 ])await pg.query('INSERT INTO ads VALUES($1,$2,$3,$4,$5)',[scope,category,slot,active,image]);
});
after(()=>pg.close());
test('lead counts all public eligible content and active slots across enabled media, excluding retired slots',async()=>{
 const result=await query.countArticleStats({author_id:null});assert.equal(result.err,null);
 assert.deepEqual(result.data,{total:11,draft:2,review:1,scheduled:0,published:2,archived:0,videos:2,activeAds:4});
});
test('writer counts only owned articles and all owned video states, without returning or reading private ads',async()=>{
 const result=await query.countArticleStats({author_id:writer});assert.equal(result.err,null);
 assert.equal(result.data.draft,1);assert.equal(result.data.published,1);assert.equal(result.data.videos,3);
 assert.equal(Object.hasOwn(result.data,'activeAds'),false);
 const {dashboardStatsQuery}=require('../src/modules/article/repositories/queries/dashboard_stats');
 assert.doesNotMatch(dashboardStatsQuery(writer).sql,/\bads\b/);
});
test('empty ownership returns real zero counts and database failures remain errors',async()=>{
 const empty=await query.countArticleStats({author_id:randomUUID()});assert.equal(empty.data.total,0);assert.equal(empty.data.videos,0);
 const failed=await new Query({executeQuery:async()=>null}).countArticleStats({author_id:null});assert.ok(failed.err);assert.equal(failed.data,null);
});
