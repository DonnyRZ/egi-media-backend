DROP TRIGGER IF EXISTS clear_moved_media_after_update ON articles;
DROP TRIGGER IF EXISTS initialize_media_after_category ON categories;
DROP FUNCTION IF EXISTS clear_moved_media_slots();
DROP FUNCTION IF EXISTS initialize_media_publication();
DROP FUNCTION IF EXISTS set_media_article_placement(uuid,text,integer,integer);
-- Rollback retains scoped campaign data and seed metadata intentionally.
-- Keep publication identities, configuration and curation metadata for recovery.
-- Rolling back the application does not require removing additive tables or columns.
