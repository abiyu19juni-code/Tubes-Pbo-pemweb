# Backend ELMA (Laravel 13)

Backend API untuk ELMA. Rancangannya ada di folder [`../docs`](../docs):

| Dokumen | Isi |
|---|---|
| [aturan-bisnis.md](../docs/aturan-bisnis.md) | Aturan validasi dan hak akses (kode seperti `[T3]`, `[K4a]`) |
| [api-endpoint.md](../docs/api-endpoint.md) | 72 endpoint REST + kontrak bentuk JSON frontend ↔ kolom database |
| [skema-database.sql](../docs/skema-database.sql) | 25 tabel MariaDB beserta batasannya (sudah diuji muat di MariaDB 10.11) |

Frontend sudah memiliki alur konfirmasi simpan di `assets/js/core/data.js`. Saat integrasi, muat sesi dan data halaman
dari Laravel, lalu hubungkan formulir ke endpoint per aksi sesuai kontrak API. Controller memakai autentikasi Laravel,
Policy untuk lingkup akses, Form Request untuk validasi, dan transaksi untuk perubahan data beserta notifikasinya.

## Menjalankan

Kebutuhan: PHP 8.3+ (terpasang 8.5 di `D:\app\php`), Composer, dan MariaDB XAMPP (`D:\app`).

1. Nyalakan MariaDB dari XAMPP Control Panel (atau `D:\app\mysql_start.bat`). Jangan jalankan layanan MySQL80
   bersamaan karena sama-sama memakai port 3306.
2. Buat database (sekali saja):
   ```
   D:\app\mysql\bin\mariadb.exe -u root -e "CREATE DATABASE IF NOT EXISTS elma CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
   ```
3. Di folder `backend`:
   ```
   composer install
   copy .env.example .env
   php artisan key:generate
   php artisan migrate
   php artisan serve
   ```
4. Buka <http://127.0.0.1:8000/up>, harus menjawab 200.

Tes: `php artisan test`.

## Pemeriksaan sebelum menyambungkan frontend

1. Siapkan migrasi Laravel mengikuti skema SQL. Gunakan akun admin yang dibuat oleh seeder dengan password yang di-hash.
2. Uji alur login dan logout untuk admin, guru, siswa, dan orang tua. Pastikan akses diperiksa sampai tingkat data, seperti
   mapel yang diampu, jawaban milik siswa, dan anak yang terhubung ke akun orang tua.
3. Uji penyimpanan dengan dua klien yang membuka versi yang sama. Penyimpanan pertama berhasil dan penyimpanan kedua mendapat `409`.
   Verifikasi bahwa judul, lampiran, dan notifikasi tetap mengikuti perubahan yang diterima server.
4. Jalankan `tests/skema-presensi.sql` pada MariaDB pengujian setelah memuat skema. Fixture di-rollback setelah uji. Uji ulang
   skenario tersebut melalui API setelah endpoint tersedia, termasuk penggantian jadwal dan tautan notifikasi pertemuan lama.

## Catatan

- Aktifkan `extension=intl` di `D:\app\php\php.ini` (hapus `;` di depannya). Laravel memakainya untuk format angka,
  misalnya pada `php artisan db:show`.
- Kelas domain dibuat sendiri agar empat pilar OOP terlihat: abstraksi dan pewarisan (`Pengguna` abstrak →
  `Admin`, `Guru`, `Siswa`, `OrangTua`), enkapsulasi (aturan bisnis di dalam kelas domain, bukan di controller),
  dan polimorfisme (hak akses dan menu yang berbeda per peran lewat metode yang sama).
