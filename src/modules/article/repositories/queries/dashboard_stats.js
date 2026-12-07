const { ACTIVE_ADS_SQL } = require('../../../ad/repositories/queries/dashboard_stats');

// One statement provides a consistent database snapshot for all dashboard cards.
// author_id is derived from the authenticated role, never from query parameters.
function dashboardStatsQuery(authorId) {
  const owned = Boolean(authorId);
  return {
    values: owned ? [authorId] : [],
    sql: `SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'draft')::int AS draft,
      COUNT(*) FILTER (WHERE status = 'review')::int AS review,
      COUNT(*) FILTER (WHERE status = 'scheduled')::int AS scheduled,
      COUNT(*) FILTER (WHERE status = 'published'
        AND translation_status = 'ready' AND isfinite(published_at)
        AND published_at <= now())::int AS published,
      COUNT(*) FILTER (WHERE status = 'archived')::int AS archived,
      (SELECT COUNT(*)::int FROM youtube_videos v WHERE ${owned
        ? 'v.author_id = $1'
        : "v.is_active AND v.status = 'published'"}) AS videos
      ${owned ? '' : `, ${ACTIVE_ADS_SQL} AS "activeAds"`}
      FROM articles WHERE deleted_at IS NULL ${owned ? 'AND author_id = $1' : ''}`,
  };
}

module.exports = { dashboardStatsQuery };
