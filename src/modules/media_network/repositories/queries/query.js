const ELIGIBLE = "a.deleted_at IS NULL AND a.status='published' AND a.translation_status='ready' AND a.published_at IS NOT NULL AND isfinite(a.published_at) AND a.published_at<=now()";
const ARTICLE_COLUMNS = `a.id,a.title,a.slug,a.summary,a.title_en,a.slug_en,a.summary_en,a.title_uz,a.slug_uz,a.summary_uz,
  a.content AS reading_content,a.content_en AS reading_content_en,a.content_uz AS reading_content_uz,
  a.featured_image,a.featured_image_alt,a.featured_image_caption,a.featured_image_credit,a.status,a.translation_status,
  a.placements,a.headline_position,a.published_at,a.created_at,a.updated_at,a.author_id,'Tim Redaksi' AS author_full_name,
  a.category_id,c.name AS category_name,c.name_en AS category_name_en,c.name_uz AS category_name_uz,
  c.slug AS category_slug,(SELECT t.name FROM article_topics at JOIN topics t ON t.id=at.topic_id WHERE at.article_id=a.id LIMIT 1) AS topic_name,
  (SELECT t.name_en FROM article_topics at JOIN topics t ON t.id=at.topic_id WHERE at.article_id=a.id LIMIT 1) AS topic_name_en,
  (SELECT t.name_uz FROM article_topics at JOIN topics t ON t.id=at.topic_id WHERE at.article_id=a.id LIMIT 1) AS topic_name_uz`;
class Query {
  constructor(db) { this.db=db; }
  async rows(sql,values=[]) {
    const result=await this.db.executeQuery(sql,values);
    if(!result)throw new Error('Media database read failed');
    return result.rows;
  }
  publications() {
    return this.rows(`SELECT c.id,c.name,c.name_en,c.name_uz,c.slug,c.slug_en,c.slug_uz,
      m.display_name,m.logo_url,m.accent_color,m.network_order,m.is_enabled,m.version
      FROM categories c JOIN media_publications m ON m.category_id=c.id ORDER BY m.network_order,c.name,c.id`);
  }
  async publication(key) {
    return (await this.rows(`SELECT c.id,c.name,c.name_en,c.name_uz,c.slug,c.slug_en,c.slug_uz,
      m.display_name,m.logo_url,m.accent_color,m.network_order,m.is_enabled,m.module_topic_ids,m.topic_leads,m.version
      FROM categories c JOIN media_publications m ON m.category_id=c.id
      WHERE c.id::text=$1 OR c.slug=$1 OR c.slug_en=$1 OR c.slug_uz=$1 LIMIT 1`,[key]))[0];
  }
  topics(category) {
    return this.rows(`SELECT id,name,name_en,name_uz,slug,slug_en,slug_uz,navigation_order,navigation_active
      FROM topics WHERE category_id=$1 ORDER BY navigation_order,name,id`,[category]);
  }
  slots(category,privateRead=false) {
    return this.rows(`SELECT s.slot,s.position,s.article_id,a.title,a.status FROM category_editorial_slots s
      JOIN articles a ON a.id=s.article_id WHERE s.category_id=$1 AND a.category_id=$1 AND a.deleted_at IS NULL
      ${privateRead?'':`AND ${ELIGIBLE}`} ORDER BY s.position`,[category]);
  }
  articles(category,{exclude=[],topic=null,preferred=[],limit=4,cursor=null,asOf=null,onlyPreferred=false}={}) {
    return this.rows(`SELECT ${ARTICLE_COLUMNS} FROM articles a JOIN categories c ON c.id=a.category_id
      WHERE a.category_id=$1 AND ${ELIGIBLE} AND NOT(a.id=ANY($2::uuid[]))
      AND ($3::uuid IS NULL OR EXISTS(SELECT 1 FROM article_topics at WHERE at.article_id=a.id AND at.topic_id=$3))
      AND ($6::timestamptz IS NULL OR (a.published_at,a.id)<($6::timestamptz,$7::uuid))
      AND ($8::timestamptz IS NULL OR a.published_at<=$8::timestamptz)
      AND (NOT $9::boolean OR a.id=ANY($4::uuid[]))
      ORDER BY array_position($4::uuid[],a.id) NULLS LAST,a.published_at DESC,a.id DESC LIMIT $5`,
    [category,exclude,topic,preferred,limit,cursor?.published_at||null,cursor?.id||null,asOf,onlyPreferred]);
  }
  async latestPage(category,{exclude=[],limit=4,page=1,asOf=null,anchor=null}={}) {
    const result=await this.rows(`WITH eligible AS MATERIALIZED (
      SELECT a.id,a.published_at,row_number() OVER(ORDER BY a.published_at DESC,a.id DESC) AS rank
      FROM articles a WHERE a.category_id=$1 AND ${ELIGIBLE} AND NOT(a.id=ANY($2::uuid[]))
      AND ($5::timestamptz IS NULL OR a.published_at<=$5::timestamptz)
    ), totals AS (
      SELECT count(*)::int AS total FROM eligible
    ), selected AS (
      SELECT total,LEAST(GREATEST(1,COALESCE((SELECT ((rank-1)/$3)::int+1 FROM eligible WHERE id=$6),$4)),GREATEST(1,ceil(total::numeric/$3)::int)) AS page FROM totals
    ), page_ids AS (
      SELECT e.id FROM eligible e CROSS JOIN selected s
      WHERE e.rank>(s.page-1)*$3 AND e.rank<=s.page*$3
    ), details AS (
      SELECT ${ARTICLE_COLUMNS} FROM page_ids p JOIN articles a ON a.id=p.id JOIN categories c ON c.id=a.category_id
    )
    SELECT s.total,s.page,COALESCE((SELECT jsonb_agg(d ORDER BY d.published_at DESC,d.id DESC) FROM details d),'[]'::jsonb) AS items
    FROM selected s`,[category,exclude,limit,page,asOf,anchor]);
    return result[0];
  }
  videos(category) {
    return this.rows(`SELECT id,title,description,url,poster_landscape,duration_seconds,format,
      category_id,is_active,status,created_at,title_en,title_uz,description_en,description_uz
      FROM youtube_videos WHERE category_id=$1 AND is_active AND status='published' AND format='horizontal'
      ORDER BY created_at DESC,id DESC LIMIT 12`,[category]);
  }
  articlePlacement(id) {
    return this.rows(`SELECT s.category_id,s.slot,s.position,m.version FROM category_editorial_slots s
      JOIN media_publications m ON m.category_id=s.category_id WHERE s.article_id=$1 AND s.slot IN ('lead','supporting')`,[id]);
  }
}
Query.ARTICLE_COLUMNS=ARTICLE_COLUMNS;
Query.ELIGIBLE=ELIGIBLE;
module.exports=Query;
