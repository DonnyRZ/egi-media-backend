-- Keep content/history, while account-owned settings and credentials are removed.
CREATE TABLE user_deletion_fk_baseline (
 table_name text NOT NULL,column_name text NOT NULL,constraint_name text PRIMARY KEY,
 definition text NOT NULL,was_not_null boolean NOT NULL
);
DO $migration$
DECLARE r record; policy text;
BEGIN
 FOR r IN SELECT t.relname table_name,a.attname column_name,a.attnotnull,
   con.conname,pg_get_constraintdef(con.oid) definition,con.condeferrable,con.condeferred,
   con.confupdtype,array_length(con.conkey,1) key_count,n.nspname
  FROM pg_constraint con JOIN pg_class t ON t.oid=con.conrelid
  JOIN pg_namespace n ON n.oid=t.relnamespace
  JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=con.conkey[1]
  WHERE con.contype='f' AND con.confrelid='public.users'::regclass
 LOOP
  IF r.nspname<>'public' OR r.key_count<>1 OR r.confupdtype<>'a' THEN
   RAISE EXCEPTION 'Review unsupported user reference: %.%',r.table_name,r.column_name;
  END IF;
  IF r.table_name=ANY(ARRAY['user_profiles','author_followers','topic_followers',
    'newsletter_subscribers','notifications','password_reset_tokens','saved_articles',
    'saved_columns','user_topic_subscriptions','cms_curation_author_drafts'])
    OR (r.table_name='inbox_notifications' AND r.column_name='recipient_id') THEN policy:='CASCADE';
  ELSIF r.table_name=ANY(ARRAY['articles','youtube_videos','columns','series','column_comments',
    'audit_logs','article_views','article_shares','column_views','column_shares',
    'article_translation_jobs','column_translation_jobs','category_translation_jobs',
    'cms_curation_drafts','cms_curation_submissions','notification_logs','user_subscriptions'])
    OR (r.table_name='inbox_notifications' AND r.column_name='sender_id') THEN policy:='SET NULL';
  ELSE RAISE EXCEPTION 'Review user deletion policy for %.%',r.table_name,r.column_name;
  END IF;
  INSERT INTO user_deletion_fk_baseline VALUES(r.table_name,r.column_name,r.conname,r.definition,r.attnotnull);
  EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I',r.table_name,r.conname);
  IF policy='SET NULL' AND r.attnotnull THEN
   EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I DROP NOT NULL',r.table_name,r.column_name);
  END IF;
  EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.users(id) ON DELETE %s%s',
   r.table_name,r.conname,r.column_name,policy,
   CASE WHEN r.condeferrable THEN ' DEFERRABLE INITIALLY '||CASE WHEN r.condeferred THEN 'DEFERRED' ELSE 'IMMEDIATE' END ELSE '' END);
 END LOOP;
END $migration$;
