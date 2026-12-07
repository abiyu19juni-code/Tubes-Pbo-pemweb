# Dokumentasi Backend ELMA

Empat dokumen ini menjelaskan backend **PHP (Laravel 13) + MariaDB** di folder [`backend/`](../backend). Backend ini menggantikan penyimpanan `localStorage` yang dipakai prototipe frontend. Cara menjalankan aplikasi ada di [README utama](../README.md).

| Dokumen | Isi | Dipakai untuk |
|---|---|---|
| [aturan-bisnis.md](aturan-bisnis.md) | Semua aturan validasi, hak akses, dan akibat setiap aksi, diberi kode (`U1`, `T3`, …) | Daftar periksa saat menulis setiap endpoint |
| [skema-database.sql](skema-database.sql) | 25 tabel MySQL 8 / MariaDB lengkap dengan kunci asing, perilaku hapus, dan constraint | Acuan skema; database dibuat lewat `php artisan migrate` |
| [diagram-kelas.md](diagram-kelas.md) | Diagram kelas UML (Mermaid) dan letak empat pilar OOP | Struktur kode PHP dan bahan laporan PBO |
| [api-endpoint.md](api-endpoint.md) | Endpoint REST per fitur: metode, path, peran, dan lingkup data | Kontrak antara frontend dan backend |

## Kenapa 25 tabel, bukan 15?

Selain 25 tabel ini, migrasi Laravel membuat tabel bawaan framework (`sessions`, `cache`, `jobs`, dan sejenisnya).

Data di frontend menyimpan **daftar di dalam objek**. Di database relasional, setiap daftar seperti itu menjadi tabel tersendiri:

| Data `localStorage` | Tabel MySQL |
|---|---|
| `set` | `pengaturan` |
| `users` | `pengguna` |
| `users[].anak[]` | `orang_tua_anak` |
| `rombel` | `rombel` |
| `rombel[].members[]`, `rombel[].anggotaSemester{sem: []}` | `rombel_anggota` (per semester) |
| `rombel[].waliSemester{sem: {id, nama}}` | `rombel_wali_semester` |
| `classes` | `mapel` |
| `classes[].members[]` | `mapel_anggota` |
| `jadwal` | `jadwal` |
| `materi` | `materi` |
| `materi[].lihat[]`, `materi[].done[]` | `materi_progres` |
| `tugas` | `tugas` |
| `kumpul` | `jawaban` |
| `kumpul[].kom[]` | `komentar_jawaban` |
| `kuis` | `kuis` |
| `kuis[].soal[]` | `kuis_soal` |
| `kuisJ` | `kuis_percobaan` |
| `kuisJ[].jawab[]` | `kuis_jawaban` |
| `presensi` | `presensi_pertemuan` |
| `presensi[].data{}`, `presensi[].ket{}` | `presensi_siswa` |
| `forum` | `forum_post` |
| `forum[].balas[]` | `forum_balasan` |
| `pengumuman` | `pengumuman_sekolah` |
| `notif` | `notifikasi` |
| `catatan` | `catatan_wali` |

Padanan kolom lama dan baru: `n` → `nama`, `u` → `username`, `p` → `password_hash` (disimpan sebagai hash), `r` → `peran`, `nis` → `nis_nip`, `tmp`/`tgl` → `tempat_lahir`/`tanggal_lahir`, `hub` → `hubungan`, `minta` → `minta_reset_at`, `first`/`last` → `login_pertama`/`login_terakhir`, `classes[].nama` → `mapel.nama_kelas`, `tugas[].desk` → `deskripsi`, `tugas[].max` → `nilai_maks`, `kumpul[].waktu` → `dikumpulkan_at`, `kumpul[].st` → `status`, `kumpul[].fb` → `umpan_balik`, `presensi[].slot` → `slot_asal`, `kuis[].buka`/`tutup` → `dibuka`/`ditutup`, `notif[].to`/`ke`/`k`/`baca` → `penerima_id`/`tujuan`/`mapel_id`/`dibaca`.

Berkas yang sekarang disimpan di IndexedDB browser (`lms_files`) pindah ke folder server; tabelnya hanya menyimpan path (`berkas_path`, `lampiran_path`, `foto_path`).

## Migrasi data lama

**Unduh cadangan lengkap** dari Kelola Data menghasilkan paket `elma-cadangan` versi 1 dengan `data` dan `berkas`. Cadangan
JSON lama berisi data saja. Importir Laravel menerima kedua bentuk, memvalidasi relasi serta jenis dan ukuran berkas,
dan melaporkan lampiran yang hilang. Kunci berkas materi, tugas, dan pengumpulan memakai `fileId` jika tersedia atau `id`
untuk data lama. Cara menjalankannya ada di [README utama](../README.md).

1. Jalankan validasi relasi, nilai, dan periode sesuai `validasiCadangan()` ([B5]). Untuk presensi lama, gunakan slot yang
   tersimpan atau jadwal pertama yang cocok jika slot belum dicatat. Isi `jadwal_id` hanya jika jadwal itu masih ada dan
   cocok dengan mapel. Simpan jam asli jika diketahui. Gunakan `NULL` untuk jam arsip yang tidak dapat dipulihkan.
2. Hash password dari cadangan prototipe sebelum menyimpan akun. Jika sumber berupa ekspor Laravel tanpa kredensial, siapkan
   reset password bagi akun yang diimpor. Hindari membuat password bawaan yang sama bagi semua akun.
3. Tulis berkas ke lokasi sementara, lalu simpan referensi dan data relasional dalam **satu transaksi**. Bersihkan berkas
   sementara jika gagal. Setelah transaksi berhasil, laporkan jumlah data dan berkas yang dipulihkan.
