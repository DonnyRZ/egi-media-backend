const TABLES={article:'articles',video:'youtube_videos'};
class Query{
 constructor(db){this.db=db;}
 async find(kind,id){const table=TABLES[kind];if(!table)throw new Error('Invalid resource kind');
  const result=await this.db.executeQuery('SELECT id,author_id,status,editorial_version,approved_version,approved_by,approved_at,review_note,title FROM '+table+' WHERE id=$1'+(kind==='article'?' AND deleted_at IS NULL':''),[id]);
  if(!result)throw new Error('Editorial read failed');return result.rows[0]||null;
 }
}
module.exports=Query;
