const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const Query=require('../src/modules/user_topic_subscription/repositories/queries/query');
const pg=new PGlite(), query=new Query({executeQuery:(sql,values)=>pg.query(sql,values)});
before(async()=>{
  await pg.exec(`
    CREATE TABLE categories(id int, name text, slug text);
    CREATE TABLE topics(id int, name text, slug text, category_id int);
    CREATE TABLE users(id int, email text, full_name text, role text, deleted_at timestamptz);
    CREATE TABLE user_topic_subscriptions(user_id int, topic_id int, created_at timestamptz DEFAULT now());
    INSERT INTO topics VALUES(1,'Followed','followed',NULL),(2,'Empty','empty',NULL),(3,'Deleted only','deleted-only',NULL);
    INSERT INTO users VALUES(1,'active@example.test','Active','visitor',NULL),(2,'deleted@example.test','Deleted','visitor',now());
    INSERT INTO user_topic_subscriptions(user_id,topic_id) VALUES(1,1),(2,1),(2,3);
  `);
});
after(()=>pg.close());
test('statistics match visible detail and exclude deleted readers without dropping empty topics',async()=>{
  const stats=await query.findSubscriptionStats();assert.equal(stats.rows.length,3);
  for(const topic of stats.rows){
    const detail=await query.findTopicSubscribers(topic.topic_id);
    assert.equal(topic.subscriber_count,detail.rows.length,topic.topic_name);
    assert.equal(topic.subscriber_count,topic.topic_id===1?1:0);
    assert.equal(detail.rows.some(user=>user.user_id===2),false);
  }
});
test('unfollowing the last active reader leaves the topic with an empty detail and a zero count',async()=>{
  await pg.query('DELETE FROM user_topic_subscriptions WHERE user_id=$1 AND topic_id=$2',[1,1]);
  const stats=await query.findSubscriptionStats();assert.ok(stats.rows.every(topic=>topic.subscriber_count===0));
  assert.deepEqual((await query.findTopicSubscribers(1)).rows,[]);
});
