# Publication-scoped columns

Existing `columns.category_id` identifies the originating EGI publication; this
release requires no schema migration or content seed. New writes require a valid
media ID. Edits that omit the field preserve it; explicit invalid/null assignments
are rejected. Review submission and approval also validate media ownership before
changing status. Existing author/superadmin permissions remain unchanged.

Public list/count and writer workspace list/count accept `category_id`. Public
detail by slug and ID also accept it; a mismatching media returns not found.
Filtering occurs in SQL before LIMIT/OFFSET. Public eligibility requires published
status, ready translations and a finite publication time that has already arrived.
ID is the stable tie-breaker when publication timestamps match.

`GET /api/v1/media/resolve?kind=kolom&key=<slug-or-id>&lang=<id|en|uz>` resolves only
eligible public columns to their originating media, including localized slugs.
Legacy unscoped API requests remain compatible; the public frontend no longer
offers an aggregate feed. No existing columns are reassigned or deleted.

`tests/column-publication.test.cjs` uses isolated in-memory PostgreSQL to cover
media filters beyond a 20-row foreign pool, pagination ties, future/draft content,
localized detail, author workspaces, submission validation and legacy resolution.
