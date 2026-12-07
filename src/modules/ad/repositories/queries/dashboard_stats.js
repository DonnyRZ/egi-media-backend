// Count configured, active creatives only in slots used by today's public pages.
// Legacy SIDEBAR_RECTANGLE and category IN_FEED are no longer rendered.
const ACTIVE_ADS_SQL = `(SELECT COUNT(*)::int FROM ads ad
  WHERE ad.is_active AND btrim(ad.image_url) <> '' AND (
    (ad.scope = 'homepage' AND ad.category_id IS NULL
      AND ad.placement IN ('LEADERBOARD', 'HERO_BELOW', 'IN_FEED', 'LATEST_VIDEOS'))
    OR (ad.scope = 'category'
      AND ad.placement IN ('LEADERBOARD', 'HERO_BELOW', 'MEDIA_VIRAL')
      AND EXISTS (SELECT 1 FROM media_publications m
        WHERE m.category_id = ad.category_id AND m.is_enabled))
  ))`;

module.exports = { ACTIVE_ADS_SQL };
