DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM articles WHERE status::text='approved') OR EXISTS(SELECT 1 FROM youtube_videos WHERE status='approved') THEN
  RAISE EXCEPTION 'Resolve approved content before removing approval metadata';
 END IF;
END $$;
DROP FUNCTION guard_cms_content_write(text,uuid,uuid,text,integer,boolean,text);
DROP INDEX idx_articles_review_queue;
ALTER TABLE articles DROP CONSTRAINT articles_approved_version_check,DROP COLUMN editorial_version,DROP COLUMN approved_version,DROP COLUMN approved_by,DROP COLUMN approved_at,DROP COLUMN review_note;
ALTER TABLE youtube_videos DROP CONSTRAINT videos_approved_version_check,DROP CONSTRAINT youtube_videos_status_check,DROP COLUMN editorial_version,DROP COLUMN approved_version,DROP COLUMN approved_by,DROP COLUMN approved_at,DROP COLUMN review_note;
-- Draft videos are intentionally retained; rollback must not publish them.
ALTER TABLE youtube_videos ADD CONSTRAINT youtube_videos_status_check CHECK(status IN ('draft','review','published'));
