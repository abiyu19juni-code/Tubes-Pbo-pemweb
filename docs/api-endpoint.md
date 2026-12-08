# Daftar Endpoint API ELMA

Kontrak API REST yang dijalankan backend Laravel di folder `backend/` (rute di `backend/routes/web.php`). Semua endpoint berada di bawah `/api`, menerima dan mengirim JSON (kecuali unggah berkas: `multipart/form-data`), dan memakai **cookie sesi** (`HttpOnly`, `SameSite=Lax`).

Kode aturan seperti `[T3]` merujuk ke [aturan-bisnis.md](aturan-bisnis.md).

## Ketentuan umum

| Hal | Ketentuan |
|---|---|
| Peran | Kolom **Peran** = siapa yang boleh memanggil. Peran lain → `403`. Belum masuk → `401`. |
| Lingkup data | Kolom **Lingkup** = data apa yang boleh disentuh. Di luar lingkup → `403` (jangan `404`, kecuali Anda sengaja menyembunyikan keberadaan data). |
| Validasi | Isian salah → `422` dengan `{ "galat": "pesan", "kolom": "nama_kolom" }`. Form API mempertahankan isian dan menyorot kolom itu (`sorotKolom`). |
| Data usang | Ubah atau hapus data berversi mengirim `versi` terakhir dari server. Versi berbeda → `409` [B4]; frontend mengambil data terbaru. |
| Semester | `GET` untuk guru/siswa/orang tua otomatis hanya semester aktif [A2]; admin bisa `?tahun=&semester=`. |
| Waktu | Semua waktu ISO 8601. **Waktu "sekarang" selalu dari server** (tenggat, kuis, presensi). |
| CSRF | Ambil token lewat `GET /api/sesi` sebelum permintaan perubahan pertama. Kirim header `X-CSRF-Token`, termasuk saat login. Gunakan token baru setelah sesi diregenerasi. |

Singkatan peran: **A** admin, **G** guru, **S** siswa, **O** orang tua.

### Konfirmasi simpan dan berkas

Setiap aksi UI memanggil endpoint yang sesuai dengan aksinya. Laravel memeriksa peran dan lingkup, memvalidasi input, dan menyimpan perubahan beserta efek terkait seperti notifikasi dalam satu transaksi. Balas `201` untuk pembuatan atau `200` untuk pembaruan dengan data hasil simpan dan `versi` baru setelah transaksi berhasil. Balas `204` setelah penghapusan yang berhasil. Frontend menunggu respons sukses sebelum menampilkan konfirmasi atau menutup formulir. Jika koneksi terputus sebelum respons diterima, muat ulang data untuk memeriksa hasil penyimpanan sebelum membantu pengguna mengulang.

Untuk mengganti lampiran, simpan berkas baru dengan kunci terpisah. Setelah validasi dan pemeriksaan versi, perbarui referensi dalam transaksi database. Hapus berkas baru bila transaksi gagal. Bersihkan berkas sebelumnya setelah transaksi berhasil.

## 1. Sesi dan profil

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| POST | `/api/sesi` | publik | Masuk. Sesi berakhir setelah 30 hari tanpa aktivitas secara bawaan. Boolean opsional `ingat` bernilai `true` memberi cookie terenkripsi untuk memulihkan sesi dalam 30 hari sejak aktivitas terakhir. Catat login pertama/terakhir [U7]. | index |
| GET | `/api/sesi` | publik | Token CSRF; `pengguna: null` sebelum masuk. Setelah masuk, sertakan profil dan semester aktif sesuai lingkup. | semua |
| DELETE | `/api/sesi` | semua | Keluar | semua |
| POST | `/api/lupa-password` | publik | Balasan sama untuk akun yang ada atau tidak [U8]. Batas 5 permintaan per menit per kombinasi username dan IP, dan 30 per menit per IP. Khusus akun nonadmin | index |
| GET | `/api/profil` | semua | Data diri sendiri | profil |
| PUT | `/api/profil/password` | semua | [U9] | profil |
| PUT | `/api/profil/foto` | semua | jpg/png/webp ≤ 2 MB [U10] | profil |
| DELETE | `/api/profil/foto` | semua | — | profil |
| GET | `/api/foto/{id}` | semua | Foto profil dari akun yang dirujuk | semua |

Password baru minimal delapan karakter dan maksimal 72 byte. Batas byte juga diperiksa saat login agar bcrypt memverifikasi seluruh password yang dikirim. Setelah password diganti, oleh pemilik akun atau admin, sesi lain akun itu ditolak dengan `401`. Login dibatasi 10 percobaan per menit untuk tiap pasangan username dan IP, serta 30 percobaan per menit untuk tiap IP.

## 2. Pengguna (admin)

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/pengguna` | A | Daftar akun dan permintaan reset lewat field `minta` | pengguna |
| POST | `/api/pengguna` | A | [U1]–[U6]; simpan `password_hash` | pengguna |
| PUT | `/api/pengguna/{id}` | A | [U1]–[U6], kunci peran guru [U11] | pengguna |
| DELETE | `/api/pengguna/{id}` | A | Guru pengampu ditolak [U12]; data ikut terhapus [U13]; tulisan tetap [U14] | pengguna |
| POST | `/api/pengguna/impor` | A | CSV [U16]–[U18]; balas daftar akun dibuat + baris gagal + peringatan | pengguna |

## 3. Rombel, mata pelajaran, semester

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/rombel?tahun=` | A | — | rombel, jadwal, pengguna |
| POST / PUT | `/api/rombel`, `/api/rombel/{id}` | A | [K1] [K1a] [K2]; sinkron anggota ke mapel semester aktif [K3]; wali lama dikabari | rombel |
| DELETE | `/api/rombel/{id}` | A | Mapel tetap, jadwal terhapus [K9] | rombel |
| POST | `/api/rombel/{id}/mapel` | A | Tambah banyak mapel sekaligus [K4] [K4a] | rombel |
| GET | `/api/mapel?semua=` | A G S | A: semua periode dengan `semua=1`; G: yang diampu; S: yang diikuti. Ruang kelas memilih mapel dari daftar ini | kelas, materi, tugas, … |
| POST / PUT | `/api/mapel`, `/api/mapel/{id}` | A | [K4a] [K5] [K7]; ganti guru dicek bentrok [K6]; guru pengampu baru dikabari | kelas |
| DELETE | `/api/mapel` (body: daftar id) | A | Hapus satu atau banyak beserta isinya [K8] | kelas |
| POST / DELETE | `/api/mapel/{id}/anggota/{siswa}` | A | Daftarkan / keluarkan siswa | kelas |
| POST | `/api/mapel/{id}/anggota/{siswa}/pindah` | A | Ke mapel lain [K10] | kelas |
| GET / PUT | `/api/pengaturan` | GET semua, PUT A | Ganti semester aktif [K11] | data |

## 4. Jadwal

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/jadwal` | semua | A: per rombel (`?rombel=`); G: jadwal mengajarnya; S: rombelnya; O: rombel anak | jadwal, dashboard, presensi |
| POST / PUT | `/api/jadwal`, `/api/jadwal/{id}` | A | [J1]–[J4] | jadwal |
| DELETE | `/api/jadwal/{id}` | A | — | jadwal |

## 5. Materi

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/materi` | A G S O | Materi dalam mapel yang terlihat oleh peran tersebut serta progres yang boleh dilihat | materi, kelas |
| POST / PUT | `/api/materi`, `/api/materi/{id}` | G | Mapel yang diampu; [M1] [B1] [B2]; notifikasi [M3] | materi, tugas |
| DELETE | `/api/materi/{id}` | G | [M4] | materi, tugas |
| GET | `/api/materi/{id}/berkas` | G S | Unduh; S hanya anggota; mencatat "sudah dilihat" untuk S [M2] | materi, kelas |
| PUT | `/api/materi/{id}/dilihat` | S | Catat progres saat siswa membuka materi [M2] | kelas |
| PUT | `/api/materi/{id}/selesai` | S | Hanya bila sudah dilihat [M2]; `{ selesai: true/false }` | kelas |

## 6. Tugas dan jawaban

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/tugas` | G S | G: tugas di mapel yang diampu + jumlah jawaban; S: tugas mapelnya + jawaban dirinya | tugas, dashboard |
| POST / PUT | `/api/tugas`, `/api/tugas/{id}` | G | [T1] [T2] **[T3]** [B1]; notifikasi [T4] | tugas |
| DELETE | `/api/tugas/{id}` | G | [T10] | tugas |
| GET | `/api/tugas/{id}/lampiran` | G S | S hanya anggota | tugas, kelas |
| PUT | `/api/tugas/{id}/jawaban` | S | Kumpul / kumpul ulang: [T5]–[T9]; `terlambat` dihitung server [T7]; `versi` [B4] | tugas, kelas |
| GET | `/api/jawaban/{id}/berkas` | G S O | G: pengampu; S: pemilik; O: orang tua pemilik | penilaian |
| GET / POST | `/api/jawaban/{id}/komentar` | G S | Hanya pengampu dan pemilik jawaban | tugas, penilaian |
| GET | `/api/riwayat` | S O | S: dirinya; O: anak-anaknya (`?anak=`) | riwayat |

## 7. Penilaian

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/tugas/{id}/jawaban` | G | Pengampu [N2]; daftar jawaban + siswa yang belum mengumpulkan | penilaian, kelas |
| GET | `/api/mapel/{id}/jawaban?ringkas=` | A G | Jawaban mapel aktif dalam lingkup akun. `ringkas=1` hanya mengirim field yang diperlukan untuk ringkasan | kelas, beranda |
| PUT | `/api/jawaban/{id}/nilai` | G | [N1] [N2]; `versi`; notifikasi [N3] | penilaian |
| PUT | `/api/tugas/{id}/nilai` | G | Simpan banyak sekaligus [N5]; satu transaksi | penilaian |
| GET | `/api/tugas/{id}/berkas.zip` | G | Unduh semua berkas jawaban | penilaian |

## 8. Kuis

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/kuis` | A G S O | A: semua mapel aktif (untuk laporan); G: mapel yang diampu; S: status dirinya; O: percobaan anak yang sudah selesai. **Tanpa kunci jawaban** untuk S dan O | kuis, tugas, dashboard |
| POST / PUT | `/api/kuis`, `/api/kuis/{id}` | G | [Q1] [Q2]; setelah ada percobaan hanya pengaturan hasil [Q8] [Q9] | kuis |
| DELETE | `/api/kuis/{id}` | G | [Q13] | kuis |
| POST | `/api/kuis/{id}/mulai` | S | [Q3] [Q5]; waktu mulai dari server [Q4]; balas soal teracak **tanpa kunci** [Q11] | tugas, kuis, dashboard |
| PUT | `/api/kuis/{id}/jawaban` | S | Simpan satu pilihan atau beberapa pilihan dalam satu transaksi selama waktu masih ada [Q4] | kuis |
| POST | `/api/kuis/{id}/kumpul` | S | Hitung skor [Q7]; skor hanya dikirim bila `tampilkan_nilai` [A3] | kuis |
| GET | `/api/kuis/{id}/hasil` | S | Skor sesuai [A3]; soal & kunci hanya setelah ditutup dan diizinkan [Q10] | kuis |
| GET | `/api/kuis/{id}/rekap` | G | Skor semua siswa + analisis per soal; CSV | kuis |

Kuis yang habis waktunya ditutup otomatis [Q6]: saat diakses berikutnya (`/mulai`, `/hasil`, `/api/kuis`), atau lewat cron.

Penyimpanan jawaban menyertakan `versi` dan `soal` serta `pilihan`, atau `jawaban` yang memetakan indeks soal ke pilihan. Kirim `null` untuk pilihan yang kosong. Percobaan yang sudah berubah menghasilkan `409`. Waktu pada respons `mulai` membantu frontend menampilkan sisa waktu berdasarkan batas dari server.

## 9. Presensi

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/presensi` | G S O | Data halaman presensi sesuai guru pengampu, siswa, atau anak yang terhubung | presensi |
| GET | `/api/presensi/agenda` | G | Jadwal mengajar semester aktif + mapel yang punya riwayat [P1] | presensi |
| GET | `/api/mapel/{id}/presensi` | G | Pengampu; riwayat pertemuan + rekap per siswa | presensi |
| PUT | `/api/presensi` | G | Simpan satu pertemuan (mapel, jadwal, tanggal) [P2] [P3] [P4]; `versi`; notifikasi alpa [P5] | presensi |
| DELETE | `/api/presensi/{id}` | G | Pengampu | presensi |
| GET | `/api/presensi/siswa/{id}` | S O | S: dirinya; O: anaknya; per mapel + detail pertemuan [P7] | presensi, dashboard |

Permintaan `PUT /api/presensi` mengirim `k` (mapel), `tgl`, `data`, `ket`, dan `topik` bila diisi. Kirim `jadwal` (ID jadwal aktif) untuk mengisi sesi dari agenda, atau `pertemuan` (ID sesi yang tersimpan) saat mengoreksi sesi dari riwayat. Perubahan pada sesi yang sudah ada menyertakan `versi` terakhir. Jika versi belum ada untuk sesi yang ternyata telah tercatat, kembalikan data terbaru dengan `409` agar guru dapat meninjau dan mengoreksinya.

Saat menyimpan presensi, kunci baris mapel dalam transaksi agar dua permintaan untuk mapel yang sama menyelesaikan pencarian sesi secara berurutan. Untuk sesi yang masih punya jadwal, cari dari mapel, tanggal, dan ID jadwal. Jika jadwal dibuat ulang, cari arsip pada mapel dan tanggal yang sama dengan jam mulai dan selesai yang sama, `slot_asal` terisi, dan `jadwal_id` sudah kosong. Kaitkan kembali jadwal baru bila tepat satu arsip cocok, dengan mempertahankan ID pertemuan, slot asal, serta jam asli. Jika beberapa arsip cocok, balas `409` dengan kode `sesi_ambigu` dan ID sesi yang dapat dipilih guru. Jika jadwal sudah tidak ada, hanya pertemuan yang telah dicatat dapat diubah lewat ID pertemuan. Saat mengubah catatan lama, gunakan daftar siswa di pertemuan itu.

## 10. Forum, pengumuman, notifikasi

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/forum` | semua | Pengumuman sekolah sesuai sasaran + postingan mapel yang terlihat; penulis terhapus = "Akun dihapus" [U14] | forum, dashboard |
| POST | `/api/forum` | A G S | A: pengumuman sekolah [F1]; G/S: postingan mapel [F2] | forum |
| DELETE | `/api/forum/{id}` | A G S | [F4] | forum |
| DELETE | `/api/pengumuman/{id}` | A | Hapus pengumuman sekolah [F4] | forum |
| POST | `/api/forum/{id}/balasan` | A G S | [F3]; notifikasi [F5] | forum |
| DELETE | `/api/forum/{id}/balasan/{bid}` | A G S | Pemilik balasan, guru mapel, atau admin | forum |
| GET | `/api/notifikasi` | semua | Milik sendiri | semua (lonceng), notifikasi |
| PUT | `/api/notifikasi/{id}/dibaca`, `/api/notifikasi/dibaca` | semua | Satu / semua milik sendiri | semua |

## 11. Beranda, rapor, laporan

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/beranda` | A | Ringkasan admin. Beranda guru, siswa, dan orang tua mengambil data dari endpoint modul sesuai lingkup akun | dashboard |
| GET | `/api/laporan?tahun=&semester=` | A G O | Laporan satu periode. A mencakup semua mapel, G mapel yang diampu, O data anak yang terhubung | laporan |
| GET | `/api/rapor/pilihan?tahun=&semester=` | A G S O | Daftar periode dan siswa yang boleh dipilih untuk periode tersebut | rapor |
| GET | `/api/rapor?siswa=&tahun=&semester=` | A G S O | A: semua; G: siswa rombel yang ia walikan; S: dirinya; O: anaknya; nilai kuis tersembunyi ditahan [Q12]; rombel semester itu [R3] | rapor |
| PUT | `/api/rapor/catatan` | A G | Wali rombel itu atau admin [R4] | rapor |

Laporan tanpa parameter memakai semester aktif. Untuk membuka arsip, kirim `tahun` (misalnya `2026/2027`) bersama
`semester` (`Ganjil` atau `Genap`). Respons memuat `periode` terpilih, `pilihan` yang tersedia untuk akun, serta koleksi
`mapel`, `pengguna`, `tugas`, `jawaban`, `materi`, `kuis`, dan `percobaan`. Jika periode yang diminta sudah tidak tersedia,
Laporan kembali ke semester aktif. Untuk orang tua, kiriman tugas anak yang pindah kelas tetap tercakup dan skor kuis
yang disembunyikan guru dikirim sebagai `null`. Respons ringkas ini memuat data rekap tanpa isi jawaban atau kunci kuis.

Ekspor CSV (rapor, laporan, akun baru, rekap kuis) boleh dibuat di frontend seperti sekarang (`csv()` + `selAman` [B3]) atau di server dengan aturan yang sama.

## 12. Kelola data (admin)

| Metode | Path | Peran | Lingkup / aturan | Dipakai halaman |
|---|---|---|---|---|
| GET | `/api/cadangan?berkas=&kredensial=` | A | Muat editor atau unduh paket. Isi lampiran disertakan dengan `berkas=1`, hash password dengan `kredensial=1` | data |
| PUT | `/api/cadangan` | A | Impor paket dengan `data` dan `berkas`, atau simpan editor dengan `data` dan `versiData`. Simpan dalam satu transaksi [B5] | data |
| DELETE | `/api/cadangan` | A | Kosongkan data dengan mempertahankan akun admin dan semester aktif [B6] | data |

Editor mendapat `versiData` dari `GET /api/cadangan`. Saat data berubah, penyimpanan salinan lama mengembalikan `409`. Login, permintaan reset password, dan notifikasi yang dibaca tidak dihitung sebagai perubahan; server memakai nilai terbarunya (`nl`, `first`, `last`, `minta`, `baca`) untuk baris yang sudah ada. Kredensial akun yang sudah ada dipertahankan oleh server. Untuk cadangan yang akan dipulihkan ke database kosong, sertakan kredensial dan batasi akses ke berkas.

## Bentuk data JSON (kontrak frontend ↔ API)

Respons API mempertahankan **nama field frontend** untuk data yang boleh dilihat pengguna. Pemetaan ke kolom database dilakukan di Laravel (API Resource untuk keluaran, Form Request untuk masukan). Frontend memuat sesi dan data halaman secara asinkron sebelum merender. Login memakai sesi Laravel, lalu setiap halaman mengambil data yang diperlukan sesuai hak akses.

| Koleksi frontend | Tabel | Pemetaan field → kolom (yang namanya berbeda) |
|---|---|---|
| `set` | `pengaturan` | `tahun` → `tahun_ajaran`, `sem` → `semester` |
| `users` | `pengguna`, `orang_tua_anak` | `u` → `username`, `p` → (tidak pernah dikirim; `password_hash`), `n` → `nama`, `r` → `peran`, `nis` → `nis_nip`, `jk` → `jenis_kelamin`, `tmp` → `tempat_lahir`, `tgl` → `tanggal_lahir`, `hub` → `hubungan`, `minta` → `minta_reset_at`, `anak[]` → `orang_tua_anak.siswa_id` |
| `rombel` | `rombel`, `rombel_anggota`, `rombel_wali_semester` | `wali` → `wali_id` (wali saat ini), `tahun` → `tahun_ajaran`, `members[]` / `anggotaSemester{sem}` → `rombel_anggota (siswa_id, semester)` [K2], `waliSemester{sem: {id, nama}}` → `rombel_wali_semester (wali_id, nama_wali)` [R3a] |
| `classes` | `mapel`, `mapel_anggota` | `nama` → `nama_kelas`, `guru` → `guru_id`, `rombel` → `rombel_id`, `tahun` → `tahun_ajaran`, `sem` → `semester`, `members[]` → `mapel_anggota.siswa_id` |
| `jadwal` | `jadwal` | `k` → `mapel_id`, `r` → `rombel_id` |
| `materi` | `materi`, `materi_progres` | `k` → `mapel_id`, `src` → `tautan` atau `berkas_nama`, `lihat[]` / `done[]` → `materi_progres.dilihat_at` / `selesai_at` |
| `tugas` | `tugas` | `k` → `mapel_id`, `desk` → `deskripsi`, `max` → `nilai_maks`, `file` → `lampiran_nama` |
| `kumpul` | `jawaban`, `komentar_jawaban` | `t` → `tugas_id`, `s` → `siswa_id`, `link` → `tautan`, `file` → `berkas_nama`, `fileId` → `berkas_path`, `waktu` → `dikumpulkan_at`, `st` → `status`, `fb` → `umpan_balik`, `kom[] {dari, isi, t}` → `komentar_jawaban (penulis_id, isi, dibuat_at)` |
| `kuis` | `kuis`, `kuis_soal` | `k` → `mapel_id`, `buka` / `tutup` → `dibuka` / `ditutup`, `durasi` → `durasi_menit`, `tampilkanNilai` → `tampilkan_nilai`, `izinkanTinjauan` → `izinkan_tinjauan`, `soal[] {q, o[4], a}` → `kuis_soal (pertanyaan, opsi_a…opsi_d, kunci)`; **`a` (kunci) tidak dikirim ke siswa sebelum tinjauan dibuka [Q10]** |
| `kuisJ` | `kuis_percobaan`, `kuis_jawaban` | `q` → `kuis_id`, `s` → `siswa_id`, `mulai` / `selesai` → `mulai_at` / `selesai_at`, `urut[]` → `urutan_tampil`, `jawab[]` → `kuis_jawaban.pilihan` |
| `presensi` | `presensi_pertemuan`, `presensi_siswa` | `k` → `mapel_id`, `slot` → `slot_asal` (identitas arsip), `jadwal` → `jadwal_id` (rujukan aktif), `jam{mulai, selesai}` → `jam_mulai`, `jam_selesai`, `tgl` → `tanggal`, `data{siswa: status}` / `ket{siswa: teks}` → `presensi_siswa (status, keterangan)` |
| `forum` | `forum_post`, `forum_balasan` | `k` → `mapel_id`, `dari` → `penulis_id`, `t` → `dibuat_at`, `balas[] {dari, isi, t}` → `forum_balasan` |
| `pengumuman` | `pengumuman_sekolah` | `dari` → `penulis_id`, `t` → `dibuat_at` |
| `notif` | `notifikasi` | `to` → `penerima_id`, `ke` → `tujuan`, `k` → `mapel_id`, `anak` → `anak_id`, `pertemuan` → `pertemuan_id`, `key` → `kunci_pengingat`, `baca` → `dibaca`, `t` → `dibuat_at` |
| `catatan` | `catatan_wali` | `s` → `siswa_id`, `tahun` → `tahun_ajaran`, `sem` → `semester` |

Field yang hanya ada di database (`versi`, `password_hash`, `*_path`) tidak dikirim, kecuali `versi` yang ikut dikirim balik saat mengubah data [B4].

## Pengujian

Setiap kelompok endpoint punya tes fitur Laravel di `backend/tests/Feature` untuk hak akses, validasi, konflik versi, dan
konsistensi transaksi. Alur dari browser diuji dengan Playwright di folder `tests/`. Cara menjalankannya ada di
[README utama](../README.md#pengujian).
