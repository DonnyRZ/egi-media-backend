ALTER TABLE notifications ADD COLUMN action_url text;
ALTER TABLE cms_curation_drafts ADD COLUMN published_revision integer NOT NULL DEFAULT 0;
UPDATE cms_curation_drafts SET published_revision=revision WHERE published IS NOT NULL;

CREATE TABLE cms_curation_author_drafts (
 page_key text NOT NULL REFERENCES cms_curation_drafts(page_key) ON DELETE CASCADE,
 author_id uuid NOT NULL REFERENCES users(id),
 revision integer NOT NULL CHECK(revision>0),
 base_published_revision integer NOT NULL CHECK(base_published_revision>=0),
 base_media_version integer,
 slots jsonb NOT NULL CHECK(jsonb_typeof(slots)='object'),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(page_key,author_id)
);
-- Preserve existing writer drafts while moving them out of the shared lead workspace.
INSERT INTO cms_curation_author_drafts(page_key,author_id,revision,base_published_revision,base_media_version,slots)
 SELECT d.page_key,d.updated_by,1,d.published_revision,d.base_media_version,d.draft
 FROM cms_curation_drafts d JOIN users u ON u.id=d.updated_by
 WHERE d.draft IS NOT NULL AND u.role::text='author';
UPDATE cms_curation_drafts d SET draft=NULL,base_media_version=NULL,revision=revision+1
 WHERE EXISTS(SELECT 1 FROM cms_curation_author_drafts a WHERE a.page_key=d.page_key AND a.author_id=d.updated_by);

CREATE TABLE cms_curation_submissions (
 id uuid PRIMARY KEY,
 client_request_id uuid NOT NULL,
 page_key text NOT NULL REFERENCES cms_curation_drafts(page_key),
 requested_by uuid NOT NULL REFERENCES users(id),
 slots jsonb NOT NULL CHECK(jsonb_typeof(slots)='object'),
 base_published_revision integer NOT NULL,
 base_published_slots jsonb,
 base_media_version integer,
 draft_revision integer NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','revision','superseded')),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=2000),
 reviewed_by uuid REFERENCES users(id),
 review_note text CHECK(length(review_note)<=3000),
 created_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz,
 UNIQUE(requested_by,client_request_id)
);
CREATE UNIQUE INDEX cms_curation_one_pending_author_page ON cms_curation_submissions(page_key,requested_by) WHERE status='pending';
CREATE INDEX cms_curation_pending_queue ON cms_curation_submissions(created_at DESC,id) WHERE status='pending';
CREATE INDEX cms_curation_author_history ON cms_curation_submissions(requested_by,page_key,created_at DESC);

CREATE FUNCTION guard_cms_editorial_actor(actor uuid, claimed text, lead_only boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual text;
BEGIN
 SELECT role::text INTO actual FROM users WHERE id=actor AND deleted_at IS NULL FOR SHARE;
 IF actual IS NULL OR actual<>claimed OR actual NOT IN ('author','editor_in_chief','superadmin')
    OR (lead_only AND actual='author') THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Akses editorial Anda telah berubah. Muat ulang sesi.';
 END IF;
END $$;

CREATE FUNCTION guard_cms_author_draft(page text, actor uuid, claimed text, expected integer, base integer)
 RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual integer; published_version integer;
BEGIN
 PERFORM guard_cms_editorial_actor(actor,claimed,false);
 IF claimed<>'author' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Draf ini khusus Penulis.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(page||':'||actor::text,0));
 INSERT INTO cms_curation_drafts(page_key,category_id)
  VALUES(page,CASE WHEN page='home' THEN NULL ELSE page::uuid END) ON CONFLICT DO NOTHING;
 SELECT published_revision INTO published_version FROM cms_curation_drafts WHERE page_key=page FOR SHARE;
 IF published_version IS DISTINCT FROM base THEN
  RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Susunan situs sudah berubah. Tinjau versi terbaru sebelum mengajukan.';
 END IF;
 SELECT revision INTO actual FROM cms_curation_author_drafts WHERE page_key=page AND author_id=actor FOR UPDATE;
 IF coalesce(actual,0)<>expected THEN
  RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Draf pribadi sudah berubah. Muat ulang sebelum menyimpan.';
 END IF;
END $$;

CREATE FUNCTION guard_cms_curation_publisher(actor uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual text;
BEGIN
 SELECT role::text INTO actual FROM users WHERE id=actor AND deleted_at IS NULL FOR SHARE;
 IF actual IS NULL OR actual NOT IN ('editor_in_chief','superadmin') THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Penerbitan hanya dilakukan Pemimpin Redaksi dan Super Admin.';
 END IF;
END $$;
