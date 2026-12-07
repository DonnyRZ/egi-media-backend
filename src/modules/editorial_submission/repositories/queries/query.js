const CurationQuery=require('./curation_query');
const QUEUE=`WITH requests AS (
 SELECT 'curation'::text kind,r.id,r.page_key,r.requested_by requester_id,coalesce(u.full_name,'Pengguna dihapus') requester_name,
  'Perubahan kurasi — '||coalesce(m.display_name,'Beranda EGI Media') title,r.status state,1 version,
  r.created_at submitted_at,r.note,r.review_note
 FROM cms_curation_submissions r LEFT JOIN users u ON u.id=r.requested_by
 LEFT JOIN media_publications m ON m.category_id::text=r.page_key
 UNION ALL
 SELECT 'article',a.id,NULL::text,a.author_id,coalesce(u.full_name,'Pengguna dihapus'),a.title,
  CASE a.status::text WHEN 'review' THEN 'pending' WHEN 'approved' THEN 'ready' WHEN 'published' THEN 'published' ELSE 'revision' END,
  a.editorial_version,coalesce((SELECT max(l.created_at) FROM audit_logs l WHERE l.record_id=a.id AND l.action::text='SUBMITTED_FOR_REVIEW'),a.created_at),''::text,a.review_note
 FROM articles a LEFT JOIN users u ON u.id=a.author_id WHERE a.deleted_at IS NULL
  AND (a.status::text IN ('review','approved') OR (a.status::text='published' AND a.approved_at IS NOT NULL) OR (a.status::text='draft' AND a.review_note IS NOT NULL))
 UNION ALL
 SELECT 'video',v.id,NULL::text,v.author_id,coalesce(u.full_name,'Pengguna dihapus'),v.title,
  CASE v.status WHEN 'review' THEN 'pending' WHEN 'approved' THEN 'ready' WHEN 'published' THEN 'published' ELSE 'revision' END,
  v.editorial_version,coalesce((SELECT max(l.created_at) FROM audit_logs l WHERE l.record_id=v.id AND l.action::text='SUBMITTED_FOR_REVIEW'),v.created_at),''::text,v.review_note
 FROM youtube_videos v LEFT JOIN users u ON u.id=v.author_id
 WHERE v.status IN ('review','approved') OR (v.status='published' AND v.approved_at IS NOT NULL) OR (v.status='draft' AND v.review_note IS NOT NULL)
)`;
const FIELDS='kind,id,page_key,requester_id,requester_name,title,state,version,submitted_at,note,review_note';
const FILTER="($1::text='all' OR kind=$1) AND ($2::text='' OR title ILIKE '%'||$2||'%' OR requester_name ILIKE '%'||$2||'%')";
const STATE="($3::text='pending' AND state IN ('pending','ready') OR $3='published' AND state IN ('published','superseded') OR $3='revision' AND state='revision')";
class Query extends CurationQuery {
 async list(params){
  const values=[params.kind,params.search,params.state];
  const [items,count,counts,global]=await Promise.all([
   this.rows(QUEUE+' SELECT '+FIELDS+' FROM requests WHERE '+FILTER+' AND '+STATE+' ORDER BY submitted_at DESC,id DESC LIMIT $4 OFFSET $5',[...values,params.limit,(params.page-1)*params.limit]),
   this.rows(QUEUE+' SELECT count(*)::int total FROM requests WHERE '+FILTER+' AND '+STATE,values),
   this.rows(QUEUE+" SELECT CASE state WHEN 'ready' THEN 'pending' WHEN 'superseded' THEN 'published' ELSE state END state,count(*)::int total FROM requests WHERE "+FILTER+' GROUP BY 1',values.slice(0,2)),
   this.rows(QUEUE+' SELECT count(*)::int total FROM requests',[]),
  ]);
  return {items,total:count[0].total,global_total:global[0].total,counts:Object.fromEntries(counts.map(row=>[row.state,row.total])),page:params.page,total_pages:Math.ceil(count[0].total/params.limit)};
 }
 async summary(kind,id){return (await this.rows(QUEUE+' SELECT '+FIELDS+' FROM requests WHERE kind=$1 AND id=$2',[kind,id]))[0]||null;}
 async article(id){return (await this.rows(`SELECT a.id,a.title,a.summary,a.content,a.featured_image,a.featured_image_alt,a.slug,a.status,a.translation_status,
  a.editorial_version,a.approved_version,a.author_id,a.category_id,c.name category_name,
  (SELECT t.name FROM article_topics at JOIN topics t ON t.id=at.topic_id WHERE at.article_id=a.id LIMIT 1) topic_name
  FROM articles a LEFT JOIN categories c ON c.id=a.category_id WHERE a.id=$1 AND a.deleted_at IS NULL`,[id]))[0]||null;}
 async video(id){return (await this.rows(`SELECT v.id,v.title,v.description,v.url,v.format,v.poster_landscape,v.poster_portrait,
  v.duration_seconds,v.author_id,v.status,v.editorial_version,v.approved_version,c.name category_name,p.name program_name
  FROM youtube_videos v LEFT JOIN categories c ON c.id=v.category_id LEFT JOIN video_programs p ON p.id=v.program_id WHERE v.id=$1`,[id]))[0]||null;}
}
module.exports=Query;
