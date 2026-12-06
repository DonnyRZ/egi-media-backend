const {test,before,after}=require('node:test');const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');const {PGlite}=require('@electric-sql/pglite');const Domain=require('../src/modules/youtube/repositories/queries/domain');
const pg=new PGlite(),domain=new Domain({executeQuery:(sql,values)=>pg.query(sql,values)}),owner=randomUUID(),other=randomUUID(),privateId=randomUUID(),publicId=randomUUID();
before(async()=>{await pg.exec(`CREATE TABLE youtube_videos(id uuid,title text,description text,url text,is_active boolean,author_id uuid,status text,editorial_version integer DEFAULT 1,approved_version integer,approved_by uuid,approved_at timestamptz,review_note text,title_en text,description_en text,title_uz text,description_uz text,created_at timestamptz,format text,poster_landscape text,poster_portrait text,duration_seconds integer,category_id uuid,program_id uuid,episode_number integer);`);for(const [id,status,active]of [[privateId,'review',false],[publicId,'published',true]])await pg.query("INSERT INTO youtube_videos(id,title,url,is_active,author_id,status,format,created_at) VALUES($1,'Video fixture','https://youtu.be/dQw4w9WgXcQ',$2,$3,$4,'horizontal',now())",[id,active,owner,status]);});after(()=>pg.close());
test('public detail defaults to publication-only visibility and ignores supplied actor privilege',async()=>{
 for(const payload of [{id:privateId},{id:privateId,publicOnly:true,actorId:owner,actorRole:'superadmin'}])assert.ok((await domain.getYoutubeVideo(payload)).err);
 assert.equal((await domain.getYoutubeVideo({id:publicId})).data.id,publicId);
});
test('author reads own review and published videos while superadmin reads every private record',async()=>{
 for(const id of [privateId,publicId])for(const [actorId,actorRole]of [[owner,'author'],[other,'superadmin']]){const result=await domain.getYoutubeVideo({id,publicOnly:false,actorId,actorRole});assert.equal(result.err,null);assert.equal(result.data.id,id);}
});
test('private detail hides another authors records and rejects missing ownership without widening SQL scope',async()=>{
 for(const id of [privateId,publicId])for(const payload of [{actorId:other,actorRole:'author'},{actorRole:'author'},{}])assert.ok((await domain.getYoutubeVideo({id,publicOnly:false,...payload})).err);
 assert.ok((await domain.getYoutubeVideo({id:randomUUID(),publicOnly:false,actorId:owner,actorRole:'superadmin'})).err);
});
