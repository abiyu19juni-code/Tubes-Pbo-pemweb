<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * CHECK dari docs/skema-database.sql. SQLite (tes bawaan) tidak bisa menambah CHECK lewat ALTER TABLE,
 * jadi hanya dipasang di MariaDB/MySQL; tes ConstraintDatabaseTest berjalan di sana.
 */
return new class extends Migration
{
    /**
     * @var array<string, array<string, string>>
     */
    private const CHECKS = [
        'pengaturan' => [
            'pengaturan_satu_baris' => 'id = 1',
            'pengaturan_format_tahun' => "tahun_ajaran REGEXP '^[0-9]{4}/[0-9]{4}$'",
        ],
        'pengguna' => [
            'pengguna_hubungan_ortu' => "hubungan IS NULL OR peran = 'ortu'",
        ],
        'mapel' => [
            'mapel_kkm' => 'kkm BETWEEN 1 AND 100',
        ],
        'jadwal' => [
            'jadwal_hari' => 'hari BETWEEN 1 AND 6',
            'jadwal_jam' => 'mulai < selesai',
        ],
        'materi' => [
            // berkas_nama, bukan berkas_path: impor cadangan menyimpan materi yang berkasnya hilang lalu melaporkannya
            'materi_isi' => "(jenis = 'tautan' AND tautan IS NOT NULL) OR (jenis = 'berkas' AND berkas_nama IS NOT NULL)",
        ],
        'tugas' => [
            'tugas_nilai_maks' => 'nilai_maks BETWEEN 1 AND 100',
        ],
        'jawaban' => [
            'jawaban_ada_isi' => 'teks IS NOT NULL OR tautan IS NOT NULL OR berkas_nama IS NOT NULL',
        ],
        'kuis' => [
            'kuis_waktu' => 'dibuka < ditutup',
            'kuis_durasi' => 'durasi_menit BETWEEN 1 AND 300',
        ],
        'kuis_soal' => [
            'kuis_soal_kunci' => 'kunci BETWEEN 0 AND 3',
        ],
        'kuis_percobaan' => [
            'kuis_percobaan_skor' => 'skor IS NULL OR skor <= 100',
        ],
        'kuis_jawaban' => [
            'kuis_jawaban_pilihan' => 'pilihan IS NULL OR pilihan BETWEEN 0 AND 3',
        ],
        'presensi_pertemuan' => [
            'presensi_slot_tidak_kosong' => "slot_asal IS NULL OR slot_asal <> ''",
            'presensi_jam' => '(jam_mulai IS NULL AND jam_selesai IS NULL) OR (jam_mulai IS NOT NULL AND jam_selesai IS NOT NULL AND jam_mulai < jam_selesai)',
        ],
    ];

    /**
     * DDL MariaDB/MySQL tidak bisa di-rollback, jadi data lama diperiksa dulu untuk semua CHECK sebelum satu pun
     * dipasang, dan CHECK yang sudah ada dilewati agar migrasi yang sempat gagal sebagian bisa dijalankan ulang.
     */
    public function up(): void
    {
        if (! $this->didukung()) {
            return;
        }
        $terpasang = $this->terpasang();
        $pelanggaran = [];
        foreach (self::CHECKS as $tabel => $daftar) {
            foreach ($daftar as $nama => $syarat) {
                if (in_array($nama, $terpasang, true)) {
                    continue;
                }
                $jumlah = DB::table($tabel)->whereRaw("NOT ({$syarat})")->count();
                if ($jumlah > 0) {
                    $pelanggaran[] = "{$nama} ({$tabel}): {$jumlah} baris";
                }
            }
        }
        if ($pelanggaran !== []) {
            throw new RuntimeException(
                "Perbaiki data yang melanggar aturan skema sebelum migrasi dijalankan ulang:\n- ".implode("\n- ", $pelanggaran)
            );
        }
        foreach (self::CHECKS as $tabel => $daftar) {
            foreach ($daftar as $nama => $syarat) {
                if (! in_array($nama, $terpasang, true)) {
                    DB::statement("ALTER TABLE `{$tabel}` ADD CONSTRAINT `{$nama}` CHECK ({$syarat})");
                }
            }
        }
    }

    public function down(): void
    {
        if (! $this->didukung()) {
            return;
        }
        $terpasang = $this->terpasang();
        foreach (self::CHECKS as $tabel => $daftar) {
            foreach (array_keys($daftar) as $nama) {
                if (in_array($nama, $terpasang, true)) {
                    DB::statement("ALTER TABLE `{$tabel}` DROP CONSTRAINT `{$nama}`");
                }
            }
        }
    }

    /**
     * @return list<string>
     */
    private function terpasang(): array
    {
        return DB::table('information_schema.table_constraints')
            ->where('constraint_schema', DB::getDatabaseName())
            ->where('constraint_type', 'CHECK')
            ->pluck('constraint_name')
            ->all();
    }

    private function didukung(): bool
    {
        return in_array(DB::getDriverName(), ['mariadb', 'mysql'], true);
    }
};
