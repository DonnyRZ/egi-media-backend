-- Optional local example only. No article/video choices or public layout changes.
DO $$ BEGIN
  IF current_database() NOT IN ('cms_main_correction','egi_editorial_test') THEN
    RAISE EXCEPTION 'CMS curation example seed is restricted to local test databases';
  END IF;
END $$;
INSERT INTO cms_curation_drafts(page_key) VALUES('home') ON CONFLICT DO NOTHING;
