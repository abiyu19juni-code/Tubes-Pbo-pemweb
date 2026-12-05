-- Jalankan setelah memuat docs/skema-database.sql di database ELMA khusus pengujian.
CREATE TEMPORARY TABLE uji_skema_presensi (
    kasus VARCHAR(100) NOT NULL,
    lulus BOOLEAN NOT NULL CHECK (lulus = TRUE)
);

START TRANSACTION;
INSERT INTO pengguna (id, username, password_hash, nama, peran) VALUES
    ('uji_presensi_g', 'uji_presensi_g', 'fixture', 'Guru Uji Presensi', 'guru'),
    ('uji_presensi_s', 'uji_presensi_s', 'fixture', 'Siswa Uji Presensi', 'siswa'),
    ('uji_presensi_o', 'uji_presensi_o', 'fixture', 'Orang Tua Uji Presensi', 'ortu');
INSERT INTO rombel (id, nama, tingkat, tahun_ajaran) VALUES
    ('uji_presensi_r', 'Rombel Uji Presensi', 'XI', '2026/2027');
INSERT INTO mapel (id, nama_kelas, mapel, guru_id, rombel_id, tahun_ajaran, semester) VALUES
    ('uji_presensi_m', 'Rombel Uji Presensi', 'Matematika', 'uji_presensi_g', 'uji_presensi_r', '2026/2027', 'Ganjil');
INSERT INTO jadwal (id, rombel_id, mapel_id, hari, mulai, selesai) VALUES
    ('uji_slot_a', 'uji_presensi_r', 'uji_presensi_m', 1, '07:00', '08:00'),
    ('uji_slot_b', 'uji_presensi_r', 'uji_presensi_m', 1, '08:00', '09:00');
INSERT INTO presensi_pertemuan (id, mapel_id, jadwal_id, slot_asal, tanggal, jam_mulai, jam_selesai) VALUES
    ('uji_sesi_a', 'uji_presensi_m', 'uji_slot_a', 'uji_slot_a', '2026-11-02', '07:00', '08:00'),
    ('uji_sesi_b', 'uji_presensi_m', 'uji_slot_b', 'uji_slot_b', '2026-11-02', '08:00', '09:00'),
    ('uji_sesi_lama', 'uji_presensi_m', NULL, NULL, '2026-11-02', NULL, NULL);

INSERT INTO uji_skema_presensi (kasus, lulus)
SELECT 'Dua sesi dan satu arsip tanpa jam dapat disimpan', COUNT(*) = 3
FROM presensi_pertemuan WHERE mapel_id = 'uji_presensi_m';

UPDATE jadwal SET mulai = '10:00', selesai = '11:00' WHERE id = 'uji_slot_a';
INSERT IGNORE INTO presensi_pertemuan (id, mapel_id, jadwal_id, slot_asal, tanggal, jam_mulai, jam_selesai) VALUES
    ('uji_ganda', 'uji_presensi_m', 'uji_slot_a', 'uji_slot_alternatif', '2026-11-02', '10:00', '11:00');
INSERT INTO uji_skema_presensi VALUES ('Satu jadwal per tanggal meski jam berubah', ROW_COUNT() = 0);

DELETE FROM jadwal WHERE id = 'uji_slot_a';
INSERT INTO uji_skema_presensi (kasus, lulus)
SELECT 'Hapus jadwal mempertahankan identitas dan jam asli',
       jadwal_id IS NULL AND slot_asal = 'uji_slot_a' AND jam_mulai = '07:00:00' AND jam_selesai = '08:00:00'
FROM presensi_pertemuan WHERE id = 'uji_sesi_a';

INSERT IGNORE INTO presensi_pertemuan (id, mapel_id, slot_asal, tanggal, jam_mulai, jam_selesai) VALUES
    ('uji_ganda', 'uji_presensi_m', 'uji_slot_a', '2026-11-02', '10:00', '11:00');
INSERT INTO uji_skema_presensi VALUES ('Slot asal tetap unik setelah jadwal dihapus', ROW_COUNT() = 0);

INSERT IGNORE INTO presensi_pertemuan (id, mapel_id, tanggal) VALUES
    ('uji_ganda', 'uji_presensi_m', '2026-11-02');
INSERT INTO uji_skema_presensi VALUES ('Arsip tanpa slot hanya satu per tanggal', ROW_COUNT() = 0);

INSERT INTO jadwal (id, rombel_id, mapel_id, hari, mulai, selesai) VALUES
    ('uji_slot_baru', 'uji_presensi_r', 'uji_presensi_m', 1, '07:00', '08:00');
UPDATE presensi_pertemuan SET jadwal_id = 'uji_slot_baru' WHERE id = 'uji_sesi_a';
INSERT INTO notifikasi (id, penerima_id, pesan, tujuan, mapel_id, anak_id, pertemuan_id) VALUES
    ('uji_notif', 'uji_presensi_o', 'Absen pada sesi pertama', 'presensi', 'uji_presensi_m', 'uji_presensi_s', 'uji_sesi_a');
INSERT INTO uji_skema_presensi (kasus, lulus)
SELECT 'Jadwal pengganti dan notifikasi merujuk satu pertemuan asli',
    p.slot_asal = 'uji_slot_a' AND p.jadwal_id = 'uji_slot_baru'
FROM notifikasi n JOIN presensi_pertemuan p ON p.id = n.pertemuan_id WHERE n.id = 'uji_notif';

DELETE FROM presensi_pertemuan WHERE id = 'uji_sesi_a';
INSERT INTO uji_skema_presensi (kasus, lulus)
SELECT 'Hapus pertemuan mengosongkan rujukan notifikasi', pertemuan_id IS NULL
FROM notifikasi WHERE id = 'uji_notif';

-- sesi dari jadwal yang dikirim tanpa slot_asal: slot asal diisi dari jadwal, jadi sesi lain di hari itu tetap diterima
INSERT INTO jadwal (id, rombel_id, mapel_id, hari, mulai, selesai) VALUES
    ('uji_slot_c', 'uji_presensi_r', 'uji_presensi_m', 2, '07:00', '08:00');
INSERT INTO presensi_pertemuan (id, mapel_id, jadwal_id, tanggal, jam_mulai, jam_selesai) VALUES
    ('uji_tanpa_slot_1', 'uji_presensi_m', 'uji_slot_b', '2026-11-03', '08:00', '09:00'),
    ('uji_tanpa_slot_2', 'uji_presensi_m', 'uji_slot_c', '2026-11-03', '07:00', '08:00');
INSERT INTO uji_skema_presensi (kasus, lulus)
SELECT 'Sesi dari jadwal tanpa slot asal mencatat jadwalnya sebagai slot asal',
       SUM(slot_asal = jadwal_id AND kunci_slot = jadwal_id) = 2
FROM presensi_pertemuan WHERE id IN ('uji_tanpa_slot_1', 'uji_tanpa_slot_2');

INSERT INTO uji_skema_presensi (kasus, lulus)
SELECT 'Kedelapan skenario menghasilkan hasil yang diperiksa', COUNT(*) = 8 FROM uji_skema_presensi;

SELECT kasus, lulus FROM uji_skema_presensi;
ROLLBACK;
DROP TEMPORARY TABLE uji_skema_presensi;
