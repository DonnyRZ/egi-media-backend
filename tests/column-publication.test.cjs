const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const Query=require('../src/modules/column/repositories/queries/query');
const Domain=require('../src/modules/column/repositories/queries/domain');
const translation=require.resolve('../src/helpers/utils/columnTranslationEnqueue');
require.cache[translation]={id:translation,filename:translation,loaded:true,exports:{localesComplete:()=>true,enqueueColumnTranslation:async()=>{throw new Error('Unexpected translation job in isolated column tests');}}};
const CommandDomain=require('../src/modules/column/repositories/commands/domain');
const MediaDomain=require('../src/modules/media_network/repositories/queries/domain');
const model=require('../src/modules/column/repositories/commands/command_model');
const pg=new PGlite();
const db={executeQuery:(sql,values)=>pg.query(sql,values)};
const query=new Query(db),domain=new Domain(db),commands=new CommandDomain(db);
const owner=randomUUID(),other=randomUUID(),politics=randomUUID(),business=randomUUID();
const own=Array.from({length:10},()=>randomUUID());
const future=randomUUID(),draft=randomUUID(),pending=randomUUID();
before(async()=>{
  await pg.exec(`CREATE TABLE users(id uuid PRIMARY KEY,full_name text,email text,role text);
    CREATE TABLE user_profiles(user_id uuid,avatar_url text,bio text);
    CREATE TABLE media_publications(category_id uuid PRIMARY KEY);
    CREATE TABLE columns(id uuid PRIMARY KEY,author_id uuid,title text,slug text,summary text,content text,
      title_en text,slug_en text,summary_en text,content_en text,title_uz text,slug_uz text,summary_uz text,content_uz text,
      featured_image text,featured_image_alt text,featured_image_caption text,featured_image_credit text,
      category_id uuid,status text,translation_status text DEFAULT 'none',rejection_reason text,
      reviewed_by uuid,reviewed_at timestamptz,published_at timestamptz,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),deleted_at timestamptz);
    CREATE TABLE column_views(column_id uuid);CREATE TABLE column_shares(column_id uuid);
    CREATE TABLE saved_columns(column_id uuid);CREATE TABLE column_comments(column_id uuid,deleted_at timestamptz);`);
  await pg.query("INSERT INTO users VALUES($1,'Penulis A','writer@example.invalid','author'),($2,'Penulis B','other@example.invalid','author')",[owner,other]);
  await pg.query('INSERT INTO media_publications VALUES($1),($2)',[politics,business]);
  for(const id of own)await insert(id,politics,'published','2020-01-01');
  for(let i=0;i<25;i++)await insert(randomUUID(),business,'published','2021-01-01');
  await insert(future,politics,'published','2099-01-01');
  await insert(draft,politics,'draft','2020-01-01');
  await insert(pending,null,'pending_approval','2020-01-01');
});
async function insert(id,category,status,published){
  await pg.query("INSERT INTO columns(id,author_id,category_id,title,slug,content,title_en,slug_en,content_en,title_uz,slug_uz,content_uz,status,translation_status,published_at) VALUES($1::uuid,$2,$3,'Gagasan penulis',$1::uuid::text,'<p>Pemikiran asli.</p>','An opinion',$1::uuid::text||'-en','<p>Original opinion.</p>','Muallif fikri',$1::uuid::text||'-uz','<p>Asl fikr.</p>',$4,'ready',$5)",[id,owner,category,status,published]);
}
after(()=>pg.close());
test('media and author filters apply before LIMIT; ties and chronological pages remain stable',async()=>{
  const expected=[...own].sort().reverse();
  const params={page:1,limit:4,category_id:politics,author_id:owner,sort:'latest'};
  assert.deepEqual((await query.findAllPublishedColumns(params)).data.map(row=>row.id),expected.slice(0,4));
  assert.deepEqual((await query.findAllPublishedColumns({...params,page:2})).data.map(row=>row.id),expected.slice(4,8));
  assert.equal((await query.countAllPublishedColumns(params)).data,10);
  assert.equal((await query.countAllPublishedColumns({...params,author_id:other})).data,0);
});
test('localized detail rejects another media and future/draft records, including legacy ID requests',async()=>{
  assert.equal((await domain.getColumnBySlug({slug:own[0]+'-en',category_id:politics,lang:'en'})).data.title,'An opinion');
  assert.ok((await domain.getColumnBySlug({slug:own[0],category_id:business,lang:'id'})).err);
  assert.ok((await domain.getColumnBySlug({slug:future,category_id:politics})).err);
  assert.ok((await domain.getColumnById({id:future})).err);
  assert.ok((await domain.getColumnById({id:draft})).err);
});
test('writer workspace counts and lists only the selected media and authenticated author',async()=>{
  assert.equal((await query.countMyColumns({author_id:owner,category_id:business})).data,25);
  const result=await query.findMyColumns({author_id:owner,category_id:politics,page:1,limit:100});
  assert.equal(result.data.length,12);assert.ok(result.data.every(row=>row.category_id===politics));
  assert.equal((await query.findMyColumns({author_id:other,category_id:politics,page:1,limit:100})).data.length,0);
});
test('creating and publishing require valid originating media without changing the review workflow',async()=>{
  const payload={author_id:owner,title:'Gagasan baru',content:'<p>Pendapat penulis.</p>',status:'draft'};
  assert.ok(model.createColumnParamType.validate(payload).error);
  assert.ok((await commands.createColumn(payload)).err);
  assert.ok((await commands.createColumn({...payload,category_id:randomUUID()})).err);
  const created=await commands.createColumn({...payload,category_id:politics});
  assert.equal(created.err,null);
  assert.equal((await pg.query('SELECT category_id,status FROM columns WHERE id=$1',[created.data.id])).rows[0].category_id,politics);
  const approved=await commands.approveColumn({id:pending,actor_id:owner,actor_role:'superadmin'});
  assert.ok(approved.err);assert.equal((await pg.query('SELECT status FROM columns WHERE id=$1',[pending])).rows[0].status,'pending_approval');
});
test('legacy column media resolution supports the localized slug and publication eligibility',async()=>{
  const resolver=new MediaDomain(db);
  resolver.profile=async id=>({id});
  assert.equal((await resolver.resolve('kolom',own[0]+'-uz','uz')).id,politics);
  assert.equal(await resolver.resolve('kolom',future),null);
});
