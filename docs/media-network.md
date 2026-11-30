# Media network — local candidate

The category UUID remains the owning media identity. Existing slugs and article URLs are preserved. New publication presentation is seeded on for Technology only. Other media retain the existing public page until explicitly enabled.

## APIs

- `GET /api/v1/media?lang=id|en|uz`: network directory.
- `GET /api/v1/media/resolve?kind=categories|topics|articles&key=UUID-or-slug&lang=id`: publication identity for the current route.
- `GET /api/v1/media/:id`: localized identity, topic navigation, public eligible pins and topic modules.
- `GET /api/v1/media/:id/landing?layout=desktop|compact&lang=id`: lead, three supporting stories, latest four/three, topic modules, videos, exclusions and continuation cursor.
- `GET /api/v1/media/:id/latest?cursor=...&exclude_ids=UUID,...&limit=4`: chronological continuation. Exclusions, publication eligibility and media membership are applied in SQL before LIMIT.
- The same endpoint accepts `page=1&limit=4&as_of=ISO-date&exclude_ids=UUID,...` for direct carousel pagination; response is `{items,total,page,page_size}`. Count and selected details use one SQL snapshot, no truncated candidate pool. Optional `anchor_id` finds the package containing the reader's current article after a refresh; missing anchors fall back to the requested page, clamped to real bounds. `page` and `cursor` cannot be combined.
- Superadmin `GET/PUT /api/v1/cms/media/:id`: versioned identity, topic navigation and curation.
- Superadmin `GET /api/v1/cms/articles/:id/media-placement`: the article's stored media pin.
- The existing category editorial GET now includes `media` identity/configuration. Its PUT requires a version and writes the same publication slots; migrate legacy editors to the new CMS form.

Article create/update accepts optional `media_placement: {slot:"lead"|"supporting",position:1..3}|null` and `media_version`. A lead position is always 1. Existing payloads without these fields continue to work. The media version is locked and checked inside the same transaction as article content, taxonomy and placement writes. Concurrent stale saves receive 409. Draft/scheduled pins remain stored, but public selection uses eligible fallback until publishable. A media move clears old opening/module references and incompatible topic relations in the same transaction.

Publication eligibility: published, translation ready under the existing public contract, not deleted, valid non-future publication time. Ordering is published_at descending, UUID descending; one media composition never repeats article IDs. No candidate pool is truncated before topic/media/exclusion filtering. Partial indexes in migration 039 support these queries.

Landing includes `latest_pagination: {total,page_size,as_of,exclude_ids}`. These exclusions contain opening/module articles, allowing the first latest package to remain page one. Desktop packages contain up to four items, compact packages up to three. The frontend caches fetched packages, prefetches the next one, preserves the last successful package on error, and uses the current article as the refresh anchor. Ads stay outside the carousel.

## Advertisements

`GET /api/v1/ads` and `/active` accept `scope=homepage|category`, with `category_id` required for category scope. Missing scope keeps the homepage contract. Fixed slot IDs and their counters are retained. CMS requests up to 100 records per selected page, rather than relying on a ten-row global list. There is no campaign fallback between scopes.

`src/config/ad-profiles.json` is authoritative. The frontend sync script copies it before dev/build. Ratios: LEADERBOARD 1983:264, HERO_BELOW 16:9, IN_FEED 3:4, LATEST_VIDEOS 2:3. Originals up to 5MB use server-inspected dimensions, 0.5% ratio tolerance and HMAC upload receipts. Old creatives remain intact; replacements follow the current profile.

Migrations 036–039 are additive. Local content, credentials, demo videos and image-gen creatives are installed only by guarded scripts under `ops/local-media`, never by production migrations.

## Local setup

See `C:/IT/egi-media/ops/local-media/README.md`. PostgreSQL is restricted to port 55442, Redis to 6392, backend to 5104 and frontend to 3002. The snapshot import excludes production accounts and secrets. Local CMS sign-in is tested against the actual backend and database.
