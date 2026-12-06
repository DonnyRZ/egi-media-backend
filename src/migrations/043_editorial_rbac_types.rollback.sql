-- PostgreSQL cannot remove enum labels safely in place. Keep unused labels on code rollback.
-- Never coerce staff roles or approved content as part of rollback.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM users WHERE role::text='editor_in_chief') OR EXISTS(SELECT 1 FROM articles WHERE status::text='approved') THEN
  RAISE EXCEPTION 'Resolve active editorial roles/approvals before rolling back the RBAC application';
 END IF;
END $$;
