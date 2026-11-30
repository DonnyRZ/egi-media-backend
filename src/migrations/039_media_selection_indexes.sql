CREATE INDEX IF NOT EXISTS idx_articles_media_publication
  ON articles(category_id,published_at DESC,id DESC)
  WHERE deleted_at IS NULL AND status='published' AND translation_status='ready' AND published_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_article_topics_topic_article ON article_topics(topic_id,article_id);
CREATE INDEX IF NOT EXISTS idx_videos_media_publication ON youtube_videos(category_id,created_at DESC,id DESC)
  WHERE is_active AND status='published' AND format='horizontal';
