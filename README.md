# ELMA — LMS Sekolah

ELMA adalah sistem manajemen pembelajaran (LMS) untuk sekolah dengan empat peran:

| Peran | Yang bisa dilakukan |
|---|---|
| Admin | Kelola akun, rombel, mata pelajaran, jadwal, semester aktif, pengumuman sekolah, rapor, dan cadangan data |
| Guru | Materi, tugas dan penilaian, kuis bertimer, presensi, forum kelas, serta catatan rapor sebagai wali kelas |
| Siswa | Membuka materi, mengumpulkan tugas, mengerjakan kuis, melihat nilai, presensi, dan rapor |
| Orang tua | Memantau tugas, nilai, presensi, kuis, dan rapor anaknya |

Frontend berupa HTML, CSS, dan JavaScript biasa di folder utama. Backend memakai **PHP 8.4.1+ dengan Laravel 13** dan
**MariaDB**. Laravel menyajikan halaman sekaligus API-nya, jadi cukup satu server.

## Kebutuhan

- **PHP 8.4.1 atau lebih baru** sesuai versi dependensi di `backend/composer.lock`, dengan ekstensi `pdo_mysql`, `mbstring`,
  `fileinfo`, `openssl`, dan `zip`. Tes SQLite juga memakai `pdo_sqlite`.
- **Composer**
- **MariaDB 10.6 atau lebih baru** (misalnya dari XAMPP)
- Opsional untuk pengujian browser: **Node.js** dan **Google Chrome**

## Menjalankan aplikasi

Perintah di bawah memakai PowerShell di Windows.

### 1. Nyalakan MariaDB dan buat database

Nyalakan MySQL/MariaDB dari XAMPP Control Panel. Jangan nyalakan layanan MySQL lain (misalnya `MySQL80`) bersamaan,
karena keduanya memakai port 3306.

Buat database `elma`. Sesuaikan lokasi `mariadb.exe` dengan folder XAMPP Anda:

```powershell
C:\xampp\mysql\bin\mariadb.exe -u root -e "CREATE DATABASE IF NOT EXISTS elma CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
```

### 2. Pasang dependensi dan siapkan konfigurasi

```powershell
cd backend
composer install
Copy-Item .env.example .env
php artisan key:generate
```

Pengaturan bawaan `.env` memakai MariaDB di `127.0.0.1:3306`, database `elma`, pengguna `root` tanpa password. Ubah
`DB_USERNAME` dan `DB_PASSWORD` di `.env` bila MariaDB Anda memakai password.

### 3. Buat tabel dan isi data awal

```powershell
php artisan migrate
```

Lalu pilih salah satu:

- **Data kosong** (hanya akun admin dan semester aktif):
  ```powershell
  php artisan db:seed
  ```
- **Data contoh** (akun keempat peran beserta mata pelajaran dan tugas):
  ```powershell
  php artisan elma:impor-cadangan tests/Fixtures/cadangan-lama-tugas.json
  ```

Data contoh hanya bisa dimuat ke database yang masih kosong. Jangan jalankan keduanya pada database yang sama.

### 4. Jalankan server

```powershell
php -d upload_max_filesize=10M -d post_max_size=12M artisan serve --host=127.0.0.1
```

Opsi `-d` menaikkan batas unggah PHP agar lampiran sampai 10 MB bisa diunggah. Buka <http://127.0.0.1:8000/> di browser.

### Akun untuk masuk

| Data awal | Username | Password | Peran |
|---|---|---|---|
| Data kosong (`db:seed`) | `admin` | `admin123` | Admin |
| Data contoh | `adminuji` | `Sandi-Uji-2026` | Admin |
| Data contoh | `gurusari`, `gurubudi` | `Sandi-Uji-2026` | Guru |
| Data contoh | `dina`, `raka` | `Sandi-Uji-2026` | Siswa |
| Data contoh | `ortudina`, `orturaka` | `Sandi-Uji-2026` | Orang tua |

Ganti password admin di halaman **Profil** setelah masuk pertama kali. Akun data contoh hanya untuk mencoba aplikasi.

Untuk menjalankan aplikasi lagi di lain waktu, cukup nyalakan MariaDB lalu ulangi langkah 4 dari folder `backend`.

## Pengujian

Tes backend (Laravel) memakai SQLite di memori, jadi tidak perlu MariaDB:

```powershell
cd backend
php artisan test
```

Dua tes khusus constraint database dilewati di SQLite. Untuk menjalankan semua tes di MariaDB, buat database
`elma_uji` lalu jalankan:

```powershell
$env:DB_CONNECTION = 'mariadb'; $env:DB_DATABASE = 'elma_uji'; php artisan test
```

Tes browser (Playwright) dijalankan dari folder utama. Skrip di bawah membuat database dan server sementara, menjalankan
tes Laravel dan Playwright di Chrome, lalu membersihkan data uji. Sesuaikan `-MariaDbBin` dengan folder XAMPP Anda:

```powershell
npm install
.\backend\tests\Browser\uji-integrasi-windows.ps1 -MariaDbBin 'C:\xampp\mysql\bin'
```

Untuk menguji tampilan statis pada Chrome desktop dan emulasi HP, jalankan dari folder utama. Jika Chromium Playwright
belum terpasang dan Chrome sudah tersedia, set `$env:ELMA_CHROME_CHANNEL = 'chrome'` sebelum menjalankan tes.

```powershell
npm ci
npx playwright install chromium
npm test
```

Workflow [Cek ELMA](.github/workflows/cek-elma.yml) menjalankan PHPUnit di SQLite dan MariaDB, Laravel Pint, Prettier, dan
Playwright mode statis pada pull request serta push ke `main`. Gunakan skrip integrasi di atas untuk menguji alur browser
dengan sesi Laravel dan MariaDB, pemulihan cadangan, serta constraint dan trigger presensi.
Tambahkan `-BrowserSpecs laravel-laporan.spec.js` untuk membatasi tes browser integrasi ke satu modul.

## Membuka laporan semester arsip

Di halaman **Laporan**, pilih semester lalu pilih **Per kelas & mapel** atau **Per siswa**. Pilihan kelas, nilai, serta
ekspor CSV mengikuti semester tersebut. Riwayat tugas siswa yang pindah kelas dapat dibaca melalui **Per siswa**.
Orang tua melihat hasil anak yang ditautkan ke akunnya. Guru melihat mapel yang ia ampu.

## Cadangan dan pemulihan data

Admin dapat mengunduh cadangan lengkap dari halaman **Kelola Data**. Untuk memulihkannya ke database yang masih kosong:

```powershell
cd backend
php artisan migrate
php artisan elma:impor-cadangan path\ke\elma-cadangan.json
```

Uji pemulihan di database terpisah sebelum dipakai untuk pemulihan sekolah. Bandingkan jumlah akun dan jawaban,
periksa satu rapor dari semester arsip, lalu buka lampiran tugas dari hasil pemulihan. Simpan cadangan serta konfigurasi
aplikasi secara terpisah dan berikan akses hanya kepada pengelola yang berwenang.

## Konfigurasi server sekolah

- Arahkan document root ke `backend/public` dengan HTTPS. Folder utama repo, `backend/.env`, dan lampiran privat
  harus berada di luar document root.
- Gunakan `APP_ENV=production`, `APP_DEBUG=false`, `APP_URL` sesuai alamat HTTPS, dan `SESSION_SECURE_COOKIE=true`.
  Simpan `APP_KEY` di konfigurasi rahasia server dan pertahankan nilainya saat memperbarui aplikasi.
- Gunakan akun database khusus ELMA. Siapkan cadangan sebelum memperbarui skema, lalu jalankan `php artisan migrate --force`.
  Setelah memperbarui konfigurasi, jalankan `php artisan config:cache`.
- Setelah pemasangan, verifikasi login, akses rapor anak oleh orang tua, dan unduhan lampiran sebagai pengguna yang berhak.

## Catatan aktivitas

Setiap permintaan API yang mengubah data, termasuk login yang gagal, dicatat di `backend/storage/logs/aktivitas-*.log`.
Catatan itu berisi akun, peran, aksi, status balasan, dan IP. Isi permintaan seperti password atau nilai tidak ikut
dicatat. Berkas lama dihapus otomatis setelah 90 hari. Ubah lamanya lewat `LOG_AKTIVITAS_DAYS` di `.env`.

## Struktur folder

| Folder | Isi |
|---|---|
| `*.html`, `assets/` | Halaman dan JavaScript frontend |
| `backend/app/Models` | Kelas domain: `Pengguna` (abstrak) dan turunannya `Admin`, `Guru`, `Siswa`, `OrangTua`, serta `NilaiJawaban`, `Sandi`, `Tautan`, `Akun` |
| `backend/app/Services` | Logika bisnis per fitur dan antarmuka `PenyimpananLampiran` |
| `backend/app/Http/Controllers` | Endpoint API |
| `backend/database/migrations` | Skema 25 tabel beserta constraint |
| `backend/tests` | Tes Laravel |
| `tests/` | Tes Playwright |
| `docs/` | Aturan bisnis, kontrak API, skema SQL, dan diagram kelas |

## Penerapan OOP

- **Abstraksi dan pewarisan:** `Pengguna` adalah kelas abstrak. `Admin`, `Guru`, `Siswa`, dan `OrangTua` mewarisinya.
- **Polimorfisme:** tiap peran menjawab sendiri `siswaDipantau()` (siswa: dirinya, orang tua: anaknya) dan
  `batasiMapel()` (admin: semua, guru: mapel yang diampu, siswa dan orang tua: mapel yang diikuti), serta metode akses
  seperti `bolehKelolaTugas()`. Controller cukup memanggil `Pengguna::dari($akun)` tanpa memeriksa peran satu per satu.
  `bolehLihatHasil()` adalah metode `final` di kelas abstrak yang memakai `siswaDipantau()` milik turunannya.
- **Enkapsulasi:** `NilaiJawaban`, `Sandi`, dan `Tautan` menjaga aturan datanya sendiri, misalnya nilai harus di antara
  0 dan nilai maksimal, password 8 karakter sampai 72 byte, dan tautan harus `http` atau `https`.
- **Antarmuka:** `PenyimpananLampiran` memisahkan logika berkas dari tempat penyimpanannya, dengan implementasi
  `PenyimpananLampiranLokal`.

## Dokumentasi lain

- [Aturan bisnis](docs/aturan-bisnis.md): aturan validasi dan hak akses
- [Kontrak API](docs/api-endpoint.md): daftar endpoint dan bentuk JSON
- [Skema database](docs/skema-database.sql)
- [Diagram kelas](docs/diagram-kelas.md)

## Masalah umum

- **Server tidak bisa terhubung ke database.** Pastikan MariaDB menyala, database `elma` sudah dibuat, dan isi `DB_*` di
  `backend/.env` sesuai.
- **Port 3306 sudah dipakai.** Matikan layanan MySQL lain dari `services.msc`, lalu nyalakan MariaDB lagi.
- **Lampiran gagal diunggah.** Jalankan server dengan opsi `-d upload_max_filesize=10M -d post_max_size=12M` seperti pada
  langkah 4.
- **Pesan "Sesi Anda sudah berakhir".** Sesi habis atau password akun diganti. Masuk lagi.
