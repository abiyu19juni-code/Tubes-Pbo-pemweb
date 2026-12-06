<?php

namespace Tests\Feature;

use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * CHECK dari skema hanya ada di MariaDB/MySQL. Jalankan dengan:
 * DB_CONNECTION=mariadb DB_DATABASE=elma_uji php artisan test
 */
final class ConstraintDatabaseTest extends TestCase
{
    use RefreshDatabase;

    public function test_database_menolak_data_di_luar_aturan_skema(): void
    {
        if (! in_array(DB::getDriverName(), ['mariadb', 'mysql'], true)) {
            $this->markTestSkipped('CHECK hanya dipasang di MariaDB/MySQL.');
        }
        DB::table('pengguna')->insert(['id' => 'g1', 'username' => 'g1', 'password_hash' => 'x', 'nama' => 'Guru', 'peran' => 'guru']);
        DB::table('rombel')->insert(['id' => 'r1', 'nama' => 'XI A', 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027']);
        $mapel = ['nama_kelas' => 'XI A', 'mapel' => 'Matematika', 'guru_id' => 'g1', 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil'];
        DB::table('mapel')->insert(['id' => 'm1', 'kkm' => 75] + $mapel);

        // kunci = nama constraint yang harus menolak, agar kasus tidak lulus karena galat lain (kolom wajib, kunci asing)
        $ditolak = [
            'pengaturan_satu_baris' => fn () => DB::table('pengaturan')->insert(['id' => 2, 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil']),
            'pengaturan_format_tahun' => fn () => DB::table('pengaturan')->insert(['id' => 1, 'tahun_ajaran' => '2026-2027', 'semester' => 'Ganjil']),
            'pengguna_hubungan_ortu' => fn () => DB::table('pengguna')->insert(['id' => 'g2', 'username' => 'g2', 'password_hash' => 'x', 'nama' => 'G', 'peran' => 'guru', 'hubungan' => 'ayah']),
            'mapel_kkm' => fn () => DB::table('mapel')->insert(['id' => 'm2', 'kkm' => 150, 'mapel' => 'Fisika'] + $mapel),
            'jadwal_hari' => fn () => DB::table('jadwal')->insert(['id' => 'j1', 'mapel_id' => 'm1', 'rombel_id' => 'r1', 'hari' => 9, 'mulai' => '07:00', 'selesai' => '08:00']),
            'jadwal_jam' => fn () => DB::table('jadwal')->insert(['id' => 'j2', 'mapel_id' => 'm1', 'rombel_id' => 'r1', 'hari' => 1, 'mulai' => '10:00', 'selesai' => '08:00']),
            'materi_isi' => fn () => DB::table('materi')->insert(['id' => 'mt1', 'mapel_id' => 'm1', 'judul' => 'Bab 1', 'jenis' => 'tautan']),
            'tugas_nilai_maks' => fn () => DB::table('tugas')->insert(['id' => 't1', 'mapel_id' => 'm1', 'judul' => 'T', 'deskripsi' => 'D', 'tenggat' => '2026-12-31 10:00:00', 'nilai_maks' => 0]),
            'kuis_waktu' => fn () => DB::table('kuis')->insert(['id' => 'q1', 'mapel_id' => 'm1', 'judul' => 'Q', 'dibuka' => '2026-12-10 10:00:00', 'ditutup' => '2026-12-10 09:00:00', 'durasi_menit' => 30]),
            'presensi_jam' => fn () => DB::table('presensi_pertemuan')->insert(['id' => 'p1', 'mapel_id' => 'm1', 'tanggal' => '2026-11-02', 'jam_mulai' => '10:00', 'jam_selesai' => '08:00']),
        ];
        $diterima = [];
        foreach ($ditolak as $constraint => $sisip) {
            try {
                $sisip();
                $diterima[] = $constraint;
            } catch (QueryException $galat) {
                $this->assertStringContainsString($constraint, $galat->getMessage());
            }
        }
        $this->assertSame([], $diterima, 'Database menerima data yang seharusnya ditolak.');

        // materi berkas yang berkasnya hilang saat impor tetap boleh tersimpan (dilaporkan, bukan ditolak)
        DB::table('materi')->insert(['id' => 'mt2', 'mapel_id' => 'm1', 'judul' => 'Bab 2', 'jenis' => 'berkas', 'berkas_nama' => 'bab2.pdf']);
        $this->assertDatabaseHas('materi', ['id' => 'mt2', 'berkas_path' => null]);
    }
}
