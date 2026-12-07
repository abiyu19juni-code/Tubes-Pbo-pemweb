# Diagram Kelas Backend ELMA (Laravel 13 + MariaDB)

Diagram ini menggambarkan kelas yang **benar-benar ada** di folder `backend/app`, dengan empat pilar OOP: abstraksi,
pewarisan, polimorfisme, dan enkapsulasi. Diagram memakai Mermaid sehingga tampil sebagai gambar di GitHub. Untuk
laporan, diagram bisa disalin ke draw.io atau StarUML.

Kode aturan seperti `[N1]` merujuk ke [aturan-bisnis.md](aturan-bisnis.md), dan nama tabel merujuk ke
[skema-database.sql](skema-database.sql).

## 1. Peran pengguna (abstraksi, pewarisan, polimorfisme)

```mermaid
classDiagram
    class Akun {
        <<Eloquent: tabel pengguna>>
        +string id
        +string username
        +string peran
        +profil() array
        +bentuk(baris, anak)$ array
    }
    class Pengguna {
        <<abstract>>
        #string id
        +dari(Akun akun)$ Pengguna
        +siswaDipantau()* list~string~
        +siswaLaporan() list~string~ atau null
        +bolehLihatHasil(string siswaId) bool
        +batasiMapel(Builder mapel) Builder
        +bolehLihatAkun() bool
        +bolehKelolaTugas(string guruId) bool
        +bolehKumpul(bool anggota) bool
    }
    class Admin {
        +siswaDipantau() kosong
        +siswaLaporan() null
        +bolehLihatAkun() true
        +batasiMapel(mapel) semua mapel
    }
    class Guru {
        +siswaDipantau() kosong
        +siswaLaporan() null
        +bolehKelolaTugas(guruId) id sama
        +batasiMapel(mapel) mapel yang diampu
    }
    class Siswa {
        +siswaDipantau() dirinya
        +bolehKumpul(anggota) anggota
    }
    class OrangTua {
        -list~string~ anak
        +siswaDipantau() anak-anaknya
    }
    Pengguna <|-- Admin
    Pengguna <|-- Guru
    Pengguna <|-- Siswa
    Pengguna <|-- OrangTua
    Akun ..> Pengguna : Pengguna::dari(akun)
```

- **Abstraksi:** `Pengguna` adalah kelas abstrak. Ia tidak bisa dibuat langsung dan mewajibkan turunannya mengisi
  `siswaDipantau()`.
- **Pewarisan:** `Admin`, `Guru`, `Siswa`, dan `OrangTua` mewarisi perilaku bawaan lalu hanya menimpa yang berbeda.
  Misalnya `batasiMapel()` bawaan memakai mapel yang diikuti siswa yang dipantau, jadi `Siswa` dan `OrangTua` tidak perlu
  menimpanya.
- **Polimorfisme:** controller memanggil `Pengguna::dari($akun)->batasiMapel($query)` atau `->bolehLihatHasil($id)`
  tanpa memeriksa peran. Tiap turunan memberi jawabannya sendiri.
- **Template method:** `bolehLihatHasil()` bersifat `final` di kelas abstrak dan memakai `siswaDipantau()` milik
  turunannya, sehingga aturan "boleh melihat nilai, presensi, dan rapor" hanya ditulis sekali.
- `OrangTua` menyimpan daftar anaknya setelah query pertama (status internal yang dienkapsulasi).
- `DataLaporan` memakai `siswaLaporan()` dan `batasiMapel()` untuk menerapkan dua batas sekaligus. Admin melihat semua
  mapel, guru melihat mapel yang diampu, dan orang tua hanya melihat hasil anaknya, termasuk kiriman dari kelas lama.

Pemakai: `AlurTugasController`, `KuisController`, `PresensiController`, `RaporController`, `AlurTugas`, dan `KelolaMateri`.

## 2. Objek nilai (enkapsulasi)

```mermaid
classDiagram
    class NilaiJawaban {
        <<final>>
        -int nilai
        +__construct(int nilai, int maksimal)
        +beriNilai(int nilai, int maksimal) void
        +angka() int
    }
    class Sandi {
        <<final>>
        +int MIN_KARAKTER$
        -int MAKS_BYTE$
        +formatValid(string nilai)$ bool
        +validasiBaru(string nilai, string kolom, int minimal)$ void
    }
    class Tautan {
        <<final>>
        -string alamat
        +__construct(string alamat)
        +alamat() string
    }
```

- `NilaiJawaban` menolak nilai di luar `0` sampai nilai maksimal tugas [N1]. Nilai hanya bisa dibaca lewat `angka()`.
- `Sandi` menjaga panjang password: minimal 8 karakter dan maksimal 72 byte (batas bcrypt).
- `Tautan` melengkapi alamat tanpa skema dengan `https://` dan menolak selain `http`/`https` [M1].
- Ketiganya melempar `DomainException`, yang diubah layanan menjadi galat validasi 422.

## 3. Penyimpanan lampiran (interface)

```mermaid
classDiagram
    class PenyimpananLampiran {
        <<interface>>
        +simpan(UploadedFile berkas) string
        +simpanIsi(string isi) string
        +hapus(string path) void
        +jalurLokal(string path) string
        +unduh(string path, string nama) StreamedResponse
    }
    class PenyimpananLampiranLokal {
        <<final>>
    }
    PenyimpananLampiran <|.. PenyimpananLampiranLokal
    AlurTugas ..> PenyimpananLampiran
    KelolaMateri ..> PenyimpananLampiran
    KelolaMapel ..> PenyimpananLampiran
    KelolaPengguna ..> PenyimpananLampiran
    CadanganData ..> PenyimpananLampiran
    ProfilController ..> PenyimpananLampiran
```

Layanan hanya mengenal interface `PenyimpananLampiran`. Implementasinya, `PenyimpananLampiranLokal`, dipasang lewat
service container Laravel di `AppServiceProvider`. Tempat penyimpanan bisa diganti (misalnya ke cloud) tanpa mengubah
layanan.

## 4. Controller dan layanan

Controller menerima permintaan HTTP dan memvalidasi isian, lalu menyerahkan aturan bisnis ke layanan. Dependensi
diberikan lewat konstruktor (dependency injection).

```mermaid
classDiagram
    direction LR
    AlurTugasController --> AlurTugas
    KuisController --> AlurTugas
    KuisController --> AlurKuis
    RaporController --> AlurKuis
    PresensiController --> AlurTugas
    MateriController --> KelolaMateri
    KelolaMateri --> AlurTugas
    MapelController --> KelolaMapel
    PenggunaController --> KelolaPengguna
    PenggunaController --> DataDasar
    RombelController --> KelolaRombel
    KelolaRombel --> KelolaPengguna
    JadwalController --> KelolaJadwal
    ForumController --> KelolaForum
    CadanganController --> CadanganData
    CadanganData --> ImporCadanganLengkap
    ImporCadanganLengkap --> ImporCadanganTugas
```

| Layanan | Tanggung jawab |
|---|---|
| `AlurTugas` | Tugas, pengumpulan jawaban, penilaian, komentar, dan notifikasi |
| `AlurKuis` | Batas waktu percobaan kuis dan penutupan otomatis |
| `KelolaMateri` | Materi berkas/tautan dan progres siswa |
| `KelolaMapel`, `KelolaRombel`, `KelolaJadwal` | Data akademik yang dikelola admin |
| `KelolaPengguna` | Akun, password, dan foto profil |
| `KelolaForum` | Forum kelas dan pengumuman sekolah |
| `CadanganData`, `ImporCadanganLengkap`, `ImporCadanganTugas`, `BerkasCadangan` | Ekspor, impor, dan pengosongan data |
| `DataDasar` | Bentuk JSON bersama untuk akun dan mapel |

## 5. Alur satu permintaan: guru memberi nilai

```mermaid
sequenceDiagram
    participant B as Browser
    participant C as AlurTugasController
    participant A as AlurTugas
    participant P as Pengguna (Guru)
    participant N as NilaiJawaban
    participant D as MariaDB
    B->>C: PUT /api/jawaban/{id}/nilai (nilai, fb, versi)
    C->>C: validasi isian (422 bila salah)
    C->>A: beriNilai(akun, id, isian)
    A->>P: bolehKelolaTugas(guru pengampu)
    P-->>A: false berarti 403
    A->>D: kunci baris jawaban (transaksi)
    A->>A: versi berbeda berarti 409
    A->>N: new NilaiJawaban(nilai, nilai_maks)
    N-->>A: di luar batas berarti 422 [N1]
    A->>D: simpan nilai, versi + 1, kirim notifikasi
    A-->>C: jawaban terbaru
    C-->>B: 200 JSON
```

Setiap perubahan data penting memakai kolom `versi` (optimistic locking). Bila dua orang menyimpan dari data yang sama,
penyimpanan kedua ditolak dengan 409 sehingga tidak ada perubahan yang tertimpa diam-diam.
