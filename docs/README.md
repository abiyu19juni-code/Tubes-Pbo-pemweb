# Dokumen Persiapan Backend ELMA

Empat dokumen ini menjadi acuan saat membuat backend **PHP (Laravel 13) + MariaDB** di folder [`backend/`](../backend/README.md) untuk menggantikan penyimpanan `localStorage` di frontend (sekarang terpusat di `assets/js/core/penyimpanan.js`).

| Dokumen | Isi | Dipakai untuk |
|---|---|---|
| [aturan-bisnis.md](aturan-bisnis.md) | Semua aturan validasi, hak akses, dan akibat setiap aksi, diberi kode (`U1`, `T3`, …) | Daftar periksa saat menulis setiap endpoint |
| [skema-database.sql](skema-database.sql) | 25 tabel MySQL 8 / MariaDB lengkap dengan kunci asing, perilaku hapus, dan constraint | Dijalankan sekali untuk membuat database |
| [diagram-kelas.md](diagram-kelas.md) | Diagram kelas UML (Mermaid) dan letak empat pilar OOP | Rancangan kode PHP dan bahan laporan PBO |
| [api-endpoint.md](api-endpoint.md) | Endpoint REST per fitur: metode, path, peran, dan lingkup data | Kontrak antara frontend dan backend |

## Kenapa 25 tabel, bukan 15?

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

Nama kolom yang berubah: `n` → `nama`, `u` → `username`, `p` → `password_hash` (**di-hash**, bukan disalin), `r` → `peran`, `nis` → `nis_nip`, `tmp`/`tgl` → `tempat_lahir`/`tanggal_lahir`, `hub` → `hubungan`, `minta` → `minta_reset_at`, `first`/`last` → `login_pertama`/`login_terakhir`, `classes[].nama` → `mapel.nama_kelas`, `tugas[].desk` → `deskripsi`, `tugas[].max` → `nilai_maks`, `kumpul[].waktu` → `dikumpulkan_at`, `kumpul[].st` → `status`, `kumpul[].fb` → `umpan_balik`, `presensi[].slot` → `jadwal_id`, `kuis[].buka`/`tutup` → `dibuka`/`ditutup`, `notif[].to`/`ke`/`k`/`baca` → `penerima_id`/`tujuan`/`mapel_id`/`dibaca`.

Berkas yang sekarang disimpan di IndexedDB browser (`lms_files`) pindah ke folder server; tabelnya hanya menyimpan path (`berkas_path`, `lampiran_path`, `foto_path`).

## Migrasi data lama

Ekspor JSON dari halaman **Kelola Data** sudah memuat semua data. Skrip impor PHP cukup membaca berkas itu, lalu:

1. Menjalankan validasi yang sama dengan `validasiCadangan()` ([B5]).
2. Meng-hash setiap password dengan `password_hash()`.
3. Memecah setiap daftar ke tabel relasinya seperti tabel di atas, dalam **satu transaksi**.

Berkas di IndexedDB tidak ikut di dalam JSON, jadi harus diunggah ulang.
