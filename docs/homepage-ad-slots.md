# Fixed advertisement contract

The current source of dimensions and labels is `src/config/ad-profiles.json`. The frontend synchronizes this contract before its build. Older square-content and 970×250 recommendations describe historical layouts.

| Placement | Dimensions | Rendered scope |
| --- | --- | --- |
| LEADERBOARD | 1983×264 | Homepage and each media |
| HERO_BELOW | 1920×1080 | Homepage and each media |
| IN_FEED | 1080×1440 | Homepage |
| LATEST_VIDEOS | 1080×1620 | Homepage |
| MEDIA_VIRAL | 1920×1080 | Each media |

The CMS exposes four homepage positions and three positions per enabled media. Retained category IN_FEED and legacy Sidebar rows are not rendered in that inventory. Placements and page structure remain fixed; an editor changes each campaign's material, target and active state. Category scope requires `category_id` and remains independent from the homepage and other media.

`GET /api/v1/ads`, `GET/PUT /api/v1/ads/:id` require superadmin. List, detail and update rows include `scope`, `category_id` and nullable `image_width`, `image_height`, `image_receipt`. Empty image/target values are accepted when inactive. An active campaign requires both. PUT cannot change the placement. Public `/api/v1/ads/active` accepts placement/scope/category filters and omits receipts.

`POST /api/v1/uploads?purpose=ad&placement=<key>` is superadmin-only and accepts PNG, JPEG, WebP or AVIF up to 5 MiB. Metadata inspection accounts for JPEG EXIF orientation. The maximum relative ratio deviation is 0.005 and the pixel limit is 40 million. Sharp then decodes the image, including animation pages, before storage or signing; a plausible header with truncated pixel data is rejected. Validation does not re-encode the stored file. The response adds `width`, `height`, `image_receipt` to `{url}`.

A new image requires a valid HMAC receipt bound to its URL and dimensions. The signing domain remains `egi-ad-image`, with the existing configured access-token signing secret. Existing unchanged legacy material remains editable, retaining its original dimensions. Replacing it follows the current profile. Uploads without `purpose=ad` retain their existing behavior. Click/impression counters remain per ad ID.

Migrations 034/035 introduced the original homepage slots; 036 added category scope, and 040 added the native Viral media slot while retaining old records. These fixes need no migration. The backend dependency lock includes the image decoder.

Regression: `node --test tests/homepage-ads.test.cjs tests/upload.test.cjs`. Tests use real HTTP handlers, isolated PGlite, complete encoded image fixtures, truncated inputs, all supported formats and scoped update responses. Separate QA browser checks cover all five upload profiles, homepage desktop/mobile and all seven native media layouts, then restore their exact saved campaigns and counters.
