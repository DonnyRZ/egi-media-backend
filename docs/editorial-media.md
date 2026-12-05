# Editorial media API and migration

The editorial release is additive. Run `node scripts/run-editorial-media-migration.js --expect-database=egi_media_prod` from the reviewed production checkout. The runner checks the actual database name, acquires a transaction lock and records version/checksum. Re-running matching SQL is a no-op; a checksum change aborts. Do not run seed SQL on production.

## Category editorial selection

`GET /api/v1/categories/:id/editorial?lang=id|en|uz` accepts a UUID or slug. The response data contains `category_id`, resolved `lead_id`, ordered `supporting_ids` (up to five), `editor_ids` (up to four), valid `curated` selections and localized `topics`. Resolved selections omit deleted, non-published, untranslated or moved stories and fall back to a pool of 20 published stories ordered by publication time and ID. Reading never updates placement records.

`PUT /api/v1/categories/:id/editorial` requires a superadmin. Body: `{lead_id:null|uuid,supporting_ids:uuid[],editor_ids:uuid[]}`. Empty choices clear pins and restore fallback. Lead/support IDs must be distinct and belong to the selected category. The write replaces slots atomically.

## Article publication boundaries

Public article detail by ID or localized slug, article lists, saved lists and personalized lists return only undeleted articles whose status is `published`, translation status is `ready`, and publication timestamp is finite and no later than the database clock. A hidden detail returns 404; feed counts apply the same eligibility before pagination.

CMS draft/review/archive/scheduled detail uses `GET /api/v1/cms/articles/:id?lang=id|en|uz`. This route requires an active author or superadmin session, returns the existing full editorial DTO and sends `Cache-Control: no-store`. Authors can read the shared editorial catalog; existing edit/delete ownership checks still apply. Deleted articles are unavailable in both routes. Query parameters cannot enable private reads on a public URL.

Release the frontend service endpoint change with the backend route. Public readers retain `/api/v1/articles/:id`; article write URLs are unchanged. No schema change or migration is required. Regression: `node --test tests/article-visibility.test.cjs tests/editorial-handlers.test.cjs` (in-memory PostgreSQL; no external service).

## Editorial article search and order

`GET /api/v1/articles/manage` accepts `search` and optional `sort=newest|oldest|title|views`. Filtering and ordering happen before pagination; counts use the same filters. Explicit time order uses creation time, title order follows the requested locale with the existing language fallback, and views use actual `article_views` counts. The private DTO includes `view_count`. Omitting sort preserves the previous publication/update order used by existing catalog callers. Tie-breakers use the article ID. Public list contracts are unchanged. Regression: `node --test tests/article-visibility.test.cjs`.

## Administrator account audit

Creating an account through `/admin/users`, changing its name/role through `/users/:id`, and soft-deleting it write `CREATE`, `UPDATE`, and `DELETE` entries for resource `User`. The authenticated session supplies the actor ID; a body cannot override it. Before/after data is restricted to name, role, and the deletion marker. Passwords, hashes, tokens and email are excluded.

The account mutation and audit insert run in one PostgreSQL transaction. Audit failure rolls back the account mutation; a missing mutation target cannot generate a phantom audit record. The shared standalone audit helper retains its existing best-effort behavior for other callers. No schema migration is needed. Regression: `node --test --test-concurrency=1 tests/user-audit.test.cjs tests/editorial-handlers.test.cjs`.

## Editorial taxonomy usage

`GET /api/v1/cms/categories` and `/api/v1/cms/topics` require an active author/superadmin session and send `Cache-Control: no-store`. They preserve the existing list/filter/locale/pagination DTO, with `article_count` counting all undeleted editorial articles, including drafts, review, schedule and archive. This matches the CMS associated-article expansion and delete protection. Public category/topic lists retain publication-only counts, excluding future or non-finite publication timestamps. Private scope is selected by the server route and cannot be enabled through a public query parameter. Pair the CMS list endpoint change with the backend release. No migration is required. Regression: `node --test tests/taxonomy-usage.test.cjs`.

## Video eligibility

The existing `/api/v1/youtube-videos` list and detail are public active/published only, even when a caller supplies `active=all`. Private list/detail use `/api/v1/cms/youtube-videos`; authors list their own videos, while superadmins can read all. Existing create/update/delete ownership and review/publish rules remain.

Authors can also read their own private detail, including videos awaiting review. Other authors' IDs return 404; the authenticated session supplies ownership, never query parameters. Private video list/detail responses use `Cache-Control: no-store`. The detail query defaults to public visibility unless the CMS handler explicitly requests a session-scoped read. No migration is required. Regressions: `tests/video-detail-access.test.cjs` and `tests/editorial-handlers.test.cjs`.

New optional fields: `format` (`horizontal` or `short`), `poster_landscape`, `poster_portrait`, `duration_seconds`, `category_id`, `program_id`, `episode_number`. Omitted update fields retain previous values. Explicit null clears optional metadata. New `/shorts/` URLs default to `short`; existing unambiguously recognized Shorts receive that format during migration. YouTube URL validation uses exact hostname and an 11-character video ID, supporting watch/query, short, embed and youtu.be URLs.

Public list filters: `format`, `category_id`, `program_id`, `collection_id`, `search`, `lang`, `page`, `limit` (1–100). Programs order episodes by episode number, then created time and ID; collection lists respect curated positions and omit unavailable or mismatched formats.

## Programs, collections and hero

`GET /api/v1/video-programs` and `GET /api/v1/video-collections` use the existing data/meta pagination envelope. Public catalogs contain active resources with published episodes/items. Detail accepts UUID or primary slug. Authenticated catalog/detail paths start with `/api/v1/cms/`; author/superadmin may read metadata. Only superadmin may POST or PUT public resource paths to curate the catalog. Deactivate a resource to remove it from public discovery without deleting data.

Shared write fields: `name`, unique `slug`, optional `description`, optional `translations` for `en`/`uz` (`name`, `description`), `is_active`, `sort_order`. Programs also accept `poster_url`. Collections require `format` and ordered `video_ids` (up to 100), all published and matching that format.

`GET /api/v1/video-hub/settings` returns `{hero_video_id:null|uuid}`. Superadmin PUT accepts the same body; selected videos must be published horizontal media. The frontend falls back when a formerly selected video becomes unavailable.

## Images and contextual opinion

Article and Column create/update accept optional `featured_image_alt` (500 characters), `featured_image_caption` (1000) and `featured_image_credit` (500). Omitted values preserve existing data. Public and CMS DTOs include these fields. Columns additionally accept optional `category_id`; the public list can filter by it. Public Column author data includes existing profile avatar/bio for editorial context.

## Compatibility and recovery

### Audit history

Audit list and detail responses use `Cache-Control: no-store`. Credential fields (including nested arrays and legacy JSON-string payloads) are redacted on read, without rewriting historical records. The shared audit writer also removes these fields before persistence; ordinary metadata and timestamps remain available.

The `Kurasi` resource filter includes older curation records with no resource label. The `PUBLISHED` action filter includes legacy `PUBLISH` records; new curation publications write `PUBLISHED`. Counts and pagination apply the same filters. No migration is required. Regressions: `tests/audit-contract.test.cjs`, `tests/user-audit.test.cjs`, and the isolated API integration `tests/curation-main.test.cjs`.

### Reading metadata

Article and Column list/detail DTOs now include `reading_time_minutes: number | null`. The value is calculated from the full content in the resolved locale (200 visible words/minute), with the existing primary-language fallback. HTML tags, scripts, styles and comments are excluded. A missing/empty body yields null. Full body aliases used internally by list queries are never included in list responses. No database migration or content write is required. Frontend clients receiving older responses omit the unknown duration rather than calculating a fictional duration from the summary.

Old client video writes continue to work and preserve added metadata. Private CMS video reads now use the authenticated endpoint; deploy the paired frontend/backend release together. Rolling application code back leaves schema additions and data intact. The SQL rollback file drops added data and is reserved for an isolated test database or a separately reviewed database recovery.

Local tests: create an isolated PostgreSQL database on `127.0.0.1:55436`, apply migrations, then set `EDITORIAL_TEST_DATABASE_URL` to `postgres://postgres:editorial-local@127.0.0.1:55436/egi_editorial_test` and run `node --test tests/editorial-media.test.cjs`. Browser fixture server `tests/local-editorial-server.cjs --reset` binds loopback port 5007 and targets only that database. Never run the fixture server against production.

## Homepage highlights

See [Homepage Utama / Pendamping](homepage-highlights.md) for the public endpoint, eligibility, response and local regression tests. No migration is needed.
