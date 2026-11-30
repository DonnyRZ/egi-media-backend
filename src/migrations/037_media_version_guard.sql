CREATE FUNCTION assert_media_version(media_id uuid,expected_version integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual integer;
BEGIN
  SELECT version INTO actual FROM media_publications WHERE category_id=media_id FOR UPDATE;
  IF actual IS DISTINCT FROM expected_version THEN RAISE EXCEPTION 'MEDIA_VERSION_CONFLICT'; END IF;
END $$;
