# CMS dashboard counts

The authenticated `GET /api/v1/articles/stats` returns all dashboard counters
from one PostgreSQL statement. The handler derives ownership from the current
user; client query parameters cannot widen access.

- `draft`: undeleted articles with status `draft`.
- `published`: undeleted published articles eligible for public display:
  translation ready, finite publication date, publication time reached.
- `videos`: active published videos for Super Admin and Pemimpin Redaksi;
  all owned video states for Penulis, whose card is labelled “Video Anda”.
- `activeAds`: active creatives with an image in the four current homepage
  slots and three current slots of each enabled media publication. Retired
  `SIDEBAR_RECTANGLE`, category `IN_FEED`, missing/disabled publications and
  empty creatives are excluded. Penulis responses omit this field entirely.

Article status totals retain their existing fields. `total` covers every
undeleted article state, so it can exceed the sum of the displayed cards.
Database failures return an error, never fabricated zero counts.

The frontend invalidates dashboard data after ad/article changes and refreshes
visible dashboard counters every 30 seconds to pick up changes by other staff.
It displays the existing loading/error states when counters are unavailable.

Regression coverage: `node --test tests/dashboard-counts.test.cjs` uses PostgreSQL
semantics through PGlite for ownership, public eligibility, slot scope and errors.
