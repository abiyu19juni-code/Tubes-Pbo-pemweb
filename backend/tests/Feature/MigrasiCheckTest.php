<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\DatabaseTruncation;
use Illuminate\Support\Facades\DB;
use ReflectionClassConstant;
use RuntimeException;
use Tests\TestCase;

/**
 * Migrasi CHECK pada database lama: DDL MariaDB tidak ikut transaksi, jadi tes ini memakai truncation,
 * bukan RefreshDatabase. Jalankan dengan DB_CONNECTION=mariadb DB_DATABASE=elma_uji php artisan test
 */
final class MigrasiCheckTest extends TestCase
{
    use DatabaseTruncation;

    public function test_data_lama_yang_melanggar_menghentikan_migrasi_tanpa_memasang_apa_pun_lalu_bisa_dilanjutkan(): void
    {
        if (! in_array(DB::getDriverName(), ['mariadb', 'mysql'], true)) {
            $this->markTestSkipped('CHECK hanya dipasang di MariaDB/MySQL.');
        }
        $migrasi = require database_path('migrations/2026_12_06_000003_add_elma_check_constraints.php');
        $semua = array_merge(...array_map('array_keys', array_values((new ReflectionClassConstant($migrasi, 'CHECKS'))->getValue())));
        $migrasi->down();
        $this->assertSame([], $this->terpasang($semua));

        DB::table('pengguna')->insert(['id' => 'g1', 'username' => 'g1', 'password_hash' => 'x', 'nama' => 'Guru', 'peran' => 'guru', 'hubungan' => 'ayah']);
        DB::table('mapel')->insert(['id' => 'm1', 'nama_kelas' => 'XI A', 'mapel' => 'Matematika', 'guru_id' => 'g1', 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil', 'kkm' => 150]);
        try {
            $migrasi->up();
            $this->fail('Migrasi seharusnya berhenti karena data lama melanggar CHECK.');
        } catch (RuntimeException $galat) {
            $this->assertStringContainsString('pengguna_hubungan_ortu (pengguna): 1 baris', $galat->getMessage());
            $this->assertStringContainsString('mapel_kkm (mapel): 1 baris', $galat->getMessage());
        }
        $this->assertSame([], $this->terpasang($semua), 'Tidak boleh ada CHECK yang terpasang sebagian.');

        // data diperbaiki, dan satu CHECK sudah ada seperti sisa migrasi lama yang gagal di tengah
        DB::table('pengguna')->where('id', 'g1')->update(['hubungan' => null]);
        DB::table('mapel')->where('id', 'm1')->update(['kkm' => 75]);
        DB::statement('ALTER TABLE `pengaturan` ADD CONSTRAINT `pengaturan_satu_baris` CHECK (id = 1)');
        $migrasi->up();
        $this->assertEqualsCanonicalizing($semua, $this->terpasang($semua));
    }

    /**
     * DatabaseTruncation mengosongkan tabel sebelum tes, bukan sesudahnya; hapus data tes ini agar database tetap kosong.
     */
    protected function tearDown(): void
    {
        if (in_array(DB::getDriverName(), ['mariadb', 'mysql'], true)) {
            DB::table('mapel')->where('id', 'm1')->delete();
            DB::table('pengguna')->where('id', 'g1')->delete();
        }
        parent::tearDown();
    }

    /**
     * @param  list<string>  $nama
     * @return list<string>
     */
    private function terpasang(array $nama): array
    {
        return DB::table('information_schema.table_constraints')
            ->where('constraint_schema', DB::getDatabaseName())
            ->where('constraint_type', 'CHECK')
            ->whereIn('constraint_name', $nama)
            ->pluck('constraint_name')
            ->all();
    }
}
