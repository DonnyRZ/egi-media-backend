-- A rollback must not silently erase drafts created after this migration.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM cms_curation_author_drafts) OR EXISTS(SELECT 1 FROM cms_curation_submissions) THEN
  RAISE EXCEPTION 'Archive or migrate writer drafts and submission history before rolling back editorial submissions';
 END IF;
END $$;
DROP FUNCTION IF EXISTS guard_cms_curation_publisher(uuid);
DROP FUNCTION IF EXISTS guard_cms_author_draft(text,uuid,text,integer,integer);
DROP FUNCTION IF EXISTS guard_cms_editorial_actor(uuid,text,boolean);
DROP TABLE IF EXISTS cms_curation_submissions;
DROP TABLE IF EXISTS cms_curation_author_drafts;
ALTER TABLE cms_curation_drafts DROP COLUMN published_revision;
ALTER TABLE notifications DROP COLUMN action_url;
