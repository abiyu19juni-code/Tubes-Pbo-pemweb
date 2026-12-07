# Aturan Bisnis ELMA

Daftar semua aturan yang saat ini dijalankan di frontend (JavaScript). **Setiap aturan wajib diperiksa ulang di backend**, karena pemeriksaan di browser bisa dilewati (lewat DevTools atau memanggil API langsung).

Cara membaca:

- **Tolak**: permintaan ditolak dengan pesan galat (HTTP 422 untuk isian salah, 403 untuk hak akses, 409 untuk konflik data).
- **Konfirmasi**: frontend meminta persetujuan pengguna sebelum aksi dijalankan. Backend tidak perlu bertanya, tetapi harus menjalankan akibatnya persis seperti yang dijanjikan teks konfirmasinya.
- Lokasi kode dicantumkan sebagai acuan (`file → fungsi`). Teks pesan boleh disesuaikan.

---

## 1. Peran dan hak akses

| Peran | Halaman yang boleh dibuka | Data yang boleh dilihat |
|---|---|---|
| **Admin** | Beranda, Mata Pelajaran, Pengumuman & Forum, Laporan, Data Pengguna, Kelola Data, Profil, Kelas & Wali Kelas, Jadwal, Rapor | Semua data |
| **Guru** | Beranda, Mata Pelajaran, Materi, Pengumuman & Forum, Tugas & Kuis, Penilaian, Laporan, Notifikasi, Profil, Jadwal, Kuis, Presensi, Rapor | Hanya mata pelajaran yang ia ampu; rapor hanya rombel tempat ia menjadi wali kelas |
| **Siswa** | Beranda, Mata Pelajaran, Materi, Pengumuman & Forum, Tugas & Kuis, Riwayat, Notifikasi, Profil, Jadwal, Kuis, Presensi, Rapor | Hanya data dirinya sendiri dan mata pelajaran yang ia ikuti |
| **Orang tua** | Beranda, Pengumuman & Forum, Riwayat, Laporan, Notifikasi, Profil, Jadwal, Presensi, Rapor | Hanya data anak yang terhubung ke akunnya |

Sumber: `core/layout.js → MENU`, `core/layout.js → mapelSaya()`.

- **A1.** Membuka halaman di luar daftar perannya → dialihkan ke Beranda. Di backend: **setiap endpoint** mengecek peran (403).
- **A2.** Guru, siswa, dan orang tua hanya melihat mata pelajaran **semester aktif**. Admin melihat semua semester (arsip tetap tersimpan untuk rapor).
- **A3.** Nilai kuis yang disembunyikan guru (`tampilkanNilai = false`) **tidak boleh dikirim** ke siswa maupun orang tua, termasuk di rapor dan ringkasan WhatsApp. Backend menyaringnya di server sebelum data dikirim.
- **A4.** Sesi berakhir saat pengguna keluar; halaman terlindungi tanpa sesi dialihkan ke halaman masuk.

## 2. Akun dan login

Sumber: `pages/login.js`, `pages/pengguna.js`, `pages/profil.js`.

| # | Aturan | Jenis |
|---|---|---|
| U1 | Username wajib, tanpa spasi, **unik tanpa membedakan huruf besar-kecil** | Tolak |
| U2 | Password minimal 8 karakter; wajib untuk akun baru (boleh kosong saat mengubah akun = tidak diganti) | Tolak |
| U3 | NIS (siswa) / NIP (guru) unik di antara akun lain | Tolak |
| U4 | Nomor HP harus bisa dijadikan tautan WhatsApp (minimal 10 digit setelah dinormalisasi, contoh `081234567890`) | Tolak |
| U5 | Tanggal lahir tidak boleh di masa depan | Tolak |
| U6 | Akun orang tua wajib terhubung ke **minimal satu siswa** dan memilih hubungan: ayah, ibu, atau wali | Tolak |
| U7 | Login membandingkan username tanpa membedakan huruf besar-kecil; pesan gagal selalu sama ("Username atau password tidak cocok") | — |
| U8 | Lupa password: pesan selalu sama, baik username ada maupun tidak (**mencegah enumerasi akun**); permintaan dicatat (`minta`) dan tampil di Data Pengguna milik admin; admin tidak bisa meminta reset lewat jalur ini | — |
| U9 | Ganti password sendiri: password lama harus cocok; password baru minimal 8 karakter, berbeda dari yang lama, dan diketik ulang sama | Tolak |
| U10 | Foto profil: jpg, png, atau webp, maksimal 2 MB | Tolak |
| U11 | **Kunci peran guru**: peran tidak bisa diubah selama ia mengampu mata pelajaran semester aktif, menjadi wali kelas tahun ini, **atau pernah menjadi wali kelas di tahun ajaran mana pun** (rapor arsip menunjuk ke akunnya) | Tolak |
| U12 | Guru yang masih mengampu mata pelajaran atau tercatat sebagai wali kelas **tidak bisa dihapus**, termasuk penugasan di arsip | Tolak |
| U13 | Hapus akun: keanggotaan kelas & mapel, progres materi, jawaban tugas (beserta berkasnya), percobaan kuis, catatan wali, notifikasi, foto, dan **catatan presensi** ikut terhapus; ia dilepas dari daftar anak orang tua dan sesi aktifnya berakhir | Konfirmasi |
| U14 | Hapus akun: **postingan, balasan, dan komentar tetap disimpan**, penulisnya ditampilkan "Akun dihapus" | — |
| U15 | Petunjuk akun bawaan (`admin / admin123`) hanya tampil selama password admin bawaan belum diganti | — |

Impor akun dari CSV (`pages/pengguna.js → bacaCSV`):

- **U16.** Pemisah koma atau titik koma (Excel Indonesia); kolom wajib `nama`, `username`, `peran`. Baris dengan tanda kutip tidak tertutup → baris itu dan sesudahnya tidak diproses.
- **U17.** Setiap baris divalidasi dengan aturan U1–U6 (termasuk NIS/NIP unik, nomor HP, dan kolom `hubungan` wajib `ayah`, `ibu`, atau `wali` untuk orang tua); password kosong → dibuatkan acak. Siswa diproses lebih dulu agar kolom `anak` milik orang tua bisa merujuk siswa di berkas yang sama.
- **U18.** Rombel yang tidak ditemukan → akun tetap dibuat, diberi peringatan.

## 3. Rombel, mata pelajaran, dan semester

Sumber: `pages/rombel.js`, `pages/kelas.js`, `pages/data.js`.

| # | Aturan | Jenis |
|---|---|---|
| K1 | Nama rombel unik per tahun ajaran | Tolak |
| K1a | Satu guru hanya menjadi wali **satu rombel** per tahun ajaran. Wali lama diberi notifikasi saat digantikan. | Tolak |
| K2 | Satu siswa hanya di **satu rombel** per semester. Pergantian semester menyimpan daftar anggota periode asal dan memulihkan daftar periode tujuan ketika tersedia. | — |
| K3 | Mata pelajaran yang terhubung ke rombel selalu berisi anggota rombel itu (disinkronkan hanya untuk semester aktif, agar arsip utuh) | — |
| K4 | Tambah mapel lewat rombel: centang minimal satu, setiap mapel yang dicentang wajib punya guru pengampu dan nama | Tolak |
| K4a | Mapel unik per **nama kelas + nama mapel + tahun ajaran + semester** (tanpa membedakan huruf besar-kecil dan spasi di tepi), baik dari menu Mata Pelajaran maupun tambah mapel lewat rombel. Guru pengampu baru diberi notifikasi. | Tolak |
| K5 | KKM 1–100 (bawaan 75) | — |
| K6 | Mengubah guru pengampu, rombel, atau periode ditolak jika jadwal mapel akan bentrok dengan jadwal guru atau rombel di periode tujuan. Jika perubahan rombel berhasil, slot yang sudah ada ikut berpindah. | Tolak saat bentrok |
| K6a | Tahun ajaran, semester, dan rombel mapel yang sudah memiliki pengumpulan tugas, percobaan kuis, riwayat materi, atau presensi tetap tercatat di tempat asal. Kelas atau periode tujuan memakai mapel baru. | Tolak perpindahan |
| K7 | Materi awal saat membuat mapel: berkas mengikuti aturan berkas (B1), tautan harus `http(s)://` (alamat tanpa skema dilengkapi `https://`) | Tolak |
| K8 | Hapus mapel: materi, tugas, jawaban & nilai, kuis & percobaannya, presensi, jadwal, postingan forum, notifikasi, dan berkasnya ikut terhapus | Konfirmasi |
| K9 | Hapus rombel: mapelnya **tetap ada** (beserta nilai) tetapi tidak lagi terhubung; jadwal rombel itu ikut terhapus | Konfirmasi |
| K10 | Keluarkan / pindahkan siswa antar-mapel: kelas tujuan tidak boleh sudah berisi siswa itu | Tolak / Konfirmasi |
| K11 | Ganti semester aktif: guru, siswa, dan orang tua hanya melihat mapel semester itu; data semester lalu tetap tersimpan | Konfirmasi |

## 4. Jadwal pelajaran

Sumber: `pages/jadwal.js`.

| # | Aturan | Jenis |
|---|---|---|
| J1 | Hari Senin–Sabtu (1–6); jam selesai harus setelah jam mulai | Tolak |
| J2 | Tidak boleh beririsan dengan jam lain **di rombel yang sama** | Tolak |
| J3 | Tidak boleh beririsan dengan jam **guru yang sama** di rombel lain | Tolak |
| J4 | Hanya mapel semester aktif yang bisa dijadwalkan; pemeriksaan bentrok hanya terhadap jadwal semester aktif | — |

Dua jam beririsan bila `hari sama` dan `mulaiA < selesaiB` dan `mulaiB < selesaiA`.

## 5. Materi

Sumber: `pages/materi.js`, `pages/tugas.js`, `core/ui.js → lihatM`.

| # | Aturan | Jenis |
|---|---|---|
| M1 | Jenis berkas: wajib memilih berkas (aturan B1); jenis tautan: harus `http(s)://` (alamat tanpa skema dilengkapi `https://`) | Tolak |
| M2 | Siswa harus **membuka** materi dulu sebelum bisa menandainya selesai | Tolak |
| M3 | Materi baru → notifikasi ke semua anggota mapel | — |
| M4 | Hapus materi: progres belajar siswa untuk materi itu ikut hilang | Konfirmasi |

## 6. Tugas dan jawaban

Sumber: `pages/tugas.js`, `core/ui.js → telat, alasanKunciJawaban`.

| # | Aturan | Jenis |
|---|---|---|
| T1 | Tenggat tugas baru (atau yang diubah) harus **setelah waktu sekarang**; tugas lama yang tenggatnya tidak diubah tetap bisa disunting | Tolak |
| T2 | Nilai maksimal 1–100 | Tolak |
| T3 | Nilai maksimal **tidak boleh di bawah nilai tertinggi yang sudah diberikan** untuk tugas itu | Tolak |
| T4 | Tugas baru → notifikasi ke anggota mapel; mendekati tenggat (≤ 24 jam, belum mengumpulkan) → satu pengingat per tugas | — |
| T5 | Jawaban berisi minimal salah satu: berkas, teks, atau tautan; tautan harus `http(s)://` (alamat tanpa skema seperti `www.contoh.id` dilengkapi `https://` lebih dulu); berkas mengikuti B1 dan ditolak sejak dipilih | Tolak |
| T6 | Mengumpulkan **setelah tenggat diperbolehkan** (pertama kali), dan dicatat terlambat | — |
| T7 | **Status terlambat ditetapkan sekali saat jawaban dikumpulkan** (`terlambat = waktu_kumpul > tenggat`) dan tidak berubah walau tenggat diubah atau jawaban dinilai | — |
| T8 | Mengumpulkan ulang hanya bila **belum lewat tenggat dan belum dinilai** | Tolak |
| T9 | Mengumpulkan ulang mengosongkan nilai dan umpan balik, mempertahankan komentar, dan mengganti berkas hanya bila siswa memilih berkas baru | — |
| T10 | Hapus tugas: semua jawaban dan berkasnya ikut terhapus | Konfirmasi |

## 7. Penilaian

Sumber: `pages/penilaian.js`.

| # | Aturan | Jenis |
|---|---|---|
| N1 | Nilai bilangan bulat 0 sampai nilai maksimal tugas | Tolak |
| N2 | Hanya guru pengampu mapel tugas itu yang boleh menilai | 403 |
| N3 | Nilai berubah → notifikasi ke siswa dan semua orang tuanya; hanya umpan balik yang berubah → notifikasi ke siswa | — |
| N4 | Rata-rata dan KKM memakai skala 0–100: `nilai / nilai_maks × 100` | — |
| N5 | Simpan semua: hanya baris yang nilainya terisi dan berubah | Tolak bila tidak ada |

## 8. Kuis

Sumber: `pages/kuis.js`, `core/kuis.js`.

| # | Aturan | Jenis |
|---|---|---|
| Q1 | Minimal satu soal; setiap soal punya pertanyaan, **empat** pilihan terisi dan **saling berbeda** (tanpa membedakan huruf besar-kecil), dan satu kunci | Tolak |
| Q2 | Waktu ditutup harus setelah waktu dibuka; durasi 1–300 menit | Tolak |
| Q3 | Kuis hanya bisa dimulai saat **dibuka** (antara waktu buka dan tutup) | Tolak |
| Q4 | Batas waktu siswa = `min(mulai + durasi, waktu tutup)`; **waktu dihitung di server** | — |
| Q5 | Satu percobaan per siswa; jawaban dikumpulkan sekali dan tidak bisa diubah | Tolak |
| Q6 | Waktu habis → terkumpul otomatis dengan jawaban terakhir (juga bila siswa meninggalkan halaman) | — |
| Q7 | Skor = `benar / jumlah soal × 100`, dibulatkan | — |
| Q8 | Setelah ada siswa yang mulai, **soal dan jadwal terkunci**; hanya pengaturan hasil (Q9) yang boleh diubah | Tolak |
| Q9 | `tampilkanNilai` (bawaan ya) dan `izinkanTinjauan` (bawaan ya) diatur terpisah; kuis lama dianggap ya | — |
| Q10 | Tinjauan soal & kunci hanya setelah kuis ditutup, dan hanya bila diizinkan | 403 sebelum itu |
| Q11 | Acak urutan soal per siswa bila diaktifkan; urutan disimpan per percobaan | — |
| Q12 | Rapor: bila ada nilai kuis yang disembunyikan, nilai kuis dan nilai akhir mapel itu ditahan (ditampilkan "-") untuk siswa dan orang tua | — |
| Q13 | Hapus kuis: semua percobaan dan skor ikut terhapus | Konfirmasi |

## 9. Presensi

Sumber: `pages/presensi.js`.

| # | Aturan | Jenis |
|---|---|---|
| P1 | Guru mengisi presensi **dari jadwal mengajarnya**; guru tanpa jadwal diarahkan meminta admin menambahkan jadwal | — |
| P2 | Tanggal tidak boleh di masa depan, dan presensi baru harus jatuh pada hari jadwalnya (catatan lama tetap bisa diubah pada tanggal aslinya) | Tolak |
| P3 | Satu catatan per mapel, tanggal, dan sesi jadwal; mengisi ulang = mengubah catatan itu | — |
| P4 | Status per siswa: Hadir, Sakit, Izin, Alpa (bawaan Hadir) + keterangan opsional | — |
| P5 | Orang tua diberi notifikasi **hanya saat status anak berubah menjadi Alpa** (sekali per pertemuan) | — |
| P6 | Catatan lama tanpa sesi dikaitkan ke jadwal pertama mapel itu pada hari yang sama | — |
| P7 | Rekap kehadiran = `Hadir / total pertemuan × 100` | — |

## 10. Forum dan pengumuman

Sumber: `pages/forum.js`.

| # | Aturan | Jenis |
|---|---|---|
| F1 | Pengumuman sekolah hanya oleh admin, untuk: semua, guru, siswa, atau orang tua | 403 |
| F2 | Postingan mapel: guru memilih pengumuman atau diskusi; siswa selalu diskusi; orang tua tidak membuat postingan | — |
| F3 | Membalas: semua kecuali orang tua; pengumuman sekolah tidak bisa dibalas | 403 |
| F4 | Hapus postingan: pemilik, guru mapel itu, atau admin; balasan ikut terhapus | Konfirmasi |
| F5 | Postingan atau balasan baru → notifikasi (pengumuman sekolah ke penerima sasaran; balasan ke pemilik postingan) | — |
| F6 | Isi postingan, balasan, dan pengumuman disimpan sebagai teks biasa; alamat `http(s)://` di dalamnya ditampilkan sebagai tautan (dibangun sebagai node, bukan HTML) | — |

## 11. Rapor dan laporan

Sumber: `pages/rapor.js`, `pages/laporan.js`.

| # | Aturan | Jenis |
|---|---|---|
| R1 | Nilai akhir mapel = `60% rata-rata tugas + 40% rata-rata kuis`; bila salah satu kosong, pakai yang ada. Rumus yang sama dipakai Laporan dan rata-rata di Beranda orang tua | — |
| R2 | Predikat menurut KKM: di bawah KKM = D; rentang KKM–100 dibagi tiga: C, B, A | — |
| R3 | Rapor memakai rombel pada semester yang dipilih. Jika siswa pindah rombel, nilai kuis, pengumpulan tugas, dan presensi yang sudah tercatat tetap tampil pada periode asal. Riwayat tetap menampilkan tugas yang pernah dikumpulkan. Di mapel yang tidak lagi diikuti, Laporan per siswa hanya menampilkan tugas yang dikumpulkan (tugas yang tidak dikumpulkan tidak dihitung terlewat) dan memberi label periode pada mapel di luar semester aktif. | — |
| R3b | Laporan Laravel memakai semester aktif ketika pertama dibuka. Pemilih semester menampilkan periode dalam lingkup akun. PDF dan CSV mengikuti semester terpilih. Admin melihat semua mapel, guru melihat mapel yang diampu, dan orang tua melihat hasil anaknya. | — |
| R3a | Identitas dan hak akses wali kelas pada rapor arsip mengikuti penugasan semester tersebut. Penugasan disalin saat semester aktif diganti. | — |
| R4 | Catatan wali kelas hanya ditulis oleh wali rombel itu atau admin; satu catatan per siswa per semester. Data lama yang berisi catatan ganda tetap bisa diimpor: rapor menampilkan yang terbaru dan menyatukannya saat catatan disimpan | 403 |
| R5 | Ringkasan WhatsApp ke orang tua: hanya wali kelas/admin, hanya bila orang tua punya nomor HP, tanpa nilai kuis tersembunyi | — |

## 12. Berkas, data, dan keamanan

| # | Aturan | Sumber |
|---|---|---|
| B1 | Berkas materi, lampiran, dan jawaban: pdf, doc, docx, ppt, pptx, xls, xlsx, jpg, png; **maksimal 10 MB** (periksa juga isi berkas, bukan hanya ekstensinya) | `core/data.js → FMT` |
| B2 | Tautan dari pengguna hanya `http(s)://`; skema `javascript:`, `data:`, `vbscript:` dibuang | `core/ui.js → isi` |
| B3 | Ekspor CSV: sel yang diawali `= + - @` diberi awalan `'` (anti CSV injection) | `core/ui.js → selAman` |
| B4 | **Simpan dari data usang ditolak** (saat ini: tab lama). Di backend: kolom `versi` per baris, tolak dengan HTTP 409 bila versinya sudah berubah | `core/data.js → pastikanTerbaru` |
| B5 | Cadangan lengkap menyertakan data dan berkas yang tersedia. Impor memvalidasi struktur, relasi, nilai, serta keunikan anggota rombel, pengumpulan tugas, percobaan kuis, dan sesi presensi. Skor kuis selesai harus cocok dengan jawaban dan kunci. Jika validasi atau penyimpanan gagal, data lama tetap tersedia. Pemulihan melaporkan jumlah berkas yang dipulihkan dan lampiran yang hilang. JSON lama tetap bisa dipulihkan sebagai data tanpa lampiran dalam paket. | `pages/data.js` |
| B6 | Kosongkan data: semua dihapus kecuali akun admin | `pages/data.js` |
| B7 | Password **wajib disimpan sebagai hash** (`password_hash()`), bukan teks asli seperti saat ini | — |

## 13. Notifikasi

| Pemicu | Penerima |
|---|---|
| Tugas, materi, atau kuis baru | Anggota mapel |
| Tenggat ≤ 24 jam dan belum mengumpulkan | Siswa (sekali per tugas) |
| Nilai berubah | Siswa dan orang tuanya |
| Umpan balik baru (nilai tetap) | Siswa |
| Siswa alpa | Orang tua (membuka presensi anak itu) |
| Pengumuman sekolah | Peran sasaran |
| Balasan pada postingan | Pemilik postingan |
| Ditugaskan mengampu mata pelajaran (baru atau ganti pengampu) | Guru pengampu baru |
| Wali kelas diganti | Wali kelas lama |
| Nilai atau umpan balik: isi pesan menyebut `nilai/nilai_maks` | — |

Notifikasi menyimpan halaman tujuan; halaman yang tidak boleh dibuka peran penerima diganti Beranda.
