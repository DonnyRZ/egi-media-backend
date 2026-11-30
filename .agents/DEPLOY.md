# Production release

`https://egi-media.com` is production. The former staging hostname redirects to
production. CMS backend: `/var/www/egi-media/cms/backend`, loopback port 5002,
systemd `egi-media-cms-backend`, app-specific Node.js 24 runtime.

The owner requires direct commits and pushes to `main` for EGI Media, without
pull requests (instruction dated 2026-11-30). Fetch first, preserve local work,
and use fast-forward updates without force-pushing. Deploy an exact pushed
`main` commit, recording its SHA and archive checksum; do not pull moving
branches on the VPS.

The staging process in `.agents/DEPLOY.md` is retired. Its workflow requires manual
dispatch and `STAGING_DEPLOY_ENABLED=true`; keep that variable unset for the
production host. Leave old VPS develop polling timers disabled.

Prepare a clean candidate and test with isolated databases. Preserve `.env`,
uploads, accounts, secure cookies, production CORS, private API documentation and
rate limits. Back up CMS data/configuration before the swap and final-sync uploads
while the backend is stopped. Retain previous source directories for rollback.
Ordinary code releases must not run seeds, delete articles or import local data.
Migrations require explicit target checks and backups. Code-only rollback restores
source, not the database. Do not alter Crawl services, its database or Redis queues.
