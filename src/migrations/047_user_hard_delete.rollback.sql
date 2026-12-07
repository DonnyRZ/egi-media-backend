-- This restores schema policy, never recreates permanently deleted accounts.
DO $rollback$
DECLARE r record; missing boolean;
BEGIN
 FOR r IN SELECT DISTINCT table_name,column_name FROM user_deletion_fk_baseline WHERE was_not_null LOOP
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM public.%I WHERE %I IS NULL)',r.table_name,r.column_name) INTO missing;
  IF missing THEN RAISE EXCEPTION 'Reassign retained %.% before schema rollback',r.table_name,r.column_name; END IF;
 END LOOP;
 FOR r IN SELECT * FROM user_deletion_fk_baseline LOOP
  EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I',r.table_name,r.constraint_name);
  IF r.was_not_null THEN EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I SET NOT NULL',r.table_name,r.column_name); END IF;
  EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I %s',r.table_name,r.constraint_name,r.definition);
 END LOOP;
END $rollback$;
DROP TABLE user_deletion_fk_baseline;
