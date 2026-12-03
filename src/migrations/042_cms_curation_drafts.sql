-- Per-page content selections only. No public layout, ad size or template data.
CREATE TABLE cms_curation_drafts (
  page_key text PRIMARY KEY,
  category_id uuid REFERENCES media_publications(category_id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 0,
  draft jsonb,
  base_media_version integer,
  published jsonb,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  published_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cms_curation_page CHECK ((page_key='home' AND category_id IS NULL) OR page_key=category_id::text)
);
CREATE FUNCTION assert_curation_revision(page text, expected integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual integer;
BEGIN
  INSERT INTO cms_curation_drafts(page_key,category_id)
    VALUES(page,CASE WHEN page='home' THEN NULL ELSE page::uuid END) ON CONFLICT DO NOTHING;
  SELECT revision INTO actual FROM cms_curation_drafts WHERE page_key=page FOR UPDATE;
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Curation revision changed' USING ERRCODE='40001'; END IF;
END $$;
