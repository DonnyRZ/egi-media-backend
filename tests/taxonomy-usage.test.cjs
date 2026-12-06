const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const Category=require('../src/modules/category/repositories/queries/domain');
const Topic=require('../src/modules/topic/repositories/queries/domain');
const pg=new PGlite(),db={executeQuery:(sql,values)=>pg.query(sql,values)};
const category=new Category(db),topic=new Topic(db);
before(async()=>{
 await pg.exec(`
  CREATE TABLE categories(id int, name text, slug text, description text,
   name_en text,slug_en text,description_en text,name_uz text,slug_uz text,description_uz text,
   created_at timestamptz,updated_at timestamptz);
  CREATE TABLE topics(LIKE categories);ALTER TABLE topics ADD COLUMN category_id int;ALTER TABLE topics ADD COLUMN navigation_active boolean NOT NULL DEFAULT true;
  CREATE TABLE articles(id int,category_id int,status text,translation_status text,published_at timestamptz,deleted_at timestamptz);
  CREATE TABLE article_topics(article_id int,topic_id int);
  INSERT INTO categories(id,name,slug) VALUES(1,'Used','used'),(2,'Empty','empty');
  INSERT INTO topics(id,name,slug,category_id) VALUES(1,'Used','used',1),(2,'Empty','empty',2);
  INSERT INTO articles VALUES
   (1,1,'published','ready','2000-01-01',NULL),
   (2,1,'draft','none',NULL,NULL),(3,1,'review','ready',NULL,NULL),
   (4,1,'scheduled','ready','2999-01-01',NULL),(5,1,'archived','ready','2000-01-01',NULL),
   (6,1,'published','pending','2000-01-01',NULL),(7,1,'published','ready','2999-01-01',NULL),
   (8,1,'published','ready','2000-01-01',now());
  INSERT INTO article_topics SELECT id,1 FROM articles;
 `);
});
after(()=>pg.close());
for(const [name,domain,publicMethod,privateMethod]of [
 ['category',category,'listCategories','listCmsCategories'],['topic',topic,'listTopics','listCmsTopics'],
]){
 test(name+' CMS usage counts all undeleted editorial states and preserves empty taxonomy',async()=>{
  const result=await domain[privateMethod]({page:1,limit:100});assert.equal(result.err,null);
  assert.equal(result.data.find(row=>row.id===1).article_count,7);
  assert.equal(result.data.find(row=>row.id===2).article_count,0);
  const first=await domain[privateMethod]({page:1,limit:1,search:'Used'});assert.equal(first.data.length,1);assert.equal(first.meta.total,1);
 });
 test(name+' public counts only eligible publications and cannot opt into editorial counts',async()=>{
  const result=await domain[publicMethod]({page:1,limit:100,editorial:true});assert.equal(result.err,null);
  assert.equal(result.data.find(row=>row.id===1).article_count,1);
  assert.equal(result.data.find(row=>row.id===2).article_count,0);
 });
}
