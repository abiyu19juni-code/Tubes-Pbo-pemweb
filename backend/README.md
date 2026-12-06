# Backend ELMA (Laravel 13)

Backend API untuk ELMA. Rancangannya ada di folder [`../docs`](../docs):

| Dokumen | Isi |
|---|---|
| [aturan-bisnis.md](../docs/aturan-bisnis.md) | Aturan validasi dan hak akses (kode seperti `[T3]`, `[K4a]`) |
| [api-endpoint.md](../docs/api-endpoint.md) | Kontrak endpoint REST dan padanan JSON frontend dengan kolom database |
| [skema-database.sql](../docs/skema-database.sql) | 25 tabel MariaDB beserta batasannya (sudah diuji muat di MariaDB 10.11) |

Laravel juga menyajikan halaman utama ELMA (`/`, `/dashboard.html`, dan seterusnya) dari folder utama repo. Halaman yang dibuka lewat Laravel memakai server: masuk, keluar, lupa password, dan profil (password serta foto) sudah tersambung ke API. Bagian lain dipindahkan bertahap sesuai urutan di [api-endpoint.md](../docs/api-endpoint.md); sampai tersambung, bagian itu menolak penyimpanan dengan pesan, bukan menyimpan ke browser. Halaman HTML yang dibuka tanpa Laravel tetap memakai penyimpanan browser.

Halaman `/integrasi` menggunakan Laravel dan MariaDB untuk sesi, tugas, kuis, presensi, dan rapor. Admin meninjau akun dan mapel serta membaca rapor. Guru membuat dan menilai tugas, mengatur kuis, mengisi presensi dari jadwal, dan menulis catatan sebagai wali kelas. Siswa mengumpulkan tugas dan kuis. Siswa dan orang tua dapat membaca presensi dan rapor sesuai akun masing-masing. Halaman HTML di folder utama masih memakai penyimpanan browser.

## Menjalankan

Gunakan PHP 8.3 atau lebih baru, Composer, dan MariaDB. Di Windows pengembangan ELMA memakai PHP 8.5 dan MariaDB dari XAMPP di `D:\app`.

1. Nyalakan MariaDB dari XAMPP Control Panel (atau `D:\app\mysql_start.bat`). Jangan jalankan layanan MySQL80
   bersamaan karena sama-sama memakai port 3306.
2. Buat database khusus integrasi:
   ```
   D:\app\mysql\bin\mariadb.exe -u root -e "CREATE DATABASE IF NOT EXISTS elma_integrasi CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
   ```
3. Di folder `backend`, jalankan `composer install`. Buat `.env` dari `.env.example` jika belum ada, lalu set `DB_DATABASE=elma_integrasi` dan sesuaikan kredensial MariaDB. Jalankan:
   ```powershell
   php artisan key:generate
   php artisan migrate
   php artisan elma:impor-cadangan tests/Fixtures/cadangan-lama-tugas.json
   php -d upload_max_filesize=10M -d post_max_size=12M artisan serve --host=127.0.0.1
   ```
4. Buka <http://127.0.0.1:8000/> untuk halaman utama, atau <http://127.0.0.1:8000/integrasi>. Akun contoh `adminuji`, `gurusari`, `dina`, dan `ortudina` memakai password `Sandi-Uji-2026`. Pakai akun ini di database contoh saja.

Untuk database baru tanpa cadangan, jalankan `php artisan db:seed`. Seeder membuat semester aktif dan akun `admin` dengan password `admin123` bila belum ada admin. Ganti password itu di halaman Profil setelah masuk pertama.

Untuk memulihkan paket dari menu **Unduh cadangan lengkap**, jalankan `php artisan elma:impor-cadangan path/ke/cadangan.json`. Paket `elma-cadangan` versi 1 memulihkan data dan berkas yang tersedia. Pakai `--lengkap` untuk JSON lama yang berisi data semua modul dan `--alur-tugas` untuk pemulihan parsial dari JSON lama. Importir menerima berkas JSON hingga 64 MB dan hanya berjalan pada database ELMA kosong. Nama lampiran yang hilang tetap dicatat.

## Pengujian

Dari folder utama repo, jalankan skrip ini setelah memasang dependensi PHP dan Node.js serta Chrome. Skrip membuat database dan server lokal sementara, menerapkan migrasi, menguji Laravel, memulihkan cadangan, menjalankan Playwright di Chrome, lalu membersihkan data uji.

```powershell
.\backend\tests\Browser\uji-integrasi-windows.ps1 -MariaDbBin 'D:\app\mysql\bin'
```

Migrasi Laravel membuat 25 tabel ELMA beserta constraint CHECK dari skema (hanya di MariaDB/MySQL). Pada database yang sudah berisi data, migrasi CHECK memeriksa data lebih dulu dan berhenti tanpa memasang apa pun bila ada baris yang melanggar, dengan daftar semua pelanggarannya. Setelah data diperbaiki, jalankan `php artisan migrate` lagi; CHECK yang sudah terpasang dilewati. Tes fitur memakai skema hasil migrasi, termasuk pemulihan cadangan lengkap, tenggat kuis di server, rapor arsip, dan identitas presensi saat jadwal diganti. Skrip Windows juga menguji rollback ketiga migrasi serta skema SQL referensi.

`php artisan test` memakai SQLite, jadi tes constraint (`ConstraintDatabaseTest`) dilewati. Untuk menjalankannya di MariaDB:

```powershell
$env:DB_CONNECTION = 'mariadb'; $env:DB_DATABASE = 'elma_uji'; php artisan test
```

## Catatan

- Aktifkan `extension=intl` di `D:\app\php\php.ini` (hapus `;` di depannya). Laravel memakainya untuk format angka,
  misalnya pada `php artisan db:show`.
- `Pengguna` adalah kelas abstrak. `Admin`, `Guru`, `Siswa`, dan `OrangTua` mewarisi identitasnya dan memberi perilaku berbeda pada metode akses yang sama.
- `NilaiJawaban` mengenakan batas yang sama setiap kali nilai ditetapkan. `PenyimpananLampiran` menyediakan abstraksi penyimpanan privat.
