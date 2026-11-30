-- Remove every editorial reference to a story when its owning media changes.
CREATE OR REPLACE FUNCTION clear_moved_media_slots() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.category_id IS DISTINCT FROM OLD.category_id THEN
    DELETE FROM category_editorial_slots WHERE article_id=NEW.id;
    UPDATE media_publications SET version=version+1,updated_at=now(),
      topic_leads=COALESCE((SELECT jsonb_object_agg(key,value) FROM jsonb_each(topic_leads) WHERE value<>to_jsonb(NEW.id::text)),'{}'::jsonb)
      WHERE category_id=OLD.category_id;
    DELETE FROM article_topics at USING topics t WHERE at.article_id=NEW.id AND at.topic_id=t.id AND t.category_id IS DISTINCT FROM NEW.category_id;
  END IF;
  RETURN NEW;
END $$;
