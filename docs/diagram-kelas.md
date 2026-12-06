# Diagram Kelas Backend ELMA (PHP + MySQL)

Rancangan kelas backend dengan empat pilar OOP: **abstraksi**, **pewarisan (inheritance)**, **polimorfisme**, dan **enkapsulasi**. Diagram di bawah memakai Mermaid sehingga tampil sebagai gambar langsung di GitHub. Untuk laporan, diagram ini bisa disalin ke draw.io atau StarUML.

Kode aturan seperti `[U11]` merujuk ke [aturan-bisnis.md](aturan-bisnis.md), dan nama tabel merujuk ke [skema-database.sql](skema-database.sql).

## Alur tugas yang sudah berjalan di Laravel

```mermaid
classDiagram
    class Pengguna {
        <<abstract>>
        +bolehLihatHasil(siswaId, anak) bool
    }
    Pengguna <|-- Admin
    Pengguna <|-- Guru
    Pengguna <|-- Siswa
    Pengguna <|-- OrangTua
    class NilaiJawaban {
        -int nilai
        +beriNilai(nilai, maksimal)
        +angka() int
    }
    class PenyimpananLampiran {
        <<interface>>
        +simpan(berkas) string
        +hapus(path)
        +unduh(path, nama)
    }
    PenyimpananLampiran <|.. PenyimpananLampiranLokal
    AlurTugas --> NilaiJawaban
    AlurTugas --> PenyimpananLampiran
```

`Akun` menangani sesi Laravel. Layanan memetakan akun ke turunan `Pengguna` untuk memeriksa cakupan akses. `NilaiJawaban` menjaga nilai tetap dalam batas tugas. Lampiran disimpan lewat interface, dan versi jawaban diperiksa sebelum perubahan diterima. Diagram berikut mendokumentasikan rancangan untuk modul lanjutan.

## 1. Pengguna dan hak akses

Inti hak akses ada di sini. Setiap endpoint cukup bertanya ke objek pengguna, tanpa `if (peran == ...)` yang tersebar di mana-mana.

```mermaid
classDiagram
    direction TB
    class Pengguna {
        <<abstract>>
        #string id
        #string username
        -string passwordHash
        #string nama
        +cocokPassword(string password) bool
        +gantiPassword(string lama, string baru) void
        +bolehBukaHalaman(string halaman) bool
        +bolehLihatSiswa(string idSiswa) bool*
        +bolehKelolaMapel(Mapel mapel) bool*
        +mapelTerlihat(Semester s) Mapel[]*
        +peran() string*
    }
    class Admin {
        +bolehLihatSiswa(string idSiswa) bool
        +bolehKelolaMapel(Mapel mapel) bool
        +mapelTerlihat(Semester s) Mapel[]
        +peran() string
    }
    class Guru {
        -string nip
        +bolehLihatSiswa(string idSiswa) bool
        +bolehKelolaMapel(Mapel mapel) bool
        +mapelTerlihat(Semester s) Mapel[]
        +bolehUbahPeran() string
        +peran() string
    }
    class Siswa {
        -string nis
        +bolehLihatSiswa(string idSiswa) bool
        +bolehKelolaMapel(Mapel mapel) bool
        +mapelTerlihat(Semester s) Mapel[]
        +peran() string
    }
    class OrangTua {
        -string[] idAnak
        -string hubungan
        +bolehLihatSiswa(string idSiswa) bool
        +bolehKelolaMapel(Mapel mapel) bool
        +mapelTerlihat(Semester s) Mapel[]
        +peran() string
    }
    Pengguna <|-- Admin
    Pengguna <|-- Guru
    Pengguna <|-- Siswa
    Pengguna <|-- OrangTua
    class PabrikPengguna {
        +dariBaris(array baris) Pengguna$
    }
    PabrikPengguna ..> Pengguna : membuat
```

| Pilar | Wujudnya di sini |
|---|---|
| **Abstraksi** | `Pengguna` adalah kelas `abstract`. Method bertanda `*` (abstrak) hanya menyatakan *apa* yang harus bisa dijawab setiap peran, bukan *bagaimana* caranya. |
| **Pewarisan** | `Admin`, `Guru`, `Siswa`, dan `OrangTua` mewarisi data dan perilaku umum (login, ganti password) dari `Pengguna`. |
| **Polimorfisme** | `$pengguna->bolehLihatSiswa($id)` memberi jawaban berbeda sesuai peran: siswa hanya dirinya, orang tua hanya anaknya, guru hanya siswa di mapel yang ia ampu, dan admin semua. Endpoint tidak perlu tahu perannya. |
| **Enkapsulasi** | `passwordHash` bersifat `private`: tidak bisa dibaca dari luar, hanya diperiksa lewat `cocokPassword()` dan diubah lewat `gantiPassword()`, yang menjalankan aturan [U9]. `Guru::bolehUbahPeran()` menyimpan aturan kunci peran [U11] di satu tempat. |

Contoh polimorfisme di endpoint:

```php
$pengguna = $sesi->pengguna();            // bisa Admin, Guru, Siswa, atau OrangTua
if (!$pengguna->bolehLihatSiswa($idSiswa)) {
    throw new AksesDitolak();             // → HTTP 403
}
```

## 2. Model data dan aturannya

Setiap model menjaga aturannya sendiri (enkapsulasi). Controller tidak boleh mengubah properti langsung.

```mermaid
classDiagram
    direction LR
    class Mapel {
        -string id
        -string guruId
        -int kkm
        +gantiGuru(Guru baru, Jadwal[] jadwalGuruBaru) void
        +tuntas(int nilai100) bool
    }
    class Tugas {
        -DateTime tenggat
        -int nilaiMaks
        +ubahTenggat(DateTime baru, DateTime sekarang) void
        +ubahNilaiMaks(int baru, int nilaiTertinggi) void
        +sudahLewat(DateTime sekarang) bool
    }
    class Jawaban {
        -bool terlambat
        -string status
        -int nilai
        -int versi
        +kumpulkanUlang(Tugas t, DateTime sekarang) void
        +beriNilai(int nilai, string umpanBalik, Tugas t) PerubahanNilai
        +nilaiSkala100(Tugas t) int
    }
    class Kuis {
        -DateTime dibuka
        -DateTime ditutup
        -int durasiMenit
        -bool tampilkanNilai
        -bool izinkanTinjauan
        +bolehDimulai(DateTime sekarang) bool
        +batasWaktu(PercobaanKuis p) DateTime
        +terkunci() bool
        +bolehTinjau(DateTime sekarang) bool
    }
    class PercobaanKuis {
        -DateTime mulai
        -DateTime selesai
        -int[] urutanTampil
        +jawab(int soal, int pilihan, DateTime sekarang) void
        +akhiri(Kuis k, DateTime sekarang) int
    }
    class Pertemuan {
        -DateTime tanggal
        +catat(string idSiswa, string status, string ket) bool
    }
    Mapel "1" o-- "*" Tugas
    Mapel "1" o-- "*" Kuis
    Mapel "1" o-- "*" Pertemuan
    Tugas "1" o-- "*" Jawaban
    Kuis "1" o-- "*" PercobaanKuis
```

Contoh enkapsulasi aturan:

- `Tugas::ubahNilaiMaks()` melempar galat bila nilai baru di bawah nilai tertinggi yang sudah diberikan [T3].
- `Jawaban::kumpulkanUlang()` menolak bila sudah lewat tenggat atau sudah dinilai [T8], dan menetapkan `terlambat` sekali saja [T7].
- `Jawaban::beriNilai()` membatasi nilai 0 sampai `nilaiMaks` [N1] dan mengembalikan jenis perubahan (nilai atau umpan balik) untuk menentukan notifikasi [N3].
- `Pertemuan::catat()` mengembalikan `true` bila status **berubah menjadi** Alpa, sebagai pemicu notifikasi orang tua [P5].
- `Mapel::gantiGuru()` menolak bila jadwalnya bentrok dengan jam mengajar guru baru [K6].

## 3. Akses database (Repository)

```mermaid
classDiagram
    direction TB
    class Repository {
        <<abstract>>
        #string tabel
        +cari(string id) object
        +hapus(string id) void
        #simpanDenganVersi(string id, array kolom, int versi) void
        #keObjek(array baris) object*
    }
    class PenggunaRepository {
        +cariUsername(string u) Pengguna
        #keObjek(array baris) Pengguna
    }
    class MapelRepository {
        +milikPengguna(Pengguna p, Semester s) Mapel[]
        #keObjek(array baris) Mapel
    }
    class TugasRepository {
        +nilaiTertinggi(string idTugas) int
        #keObjek(array baris) Tugas
    }
    class JawabanRepository {
        +milikSiswa(string idSiswa) Jawaban[]
        #keObjek(array baris) Jawaban
    }
    class KuisRepository {
        +denganSoal(string id) Kuis
        #keObjek(array baris) Kuis
    }
    Repository <|-- PenggunaRepository
    Repository <|-- MapelRepository
    Repository <|-- TugasRepository
    Repository <|-- JawabanRepository
    Repository <|-- KuisRepository
    class KonflikVersi {
        <<exception>>
    }
    Repository ..> KonflikVersi : melempar (HTTP 409)
```

- **Pewarisan:** `cari()`, `hapus()`, dan `simpanDenganVersi()` ditulis sekali di `Repository` dan dipakai semua turunannya.
- **Abstraksi + polimorfisme:** `keObjek()` abstrak; tiap repository mengubah baris tabel menjadi objeknya sendiri. `PenggunaRepository::keObjek()` memilih `Admin`/`Guru`/`Siswa`/`OrangTua` lewat `PabrikPengguna`.
- **`simpanDenganVersi()`** menjalankan `UPDATE … WHERE id = ? AND versi = ?`; bila 0 baris berubah, melempar `KonflikVersi` [B4].
- Repository memakai Eloquent atau Query Builder Laravel. Operasi pembaruan versi tetap berada dalam transaksi yang sama dengan perubahan terkait dan notifikasinya.

## 4. Berkas dan layanan pendukung

```mermaid
classDiagram
    direction LR
    class PenyimpananBerkas {
        <<interface>>
        +simpan(UploadedFile f, string folder) string
        +ambil(string path) resource
        +hapus(string path) void
    }
    class PenyimpananLokal {
        -string folderDasar
        +simpan(UploadedFile f, string folder) string
        +ambil(string path) resource
        +hapus(string path) void
    }
    PenyimpananBerkas <|.. PenyimpananLokal
    class ValidatorBerkas {
        -string[] ekstensi
        -int maksByte
        +periksa(UploadedFile f) void
    }
    class LayananNotifikasi {
        +kirim(string idPenerima, string pesan, string tujuan) void
        +keAnggotaMapel(Mapel m, string pesan) void
        +keOrangTua(string idSiswa, string pesan) void
    }
    class Sesi {
        +masuk(string username, string password) Pengguna
        +pengguna() Pengguna
        +keluar() void
    }
    PenyimpananLokal ..> ValidatorBerkas : memakai
```

- **Polimorfisme lewat interface:** controller hanya mengenal `PenyimpananBerkas`. Hari ini dipakai `PenyimpananLokal` (folder di server); nanti bisa diganti penyimpanan cloud tanpa mengubah controller.
- `ValidatorBerkas` menjalankan [B1] (ekstensi, ukuran ≤ 10 MB, dan jenis isi berkas) dan [U10] untuk foto profil.
- `Sesi` memakai guard sesi dan hashing Laravel. Regenerasi sesi saat login, akhiri sesi saat logout, dan gunakan pesan gagal yang sama untuk username atau password yang keliru [U7]. Policy Laravel menghubungkan pemeriksaan akses endpoint ke metode domain yang sesuai.

## 5. Alur satu permintaan

```mermaid
sequenceDiagram
    participant B as Browser
    participant C as TugasController
    participant S as Sesi
    participant R as TugasRepository
    participant T as Tugas
    B->>C: PUT /api/tugas/{id} (nilai_maks = 50, versi = 3)
    C->>S: pengguna()
    S-->>C: Guru
    C->>R: cari(id)
    R-->>C: Tugas
    C->>C: guru.bolehKelolaMapel(mapel)? jika tidak → 403
    C->>R: nilaiTertinggi(id)
    C->>T: ubahNilaiMaks(50, 90)
    T-->>C: galat [T3] → 422
    Note over C,R: bila valid: R.simpanDenganVersi(id, kolom, 3) → 409 jika versi berubah
```
