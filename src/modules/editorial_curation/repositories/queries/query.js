const MediaQuery=require('../../../media_network/repositories/queries/query');
class Query extends MediaQuery {
  async document(page){return (await this.rows(`SELECT page_key,revision,draft,base_media_version,published,published_at,updated_at
    ,published_revision FROM cms_curation_drafts WHERE page_key=$1`,[page]))[0]||{page_key:page,revision:0,published_revision:0,draft:null,base_media_version:null,published:null,published_at:null};}
  async authorDraft(page,user){return (await this.rows(`SELECT revision,base_published_revision,base_media_version,slots,updated_at
    FROM cms_curation_author_drafts WHERE page_key=$1 AND author_id=$2`,[page,user]))[0]||null;}
  eligibleArticles(ids,category){return this.rows(`SELECT a.id FROM articles a WHERE a.id=ANY($1::uuid[])
    AND ($2::uuid IS NULL OR a.category_id=$2) AND a.deleted_at IS NULL AND a.status='published'
    AND a.translation_status='ready' AND isfinite(a.published_at) AND a.published_at<=now()`,[ids,category]);}
  eligibleVideos(ids,category){return this.rows(`SELECT id FROM youtube_videos WHERE id=ANY($1::uuid[])
    AND ($2::uuid IS NULL OR category_id=$2) AND is_active AND status='published' AND format='horizontal'`,[ids,category]);}
  contentArticles(ids,category){return this.rows(`SELECT ${MediaQuery.ARTICLE_COLUMNS} FROM articles a JOIN categories c ON c.id=a.category_id
    WHERE a.id=ANY($1::uuid[]) AND ($2::uuid IS NULL OR a.category_id=$2) AND ${MediaQuery.ELIGIBLE}`,[ids,category]);}
  contentVideos(ids,category){return this.rows(`SELECT id,title,title_en,title_uz,description,description_en,description_uz,url,
    poster_landscape,poster_portrait,duration_seconds,format,category_id,created_at
    FROM youtube_videos WHERE id=ANY($1::uuid[]) AND ($2::uuid IS NULL OR category_id=$2)
    AND is_active AND status='published' AND format='horizontal'`,[ids,category]);}
}
module.exports=Query;
