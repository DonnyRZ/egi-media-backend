CREATE OR REPLACE FUNCTION guard_cms_content_write(kind text, content_id uuid, actor uuid, claimed_role text, expected integer DEFAULT NULL, creating boolean DEFAULT false, requested_status text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE live_role text; owner_id uuid; version_id integer; current_status text; approval integer;
BEGIN
 SELECT role::text INTO live_role FROM users WHERE id=actor AND deleted_at IS NULL FOR SHARE;
 IF live_role IS NULL OR live_role<>claimed_role OR live_role NOT IN ('superadmin','editor_in_chief','author') THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Akses editorial Anda telah berubah. Muat ulang sesi.';
 END IF;
 IF live_role='author' AND requested_status IN ('published','scheduled') THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Penerbitan hanya dilakukan Pemimpin Redaksi dan Super Admin.';
 END IF;
 IF creating THEN RETURN; END IF;
 IF kind='article' THEN
  SELECT author_id,editorial_version,status::text,approved_version INTO owner_id,version_id,current_status,approval FROM articles WHERE id=content_id AND deleted_at IS NULL FOR UPDATE;
 ELSIF kind='video' THEN
  SELECT author_id,editorial_version,status::text,approved_version INTO owner_id,version_id,current_status,approval FROM youtube_videos WHERE id=content_id FOR UPDATE;
 ELSE RAISE EXCEPTION 'Unknown editorial resource'; END IF;
 IF version_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Konten tidak ditemukan.'; END IF;
 IF live_role='author' AND owner_id IS DISTINCT FROM actor THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Penulis hanya dapat mengubah kontennya sendiri.';
 END IF;
 IF live_role='author' AND requested_status IN ('published','scheduled')  THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Penerbitan hanya dilakukan Pemimpin Redaksi dan Super Admin.';
 END IF;
 IF expected IS NOT NULL AND expected<>version_id THEN
  RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Konten sudah berubah. Muat versi terbaru sebelum melanjutkan.';
 END IF;
END $$;

-- Delivery is committed with the content transition, so both lead roles receive it.
CREATE FUNCTION deliver_editorial_content_notification() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE kind text; label text; owner_name text; headline text; body text; destination text;
BEGIN
 kind:=CASE WHEN TG_TABLE_NAME='articles' THEN 'article' ELSE 'video' END;
 label:=CASE WHEN kind='article' THEN 'Artikel' ELSE 'Video' END;
 SELECT full_name INTO owner_name FROM users WHERE id=NEW.author_id;
 IF NEW.status::text='review' AND (TG_OP='INSERT' OR OLD.status::text IS DISTINCT FROM 'review') THEN
  INSERT INTO notifications(id,user_id,title,message,channel,status,sent_at,created_at,action_url)
   SELECT gen_random_uuid(),u.id,label||' menunggu peninjauan',
    coalesce(owner_name,'Penulis')||' mengajukan '||lower(label)||': '||NEW.title,
    'in_app','sent',now(),now(),'/cms/pengajuan?kind='||kind||'&id='||NEW.id::text
   FROM users u WHERE u.role::text IN ('editor_in_chief','superadmin') AND u.deleted_at IS NULL;
 ELSIF TG_OP='UPDATE' AND NEW.status::text='published' AND OLD.status::text IS DISTINCT FROM 'published' THEN
  headline:=label||' Anda telah diterbitkan';
  IF kind='article' THEN
   IF NEW.translation_status::text IS DISTINCT FROM 'ready' THEN headline:='Penerbitan artikel Anda sedang diproses'; END IF;
  END IF;
  body:=NEW.title;
 ELSIF TG_OP='UPDATE' AND OLD.status::text IN ('review','approved') AND NEW.status::text='draft' THEN
  headline:='Pengajuan '||lower(label)||' kembali ke draf';
  body:=NEW.title||CASE WHEN coalesce(NEW.review_note,'')<>'' THEN '. Catatan: '||NEW.review_note ELSE '' END;
 END IF;
 IF headline IS NOT NULL THEN
  destination:=CASE WHEN kind='article' THEN '/cms/articles/'||NEW.id::text ELSE '/cms/videos' END;
  INSERT INTO notifications(id,user_id,title,message,channel,status,sent_at,created_at,action_url)
   SELECT gen_random_uuid(),u.id,headline,body,'in_app','sent',now(),now(),destination
   FROM users u WHERE u.id=NEW.author_id AND u.deleted_at IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER article_editorial_notifications AFTER INSERT OR UPDATE OF status ON articles
 FOR EACH ROW EXECUTE FUNCTION deliver_editorial_content_notification();
CREATE TRIGGER video_editorial_notifications AFTER INSERT OR UPDATE OF status ON youtube_videos
 FOR EACH ROW EXECUTE FUNCTION deliver_editorial_content_notification();

