DROP TRIGGER IF EXISTS article_editorial_notifications ON articles;
DROP TRIGGER IF EXISTS video_editorial_notifications ON youtube_videos;
DROP FUNCTION IF EXISTS deliver_editorial_content_notification();
CREATE OR REPLACE FUNCTION guard_cms_content_write(kind text, content_id uuid, actor uuid, claimed_role text, expected integer DEFAULT NULL, creating boolean DEFAULT false, requested_status text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE live_role text; owner_id uuid; version_id integer; current_status text; approval integer;
BEGIN
 SELECT role::text INTO live_role FROM users WHERE id=actor AND deleted_at IS NULL FOR SHARE;
 IF live_role IS NULL OR live_role<>claimed_role OR live_role NOT IN ('superadmin','editor_in_chief','author') THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Akses editorial Anda telah berubah. Muat ulang sesi.';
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
 IF live_role='author' AND requested_status IN ('published','scheduled') AND (current_status<>'approved' OR approval IS DISTINCT FROM version_id) THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Versi konten ini belum disetujui Pemimpin Redaksi.';
 END IF;
 IF expected IS NOT NULL AND expected<>version_id THEN
  RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Konten sudah berubah. Muat versi terbaru sebelum melanjutkan.';
 END IF;
END $$;
