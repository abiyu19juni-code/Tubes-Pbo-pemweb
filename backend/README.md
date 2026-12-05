# Backend ELMA (Laravel 13)

Backend API untuk ELMA. Rancangannya ada di folder [`../docs`](../docs):

| Dokumen | Isi |
|---|---|
| [aturan-bisnis.md](../docs/aturan-bisnis.md) | Aturan validasi dan hak akses (kode seperti `[T3]`, `[K4a]`) |
| [api-endpoint.md](../docs/api-endpoint.md) | 72 endpoint REST + kontrak bentuk JSON frontend ↔ kolom database |
| [skema-database.sql](../docs/skema-database.sql) | 24 tabel MariaDB beserta batasannya (sudah diuji muat di MariaDB 10.11) |

Frontend sudah memisahkan tempat penyimpanan di `assets/js/core/penyimpanan.js`: saat API siap, objek `Penyimpanan`
diganti dengan versi yang memanggil endpoint, memakai daftar perubahan per baris dari `hitungPerubahan()`.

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

## Catatan

- Aktifkan `extension=intl` di `D:\app\php\php.ini` (hapus `;` di depannya). Laravel memakainya untuk format angka,
  misalnya pada `php artisan db:show`.
- Kelas domain dibuat sendiri agar empat pilar OOP terlihat: abstraksi dan pewarisan (`Pengguna` abstrak →
  `Admin`, `Guru`, `Siswa`, `OrangTua`), enkapsulasi (aturan bisnis di dalam kelas domain, bukan di controller),
  dan polimorfisme (hak akses dan menu yang berbeda per peran lewat metode yang sama).
