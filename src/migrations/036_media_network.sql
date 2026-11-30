CREATE TABLE media_publications (
  category_id uuid PRIMARY KEY REFERENCES categories(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  logo_url text,
  accent_color varchar(7) NOT NULL DEFAULT '#1671ed',
  network_order integer NOT NULL DEFAULT 0,
  is_enabled boolean NOT NULL DEFAULT false,
  module_topic_ids uuid[] NOT NULL DEFAULT '{}',
  topic_leads jsonb NOT NULL DEFAULT '{}',
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE topics ADD COLUMN navigation_order integer NOT NULL DEFAULT 0;
ALTER TABLE topics ADD COLUMN navigation_active boolean NOT NULL DEFAULT true;
ALTER TABLE articles ADD COLUMN seed_key text;
CREATE UNIQUE INDEX idx_articles_seed_key ON articles(seed_key) WHERE seed_key IS NOT NULL;
ALTER TABLE ads ADD COLUMN scope varchar(20) NOT NULL DEFAULT 'homepage' CHECK(scope IN ('homepage','category'));
ALTER TABLE ads ADD COLUMN category_id uuid REFERENCES categories(id) ON DELETE CASCADE;
ALTER TABLE ads ADD CONSTRAINT ads_scope_category CHECK(
  (scope='homepage' AND category_id IS NULL) OR
  (scope='category' AND category_id IS NOT NULL AND placement IN ('LEADERBOARD','HERO_BELOW','IN_FEED'))
);
DROP INDEX IF EXISTS idx_ads_placement_unique;
CREATE UNIQUE INDEX idx_ads_homepage_slot ON ads(placement) WHERE scope='homepage';
CREATE UNIQUE INDEX idx_ads_media_slot ON ads(category_id,placement) WHERE scope='category';
INSERT INTO media_publications(category_id,display_name)
SELECT id,'EGI '||name FROM categories ON CONFLICT DO NOTHING;
INSERT INTO ads(id,title,image_url,target_url,placement,is_active,clicks,impressions,created_at,updated_at,scope,category_id)
SELECT md5(c.id::text||p.placement)::uuid,c.name||' — '||p.placement,'','',p.placement,false,0,0,now(),now(),'category',c.id
FROM categories c CROSS JOIN (VALUES('LEADERBOARD'),('HERO_BELOW'),('IN_FEED')) AS p(placement)
ON CONFLICT DO NOTHING;
CREATE FUNCTION initialize_media_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO media_publications(category_id,display_name) VALUES(NEW.id,'EGI '||NEW.name) ON CONFLICT DO NOTHING;
  INSERT INTO ads(id,title,image_url,target_url,placement,is_active,clicks,impressions,created_at,updated_at,scope,category_id)
  SELECT md5(NEW.id::text||p.placement)::uuid,NEW.name||' — '||p.placement,'','',p.placement,false,0,0,now(),now(),'category',NEW.id
  FROM (VALUES('LEADERBOARD'),('HERO_BELOW'),('IN_FEED')) AS p(placement) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER initialize_media_after_category AFTER INSERT ON categories FOR EACH ROW EXECUTE FUNCTION initialize_media_publication();
CREATE FUNCTION clear_moved_media_slots() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.category_id IS DISTINCT FROM OLD.category_id THEN
    DELETE FROM category_editorial_slots WHERE article_id=NEW.id;
    UPDATE media_publications SET version=version+1 WHERE category_id=OLD.category_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER clear_moved_media_after_update AFTER UPDATE OF category_id ON articles FOR EACH ROW EXECUTE FUNCTION clear_moved_media_slots();
CREATE FUNCTION set_media_article_placement(story uuid,slot_name text,slot_position integer,expected_version integer)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE media_id uuid; current_version integer;
BEGIN
  SELECT category_id INTO media_id FROM articles WHERE id=story AND deleted_at IS NULL;
  IF media_id IS NULL THEN RAISE EXCEPTION 'Select a media before assigning editorial placement'; END IF;
  SELECT version INTO current_version FROM media_publications WHERE category_id=media_id FOR UPDATE;
  IF expected_version IS NOT NULL AND current_version<>expected_version THEN RAISE EXCEPTION 'MEDIA_VERSION_CONFLICT'; END IF;
  IF slot_name IS NOT NULL AND (slot_name NOT IN ('lead','supporting') OR slot_position<1 OR slot_position>3 OR (slot_name='lead' AND slot_position<>1)) THEN
    RAISE EXCEPTION 'Invalid media editorial position';
  END IF;
  DELETE FROM category_editorial_slots WHERE article_id=story AND slot IN ('lead','supporting');
  IF slot_name IS NOT NULL THEN
    INSERT INTO category_editorial_slots(category_id,slot,position,article_id) VALUES(media_id,slot_name,slot_position,story)
    ON CONFLICT(category_id,slot,position) DO UPDATE SET article_id=EXCLUDED.article_id;
  END IF;
  UPDATE media_publications SET version=version+1,updated_at=now() WHERE category_id=media_id RETURNING version INTO current_version;
  RETURN current_version;
END $$;
