# Kurasi CMS pada main

Perubahan ini menambah draf kurasi tanpa mengganti kontrak media, video atau iklan main. Basis backend sebelum koreksi: `27e56be6d10f9d94c906e9c465a966dff7d543d5`.

## Database

Tambahkan `042_cms_curation_drafts.sql` setelah migrasi main sampai 041. Tabel baru menyimpan draf, publikasi, revision dan versi media yang menjadi basis draf. Migrasi tidak memperbarui isi artikel, kampanye iklan atau susunan halaman yang sudah ada. Contoh seed lokal berada pada `src/seeds/cms_curation_example.sql`; produksi tidak membutuhkan seed karena pembacaan tanpa record memakai pilihan main yang sudah ada.

Rollback tersedia pada `042_cms_curation_drafts.rollback.sql`. Rollback menghapus data draf/publikasi kurasi baru; slot media yang sudah diterbitkan ke `category_editorial_slots` tetap merupakan data main. Ekspor draf terlebih dahulu jika datanya ingin dipertahankan.

## Endpoint

- GET `/api/v1/curation/:page?lang=id`: hanya pilihan publik yang eligible.
- GET/PUT `/api/v1/cms/curation/:page`: baca/simpan draf, Superadmin.
- POST `/api/v1/cms/curation/:page/preview`: hitung landing main dari draf tanpa menulis.
- POST `/api/v1/cms/curation/:page/publish`: transaksi publikasi + audit + pemeriksaan revision; media juga memeriksa versi main.

Page adalah `home` atau UUID media aktif. Body berisi `revision`, `media_version` dan daftar ID dalam slot tetap. Section baru, duplikasi, artikel belum layak publikasi, lintas media, atau video vertikal pada posisi horizontal ditolak. Metadata media dan navigasi main tidak ditulis dari payload kurasi.

Katalog kecil kini mereservasi artikel Viral agar pengisian Sorotan otomatis tidak menghabiskan pilihan manual tersebut. Urutan dan bentuk section publik tetap sama.

## Pemeriksaan

`tests/curation-migration.test.cjs` memeriksa migrasi/rollback dalam PGlite. `tests/curation-main.test.cjs` memakai API nyata dan menolak semua database selain salinan localhost yang ditentukan. Test memerlukan env `CMS_CURATION_TEST_DATABASE_URL`, `CMS_CURATION_TEST_API_URL`, `CMS_CURATION_TEST_TOKEN`, dan `CMS_CURATION_TEST_AUTHOR_TOKEN`. Fixture dibersihkan setelah tes. Tidak ada kredensial pada source.

Siapkan migrasi backend sebelum memakai UI kurasi baru. Pembaca publik frontend mempertahankan pilihan main apabila endpoint kurasi belum tersedia. Tidak ada perubahan workflow staging atau migrasi produksi yang dijalankan sebagai bagian pemeriksaan lokal ini.
