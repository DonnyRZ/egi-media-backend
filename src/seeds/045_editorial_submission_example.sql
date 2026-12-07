-- Demonstration only: QA accounts are created by the isolated end-to-end setup.
-- Always roll this transaction back; production releases do not run seeds.
BEGIN;
INSERT INTO cms_curation_submissions(id,client_request_id,page_key,requested_by,slots,
 base_published_revision,base_published_slots,base_media_version,draft_revision,status,note)
 SELECT gen_random_uuid(),gen_random_uuid(),d.page_key,u.id,
  coalesce(d.published,'{"hero":[],"trending":[],"featuredVideo":[],"videos":[]}'::jsonb),
  d.published_revision,d.published,NULL,1,'revision','Contoh pengajuan kurasi untuk pengujian.'
 FROM cms_curation_drafts d CROSS JOIN users u
 WHERE d.page_key='home' AND u.full_name='QA Editorial Submission Writer' AND u.deleted_at IS NULL
 LIMIT 1;
ROLLBACK;
