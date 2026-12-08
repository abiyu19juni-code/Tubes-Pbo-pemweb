-- =====================================================================================================
-- ELMA — Skema database MySQL 8 / MariaDB 10.6+
-- Diturunkan dari struktur data prototipe frontend (localStorage 'lms_db_v2'). Database sebenarnya dibuat lewat
-- migrasi Laravel di backend/database/migrations, yang berisi tabel dan constraint yang sama. Daftar di dalam objek (mis. members[], balas[], data{}) dipecah menjadi tabel relasi.
-- Aturan bisnis yang dijaga di sini dirujuk dengan kode dari docs/aturan-bisnis.md (mis. [U1], [T7]).
--
-- Perilaku hapus (keputusan PR #18):
--   * data milik siswa (jawaban, percobaan kuis, presensi, progres) ON DELETE CASCADE
--   * penulis forum/balasan/komentar/pengumuman ON DELETE SET NULL → ditampilkan "Akun dihapus" [U14]
--   * guru pengampu ON DELETE RESTRICT → guru yang masih mengampu tidak bisa dihapus [U12]
--
-- Setiap tabel yang bisa diubah dari dua tempat sekaligus punya kolom `versi` untuk optimistic locking:
--   UPDATE ... SET ..., versi = versi + 1 WHERE id = ? AND versi = ?  → 0 baris = HTTP 409 [B4]
-- =====================================================================================================

SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS elma CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE elma;

-- -----------------------------------------------------------------------------------------------------
-- Pengaturan sekolah: satu baris (frontend: db.set)
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE pengaturan (
    id              TINYINT      NOT NULL PRIMARY KEY DEFAULT 1,
    tahun_ajaran    CHAR(9)      NOT NULL,                       -- '2026/2027'
    semester        ENUM('Ganjil','Genap') NOT NULL,
    CONSTRAINT pengaturan_satu_baris CHECK (id = 1),
    CONSTRAINT pengaturan_format_tahun CHECK (tahun_ajaran REGEXP '^[0-9]{4}/[0-9]{4}$')
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Pengguna: admin, guru, siswa, orang tua (frontend: db.users)
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE pengguna (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    username        VARCHAR(50)  NOT NULL,                       -- [U1] tanpa spasi (dicek di aplikasi)
    password_hash   VARCHAR(255) NOT NULL,                       -- [B7] password_hash(), BUKAN teks asli
    remember_token  VARCHAR(100) NULL,                           -- Token sesi ingat perangkat Laravel
    nama            VARCHAR(100) NOT NULL,
    peran           ENUM('admin','guru','siswa','ortu') NOT NULL,
    nis_nip         VARCHAR(30)  NULL,                           -- [U3] NIS siswa / NIP guru
    jenis_kelamin   ENUM('L','P') NULL,
    tempat_lahir    VARCHAR(60)  NULL,
    tanggal_lahir   DATE         NULL,                           -- [U5] tidak di masa depan (dicek di aplikasi)
    hp              VARCHAR(20)  NULL,                           -- [U4]
    email           VARCHAR(120) NULL,
    alamat          VARCHAR(255) NULL,
    hubungan        ENUM('ayah','ibu','wali') NULL,              -- [U6] khusus orang tua
    minta_reset_at  DATETIME     NULL,                           -- [U8] permintaan lupa password
    login_pertama   DATETIME     NULL,
    login_terakhir  DATETIME     NULL,
    foto_path       VARCHAR(255) NULL,                           -- [U10] jpg/png/webp ≤ 2 MB
    dibuat_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    versi           INT          NOT NULL DEFAULT 0,
    -- collation _ci membuat keunikan tidak membedakan huruf besar-kecil [U1]
    UNIQUE KEY pengguna_username (username),
    UNIQUE KEY pengguna_nis_nip (nis_nip),                      -- NULL boleh banyak
    CONSTRAINT pengguna_hubungan_ortu CHECK (hubungan IS NULL OR peran = 'ortu')
) ENGINE=InnoDB;

-- Anak dari akun orang tua (frontend: users[].anak[])
CREATE TABLE orang_tua_anak (
    ortu_id         VARCHAR(32)  NOT NULL,
    siswa_id        VARCHAR(32)  NOT NULL,
    PRIMARY KEY (ortu_id, siswa_id),
    FOREIGN KEY (ortu_id)  REFERENCES pengguna(id) ON DELETE CASCADE,
    FOREIGN KEY (siswa_id) REFERENCES pengguna(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Rombel (kelas) dan anggotanya (frontend: db.rombel)
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE rombel (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    nama            VARCHAR(50)  NOT NULL,                       -- 'XI IPA 1'
    tingkat         VARCHAR(10)  NOT NULL,                       -- 'X', 'XI', 'XII'
    tahun_ajaran    CHAR(9)      NOT NULL,
    wali_id         VARCHAR(32)  NULL,                           -- [U11] mengunci peran guru ini
    versi           INT          NOT NULL DEFAULT 0,
    UNIQUE KEY rombel_nama_per_tahun (nama, tahun_ajaran),       -- [K1]
    UNIQUE KEY satu_wali_per_tahun (wali_id, tahun_ajaran),      -- [K1a] NULL (belum ada wali) boleh berulang
    FOREIGN KEY (wali_id) REFERENCES pengguna(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE rombel_anggota (
    rombel_id       VARCHAR(32)  NOT NULL,
    siswa_id        VARCHAR(32)  NOT NULL,
    tahun_ajaran    CHAR(9)      NOT NULL,                       -- disalin dari rombel agar [K2] bisa dijaga
    semester        ENUM('Ganjil','Genap') NOT NULL,             -- frontend: rombel.anggotaSemester[sem]
    PRIMARY KEY (rombel_id, siswa_id, semester),
    UNIQUE KEY satu_rombel_per_semester (siswa_id, tahun_ajaran, semester),   -- [K2] boleh pindah rombel di Genap
    FOREIGN KEY (rombel_id) REFERENCES rombel(id)   ON DELETE CASCADE,
    FOREIGN KEY (siswa_id)  REFERENCES pengguna(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Wali kelas per semester untuk rapor arsip [R3a] (frontend: rombel.waliSemester[sem] = { id, nama }).
-- rombel.wali_id tetap wali saat ini; baris ini disalin saat semester aktif diganti, jadi mengganti wali
-- sesudahnya tidak mengubah rapor semester yang sudah ditutup.
CREATE TABLE rombel_wali_semester (
    rombel_id       VARCHAR(32)  NOT NULL,
    semester        ENUM('Ganjil','Genap') NOT NULL,
    wali_id         VARCHAR(32)  NULL,                           -- NULL = semester itu tanpa wali
    nama_wali       VARCHAR(100) NULL,                           -- nama saat semester ditutup, untuk cetak rapor
    PRIMARY KEY (rombel_id, semester),
    FOREIGN KEY (rombel_id) REFERENCES rombel(id)   ON DELETE CASCADE,
    FOREIGN KEY (wali_id)   REFERENCES pengguna(id) ON DELETE RESTRICT   -- [U12] wali arsip tidak bisa dihapus
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Mata pelajaran per kelas per semester (frontend: db.classes)
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE mapel (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    nama_kelas      VARCHAR(50)  NOT NULL,                       -- frontend: nama
    mapel           VARCHAR(80)  NOT NULL,
    guru_id         VARCHAR(32)  NOT NULL,
    rombel_id       VARCHAR(32)  NULL,                           -- [K9] hapus rombel → mapel tetap, tak terhubung
    tahun_ajaran    CHAR(9)      NOT NULL,
    semester        ENUM('Ganjil','Genap') NOT NULL,
    kkm             TINYINT UNSIGNED NOT NULL DEFAULT 75,
    versi           INT          NOT NULL DEFAULT 0,
    KEY mapel_semester (tahun_ajaran, semester),
    -- [K4a] collation _ci sudah tidak membedakan huruf besar-kecil; backend tetap trim nama sebelum menyimpan
    UNIQUE KEY mapel_unik_per_periode (nama_kelas, mapel, tahun_ajaran, semester),
    CONSTRAINT mapel_kkm CHECK (kkm BETWEEN 1 AND 100),          -- [K5]
    FOREIGN KEY (guru_id)   REFERENCES pengguna(id) ON DELETE RESTRICT,   -- [U12]
    FOREIGN KEY (rombel_id) REFERENCES rombel(id)   ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE mapel_anggota (
    mapel_id        VARCHAR(32)  NOT NULL,
    siswa_id        VARCHAR(32)  NOT NULL,
    PRIMARY KEY (mapel_id, siswa_id),
    FOREIGN KEY (mapel_id) REFERENCES mapel(id)    ON DELETE CASCADE,
    FOREIGN KEY (siswa_id) REFERENCES pengguna(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Jadwal pelajaran (frontend: db.jadwal)
-- [J2] [J3] bentrok dicek di aplikasi (butuh logika irisan jam lintas baris)
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE jadwal (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    rombel_id       VARCHAR(32)  NOT NULL,
    mapel_id        VARCHAR(32)  NOT NULL,
    hari            TINYINT UNSIGNED NOT NULL,                   -- 1 = Senin … 6 = Sabtu
    mulai           TIME         NOT NULL,
    selesai         TIME         NOT NULL,
    CONSTRAINT jadwal_hari CHECK (hari BETWEEN 1 AND 6),         -- [J1]
    CONSTRAINT jadwal_jam  CHECK (mulai < selesai),              -- [J1]
    KEY jadwal_hari_rombel (hari, rombel_id),
    FOREIGN KEY (rombel_id) REFERENCES rombel(id) ON DELETE CASCADE,   -- [K9]
    FOREIGN KEY (mapel_id)  REFERENCES mapel(id)  ON DELETE CASCADE    -- [K8]
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Materi dan progres siswa (frontend: db.materi, materi[].lihat[], materi[].done[])
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE materi (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    mapel_id        VARCHAR(32)  NOT NULL,
    judul           VARCHAR(150) NOT NULL,
    jenis           ENUM('berkas','tautan') NOT NULL,
    tautan          VARCHAR(500) NULL,                           -- [B2] hanya http(s)://
    berkas_nama     VARCHAR(255) NULL,                           -- nama asli untuk ditampilkan
    berkas_path     VARCHAR(255) NULL,                           -- [B1] lokasi di penyimpanan server
    dibuat_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT materi_isi CHECK ((jenis = 'tautan' AND tautan IS NOT NULL) OR (jenis = 'berkas' AND berkas_nama IS NOT NULL)),  -- nama, bukan path: impor boleh mencatat berkas yang hilang
    FOREIGN KEY (mapel_id) REFERENCES mapel(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE materi_progres (
    materi_id       VARCHAR(32)  NOT NULL,
    siswa_id        VARCHAR(32)  NOT NULL,
    dilihat_at      DATETIME     NOT NULL,                       -- [M2] wajib dibuka dulu
    selesai_at      DATETIME     NULL,
    PRIMARY KEY (materi_id, siswa_id),
    FOREIGN KEY (materi_id) REFERENCES materi(id)   ON DELETE CASCADE,   -- [M4]
    FOREIGN KEY (siswa_id)  REFERENCES pengguna(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Tugas, jawaban, dan komentar privat (frontend: db.tugas, db.kumpul, kumpul[].kom[])
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE tugas (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    mapel_id        VARCHAR(32)  NOT NULL,
    judul           VARCHAR(150) NOT NULL,
    deskripsi       TEXT         NOT NULL,
    tenggat         DATETIME     NOT NULL,                       -- [T1] di masa depan saat dibuat/diubah
    nilai_maks      TINYINT UNSIGNED NOT NULL DEFAULT 100,       -- [T2] [T3]
    lampiran_nama   VARCHAR(255) NULL,
    lampiran_path   VARCHAR(255) NULL,
    tenggat_diingatkan BOOLEAN   NOT NULL DEFAULT FALSE,         -- [T4] pengingat ≤ 24 jam, sekali
    versi           INT          NOT NULL DEFAULT 0,
    CONSTRAINT tugas_nilai_maks CHECK (nilai_maks BETWEEN 1 AND 100),
    FOREIGN KEY (mapel_id) REFERENCES mapel(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE jawaban (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    tugas_id        VARCHAR(32)  NOT NULL,
    siswa_id        VARCHAR(32)  NOT NULL,
    teks            TEXT         NULL,
    tautan          VARCHAR(500) NULL,                           -- [B2]
    berkas_nama     VARCHAR(255) NULL,
    berkas_path     VARCHAR(255) NULL,                           -- [B1] frontend: fileId
    dikumpulkan_at  DATETIME     NOT NULL,
    terlambat       BOOLEAN      NOT NULL,                       -- [T7] ditetapkan sekali saat dikumpulkan
    status          ENUM('terkumpul','terlambat','sudah dinilai') NOT NULL,
    nilai           TINYINT UNSIGNED NULL,                       -- [N1] 0..tugas.nilai_maks (dicek di aplikasi)
    umpan_balik     TEXT         NULL,
    versi           INT          NOT NULL DEFAULT 0,             -- [B4] mencegah nilai tertimpa dari tab lama
    UNIQUE KEY satu_jawaban_per_siswa (tugas_id, siswa_id),
    CONSTRAINT jawaban_ada_isi CHECK (teks IS NOT NULL OR tautan IS NOT NULL OR berkas_nama IS NOT NULL),   -- [T5] nama, bukan path (lihat materi_isi)
    FOREIGN KEY (tugas_id) REFERENCES tugas(id)    ON DELETE CASCADE,  -- [T10]
    FOREIGN KEY (siswa_id) REFERENCES pengguna(id) ON DELETE CASCADE   -- [U13]
) ENGINE=InnoDB;

CREATE TABLE komentar_jawaban (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    jawaban_id      VARCHAR(32)  NOT NULL,
    penulis_id      VARCHAR(32)  NULL,                           -- [U14] NULL = "Akun dihapus"
    isi             TEXT         NOT NULL,
    dibuat_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (jawaban_id) REFERENCES jawaban(id)  ON DELETE CASCADE,
    FOREIGN KEY (penulis_id) REFERENCES pengguna(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Kuis (frontend: db.kuis, kuis[].soal[], db.kuisJ)
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE kuis (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    mapel_id        VARCHAR(32)  NOT NULL,
    judul           VARCHAR(150) NOT NULL,
    dibuka          DATETIME     NOT NULL,
    ditutup         DATETIME     NOT NULL,
    durasi_menit    SMALLINT UNSIGNED NOT NULL,
    acak            BOOLEAN      NOT NULL DEFAULT FALSE,         -- [Q11]
    tampilkan_nilai BOOLEAN      NOT NULL DEFAULT TRUE,          -- [Q9] [A3]
    izinkan_tinjauan BOOLEAN     NOT NULL DEFAULT TRUE,          -- [Q9] [Q10]
    versi           INT          NOT NULL DEFAULT 0,
    CONSTRAINT kuis_waktu  CHECK (dibuka < ditutup),             -- [Q2]
    CONSTRAINT kuis_durasi CHECK (durasi_menit BETWEEN 1 AND 300),   -- [Q2]
    FOREIGN KEY (mapel_id) REFERENCES mapel(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE kuis_soal (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    kuis_id         VARCHAR(32)  NOT NULL,
    urutan          SMALLINT UNSIGNED NOT NULL,                  -- urutan asli buatan guru (mulai 0)
    pertanyaan      TEXT         NOT NULL,
    opsi_a          VARCHAR(500) NOT NULL,                       -- [Q1] empat pilihan wajib terisi
    opsi_b          VARCHAR(500) NOT NULL,
    opsi_c          VARCHAR(500) NOT NULL,
    opsi_d          VARCHAR(500) NOT NULL,
    kunci           TINYINT UNSIGNED NOT NULL,                   -- 0 = A … 3 = D
    UNIQUE KEY kuis_soal_urutan (kuis_id, urutan),
    CONSTRAINT kuis_soal_kunci CHECK (kunci BETWEEN 0 AND 3),
    FOREIGN KEY (kuis_id) REFERENCES kuis(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE kuis_percobaan (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    kuis_id         VARCHAR(32)  NOT NULL,
    siswa_id        VARCHAR(32)  NOT NULL,
    mulai_at        DATETIME     NOT NULL,                       -- [Q4] waktu SERVER
    selesai_at      DATETIME     NULL,                           -- [Q6] diisi otomatis saat waktu habis
    urutan_tampil   JSON         NOT NULL,                       -- [Q11] mis. [2,0,1]
    skor            TINYINT UNSIGNED NULL,                       -- [Q7] 0..100
    UNIQUE KEY satu_percobaan (kuis_id, siswa_id),               -- [Q5]
    CONSTRAINT kuis_percobaan_skor CHECK (skor IS NULL OR skor <= 100),
    FOREIGN KEY (kuis_id)  REFERENCES kuis(id)     ON DELETE CASCADE,   -- [Q13]
    FOREIGN KEY (siswa_id) REFERENCES pengguna(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE kuis_jawaban (
    percobaan_id    VARCHAR(32)  NOT NULL,
    soal_id         BIGINT UNSIGNED NOT NULL,
    pilihan         TINYINT UNSIGNED NULL,                       -- NULL = tidak dijawab
    PRIMARY KEY (percobaan_id, soal_id),
    CONSTRAINT kuis_jawaban_pilihan CHECK (pilihan IS NULL OR pilihan BETWEEN 0 AND 3),
    FOREIGN KEY (percobaan_id) REFERENCES kuis_percobaan(id) ON DELETE CASCADE,
    FOREIGN KEY (soal_id)      REFERENCES kuis_soal(id)      ON DELETE CASCADE
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Presensi (frontend: db.presensi, presensi[].data{}, presensi[].ket{})
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE presensi_pertemuan (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    mapel_id        VARCHAR(32)  NOT NULL,
    jadwal_id       VARCHAR(32)  NULL,                           -- tautan ke jadwal aktif; NULL setelah jadwal dihapus
    slot_asal       VARCHAR(32)  NULL,                           -- [P6] frontend: slot; identitas asli tetap disimpan
    kunci_slot      VARCHAR(32)  AS (COALESCE(slot_asal, '')) STORED,
    tanggal         DATE         NOT NULL,                       -- [P2] tidak di masa depan (dicek di aplikasi)
    jam_mulai       TIME         NULL,                           -- frontend: jam.mulai; NULL untuk arsip tanpa data jam
    jam_selesai     TIME         NULL,                           -- jam asli, tidak ikut berubah saat jadwal diperbarui
    topik           VARCHAR(200) NULL,
    versi           INT          NOT NULL DEFAULT 0,
    UNIQUE KEY satu_pertemuan_per_slot_asal (mapel_id, tanggal, kunci_slot),  -- [P3]; satu arsip tanpa slot per hari
    UNIQUE KEY satu_pertemuan_per_jadwal (mapel_id, tanggal, jadwal_id),      -- [P3] termasuk jika jadwal berubah jam
    KEY presensi_pencarian_jam (mapel_id, tanggal, jam_mulai, jam_selesai),
    CONSTRAINT presensi_slot_tidak_kosong CHECK (slot_asal IS NULL OR slot_asal <> ''),
    CONSTRAINT presensi_jam CHECK (
        (jam_mulai IS NULL AND jam_selesai IS NULL) OR
        (jam_mulai IS NOT NULL AND jam_selesai IS NOT NULL AND jam_mulai < jam_selesai)
    ),
    FOREIGN KEY (mapel_id)  REFERENCES mapel(id)  ON DELETE CASCADE,
    FOREIGN KEY (jadwal_id) REFERENCES jadwal(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Sesi dari jadwal selalu mencatat slot asalnya. Tanpa ini kunci_slot = '' dan sesi sah lain di hari yang sama
-- tertolak oleh satu_pertemuan_per_slot_asal. Pakai trigger karena MariaDB melarang CHECK pada kolom kunci asing
-- ber-ON DELETE SET NULL (jadwal_id). Hapus jadwal (SET NULL oleh kunci asing) tidak memicu trigger.
CREATE TRIGGER presensi_slot_asal_baru BEFORE INSERT ON presensi_pertemuan FOR EACH ROW
    SET NEW.slot_asal = COALESCE(NEW.slot_asal, NEW.jadwal_id);
CREATE TRIGGER presensi_slot_asal_ubah BEFORE UPDATE ON presensi_pertemuan FOR EACH ROW
    SET NEW.slot_asal = COALESCE(OLD.slot_asal, NEW.slot_asal, NEW.jadwal_id);

CREATE TABLE presensi_siswa (
    pertemuan_id    VARCHAR(32)  NOT NULL,
    siswa_id        VARCHAR(32)  NOT NULL,
    status          ENUM('H','S','I','A') NOT NULL DEFAULT 'H',  -- [P4]
    keterangan      VARCHAR(255) NULL,
    PRIMARY KEY (pertemuan_id, siswa_id),
    FOREIGN KEY (pertemuan_id) REFERENCES presensi_pertemuan(id) ON DELETE CASCADE,
    FOREIGN KEY (siswa_id)     REFERENCES pengguna(id)           ON DELETE CASCADE   -- [U13]
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Forum mapel dan pengumuman sekolah (frontend: db.forum, forum[].balas[], db.pengumuman)
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE forum_post (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    mapel_id        VARCHAR(32)  NOT NULL,
    penulis_id      VARCHAR(32)  NULL,                           -- [U14]
    tipe            ENUM('diskusi','pengumuman') NOT NULL DEFAULT 'diskusi',   -- [F2]
    judul           VARCHAR(150) NOT NULL,
    isi             TEXT         NOT NULL,
    dibuat_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (mapel_id)   REFERENCES mapel(id)    ON DELETE CASCADE,
    FOREIGN KEY (penulis_id) REFERENCES pengguna(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE forum_balasan (
    id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    post_id         VARCHAR(32)  NOT NULL,
    penulis_id      VARCHAR(32)  NULL,                           -- [U14]
    isi             TEXT         NOT NULL,
    dibuat_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (post_id)    REFERENCES forum_post(id) ON DELETE CASCADE,   -- [F4]
    FOREIGN KEY (penulis_id) REFERENCES pengguna(id)   ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE pengumuman_sekolah (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    penulis_id      VARCHAR(32)  NULL,
    judul           VARCHAR(150) NOT NULL,
    isi             TEXT         NOT NULL,
    untuk           ENUM('semua','guru','siswa','ortu') NOT NULL DEFAULT 'semua',   -- [F1]
    dibuat_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (penulis_id) REFERENCES pengguna(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Notifikasi (frontend: db.notif) dan catatan wali kelas (frontend: db.catatan)
-- -----------------------------------------------------------------------------------------------------
CREATE TABLE notifikasi (
    id              VARCHAR(32)  NOT NULL PRIMARY KEY,
    penerima_id     VARCHAR(32)  NOT NULL,
    pesan           VARCHAR(500) NOT NULL,
    tujuan          VARCHAR(20)  NULL,                           -- halaman: tugas, forum, riwayat, presensi, …
    mapel_id        VARCHAR(32)  NULL,
    anak_id         VARCHAR(32)  NULL,                           -- notifikasi alpa: membuka presensi anak ini
    pertemuan_id    VARCHAR(32)  NULL,                           -- [P5] membuka sesi yang dirujuk
    kunci_pengingat VARCHAR(100) NULL,
    dibaca          BOOLEAN      NOT NULL DEFAULT FALSE,
    dibuat_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY notifikasi_penerima (penerima_id, dibaca, dibuat_at),
    FOREIGN KEY (penerima_id) REFERENCES pengguna(id) ON DELETE CASCADE,
    FOREIGN KEY (mapel_id)    REFERENCES mapel(id)    ON DELETE CASCADE,   -- [K8]
    FOREIGN KEY (anak_id)     REFERENCES pengguna(id) ON DELETE CASCADE,
    FOREIGN KEY (pertemuan_id) REFERENCES presensi_pertemuan(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE catatan_wali (
    siswa_id        VARCHAR(32)  NOT NULL,
    tahun_ajaran    CHAR(9)      NOT NULL,
    semester        ENUM('Ganjil','Genap') NOT NULL,
    isi             TEXT         NOT NULL,
    penulis_id      VARCHAR(32)  NULL,                           -- [R4] wali rombel atau admin
    diperbarui_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (siswa_id, tahun_ajaran, semester),              -- [R4] satu per siswa per semester
    FOREIGN KEY (siswa_id)   REFERENCES pengguna(id) ON DELETE CASCADE,
    FOREIGN KEY (penulis_id) REFERENCES pengguna(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------------------------------
-- Data awal: semester berjalan dan akun admin bawaan.
-- Hash di bawah adalah contoh; buat yang baru dengan: php -r "echo password_hash('admin123', PASSWORD_DEFAULT);"
-- -----------------------------------------------------------------------------------------------------
INSERT INTO pengaturan (id, tahun_ajaran, semester) VALUES (1, '2026/2027', 'Ganjil');
INSERT INTO pengguna (id, username, password_hash, nama, peran)
VALUES ('a1', 'admin', '$2y$10$GANTI_DENGAN_HASH_DARI_PERINTAH_DI_ATAS_______________', 'Admin Sekolah', 'admin');
