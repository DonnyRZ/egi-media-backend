const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const Query = require('../src/modules/article/repositories/queries/query');
const Domain = require('../src/modules/article/repositories/queries/domain');
const logger = require('../src/helpers/utils/logger');
logger.info = logger.error = () => {};
const pg = new PGlite();
const db = { executeQuery: (sql, values) => pg.query(sql, values) };
const query = new Query(db), domain = new Domain(db);
const user = randomUUID(), topic = randomUUID(), fixtures = [];

before(async () => {
  await pg.exec(`
    CREATE TABLE users(id uuid PRIMARY KEY, full_name text, email text, role text);
    CREATE TABLE categories(id uuid PRIMARY KEY, name text, name_en text, name_uz text,
      slug text, slug_en text, slug_uz text, description text, description_en text,
      description_uz text, created_at timestamptz, updated_at timestamptz);
    CREATE TABLE articles(id uuid PRIMARY KEY, author_id uuid, category_id uuid,
      title text, title_en text, title_uz text, slug text, slug_en text, slug_uz text,
      summary text, summary_en text, summary_uz text, content text, content_en text, content_uz text,
      featured_image text, featured_image_alt text, featured_image_caption text, featured_image_credit text,
      status text,editorial_version integer DEFAULT 1,approved_version integer,approved_by uuid,approved_at timestamptz,review_note text, translation_status text, placements text[], headline_position int,
      published_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz,
      deleted_at timestamptz);
    CREATE TABLE article_views(article_id uuid);
    CREATE TABLE article_shares(article_id uuid);
    CREATE TABLE saved_articles(article_id uuid, user_id uuid, created_at timestamptz DEFAULT now());
    CREATE TABLE article_topics(article_id uuid, topic_id uuid);
    CREATE TABLE user_topic_subscriptions(user_id uuid, topic_id uuid);
    CREATE TABLE topics(LIKE categories INCLUDING ALL);
    CREATE TABLE tags(id uuid, name text, slug text, created_at timestamptz);
    CREATE TABLE article_tags(article_id uuid, tag_id uuid);
  `);
  await pg.query("INSERT INTO users VALUES($1,'Editor','editor@example.test','author')", [user]);
  await pg.query('INSERT INTO user_topic_subscriptions VALUES($1,$2)', [user, topic]);
  for (const [name, status, translation, date, deleted] of [
    ['visible', 'published', 'ready', '2000-01-01', false],
    ['draft', 'draft', 'ready', '2000-01-01', false],
    ['review', 'review', 'ready', '2000-01-01', false],
    ['archived', 'archived', 'ready', '2000-01-01', false],
    ['translation-pending', 'published', 'pending', '2000-01-01', false],
    ['translation-failed', 'published', 'failed', '2000-01-01', false],
    ['scheduled', 'published', 'ready', '2999-01-01', false],
    ['undated', 'published', 'ready', null, false],
    ['infinite', 'published', 'ready', 'infinity', false],
    ['negative-infinite', 'published', 'ready', '-infinity', false],
    ['deleted', 'published', 'ready', '2000-01-01', true],
  ]) {
    const id = randomUUID(); fixtures.push({ id, name, deleted });
    await pg.query(`INSERT INTO articles(id,author_id,title,slug,slug_en,slug_uz,content,status,
      translation_status,published_at,deleted_at) VALUES($1,$2,$3,$3,$3||'-en',$3||'-uz','<p>Body</p>',$4,$5,$6,$7)`,
      [id, user, name, status, translation, date, deleted ? '2000-01-01' : null]);
    await pg.query('INSERT INTO saved_articles(article_id,user_id) VALUES($1,$2)', [id, user]);
    await pg.query('INSERT INTO article_topics VALUES($1,$2)', [id, topic]);
  }
});
after(() => pg.close());

test('public ID and every localized slug hide unpublished, unready, future and deleted articles', async () => {
  for (const fixture of fixtures) {
    const expected = fixture.name === 'visible';
    const detail = await domain.getArticleById({ id: fixture.id, publicOnly: false });
    assert.equal(!detail.err, expected, fixture.name + ' by ID');
    for (const suffix of ['', '-en', '-uz']) {
      const result = await query.findArticleBySlug(fixture.name + suffix);
      assert.equal(!result.err, expected, fixture.name + suffix);
    }
  }
});

test('private CMS detail keeps all editorial states available and still excludes deleted records', async () => {
  for (const fixture of fixtures) {
    const result = await domain.getCmsArticleById({ id: fixture.id });
    assert.equal(!result.err, !fixture.deleted, fixture.name);
    if (!result.err) { assert.equal(result.data.id, fixture.id); assert.equal(result.data.content, '<p>Body</p>'); }
  }
});

test('public, saved and personalized feeds and their counts share publication eligibility before pagination', async () => {
  const filter = { page: 1, limit: 1, user_id: user };
  const expected = fixtures[0].id;
  for (const [list, count] of [
    [() => query.findAllPublishedArticles(filter), () => query.countAllPublishedArticles(filter)],
    [() => query.findSavedArticles(filter), () => query.countSavedArticles(user)],
    [() => query.findPersonalizedArticles(filter), () => query.countPersonalizedArticles(user)],
  ]) {
    const result = await list(); assert.equal(result.err, null);
    assert.deepEqual(result.data.map(row => row.id), [expected]);
    assert.equal((await count()).data, 1);
  }
});

test('editorial search and all sort modes apply across the full catalog before pagination',async()=>{
  await pg.exec("UPDATE articles SET title='ZZZ-'||title,created_at='1950-01-01'");
  for(const [index,title,date,en]of [[0,'Alpha newsroom','1900-01-01','Zulu translation'],[1,'Beta newsroom','2000-01-01','Alpha translation'],[2,'Gamma newsroom','2020-01-01',null]]){
    await pg.query('UPDATE articles SET title=$2,created_at=$3,title_en=$4 WHERE id=$1',[fixtures[index].id,title,date,en]);
  }
  await pg.query('INSERT INTO article_views(article_id) VALUES($1),($1),($1),($2)',[fixtures[2].id,fixtures[0].id]);
  const filter={page:1,limit:1};
  for(const [sort,expected]of [['newest',2],['oldest',0],['title',0],['views',2]]){
    const result=await domain.getManageArticles({...filter,sort});assert.equal(result.err,null);assert.equal(result.data.items[0].id,fixtures[expected].id,sort);assert.equal(result.data.meta.total,fixtures.length-1);
  }
  const views=await domain.getManageArticles({...filter,sort:'views'});assert.equal(views.data.items[0].view_count,3);
  const second=await domain.getManageArticles({...filter,page:2,sort:'views'});assert.equal(second.data.items[0].id,fixtures[0].id);assert.equal(second.data.items[0].view_count,1);
  const translated=await domain.getManageArticles({...filter,sort:'title',lang:'en'});assert.equal(translated.data.items[0].id,fixtures[1].id);assert.equal(translated.data.items[0].title,'Alpha translation');
  const search=await domain.getManageArticles({...filter,sort:'newest',search:'Alpha newsroom'});assert.equal(search.data.items[0].id,fixtures[0].id);assert.equal(search.data.meta.total,1);
  const empty=await domain.getManageArticles({...filter,search:'no matching newsroom item'});assert.equal(empty.data.items.length,0);assert.equal(empty.data.meta.total,0);
  const model=require('../src/modules/article/repositories/queries/query_model');assert.ok(model.getManageArticlesParamType.validate({sort:'title; DROP TABLE articles'}).error);
});
