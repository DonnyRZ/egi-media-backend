-- New landscape slot; old portrait campaigns and their counters remain intact.
ALTER TABLE ads DROP CONSTRAINT IF EXISTS ads_placement_check;
ALTER TABLE ads ADD CONSTRAINT ads_placement_check CHECK (
  placement IN ('LEADERBOARD','HERO_BELOW','IN_FEED','SIDEBAR_RECTANGLE','LATEST_VIDEOS','MEDIA_VIRAL')
);
ALTER TABLE ads DROP CONSTRAINT ads_scope_category;
ALTER TABLE ads ADD CONSTRAINT ads_scope_category CHECK (
  (scope='homepage' AND category_id IS NULL AND placement<>'MEDIA_VIRAL') OR
  (scope='category' AND category_id IS NOT NULL AND placement IN ('LEADERBOARD','HERO_BELOW','IN_FEED','MEDIA_VIRAL'))
);
INSERT INTO ads(id,title,image_url,target_url,placement,is_active,clicks,impressions,created_at,updated_at,scope,category_id)
SELECT md5(c.id::text||'MEDIA_VIRAL')::uuid,c.name||' — bawah Viral','','','MEDIA_VIRAL',false,0,0,now(),now(),'category',c.id
FROM categories c ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION initialize_media_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO media_publications(category_id,display_name) VALUES(NEW.id,'EGI '||NEW.name) ON CONFLICT DO NOTHING;
  INSERT INTO ads(id,title,image_url,target_url,placement,is_active,clicks,impressions,created_at,updated_at,scope,category_id)
  SELECT md5(NEW.id::text||p.placement)::uuid,NEW.name||' — '||p.placement,'','',p.placement,false,0,0,now(),now(),'category',NEW.id
  FROM (VALUES('LEADERBOARD'),('HERO_BELOW'),('IN_FEED'),('MEDIA_VIRAL')) AS p(placement) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
