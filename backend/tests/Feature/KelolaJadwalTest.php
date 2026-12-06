<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Fase 4b: jadwal [J1]–[J4] dan data halaman Presensi. */
final class KelolaJadwalTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        DB::table('rombel')->insert([
            ['id' => 'r1', 'nama' => 'XI A', 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027', 'wali_id' => 'g1'],
            ['id' => 'r2', 'nama' => 'XI B', 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027', 'wali_id' => null],
        ]);
        DB::table('mapel')->where('id', 'k1')->update(['rombel_id' => 'r1']);
        DB::table('mapel')->insert([
            ['id' => 'k3', 'nama_kelas' => 'XI B', 'mapel' => 'Biologi', 'guru_id' => 'g1', 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil', 'kkm' => 75],
            ['id' => 'k-lama', 'nama_kelas' => 'XI B', 'mapel' => 'Kimia', 'guru_id' => 'g2', 'tahun_ajaran' => '2025/2026', 'semester' => 'Genap', 'kkm' => 75],
        ]);
        DB::table('jadwal')->insert(['id' => 'slot0', 'mapel_id' => 'k1', 'rombel_id' => 'r1', 'hari' => 1, 'mulai' => '07:00:00', 'selesai' => '08:00:00']);
    }

    public function test_admin_mengatur_jadwal_dengan_pemeriksaan_bentrok(): void
    {
        $this->masuk('adminuji');
        $tambah = fn (array $isian) => $this->postJson('/api/jadwal', $isian + ['k' => 'k2', 'r' => 'r2', 'hari' => 1, 'mulai' => '07:30', 'selesai' => '08:30']);
        $id = $tambah([])->assertCreated()->assertJsonPath('jadwal.r', 'r2')->assertJsonPath('jadwal.mulai', '07:30')->json('jadwal.id');

        $tambah(['k' => 'k1'])->assertUnprocessable()->assertJsonPath('kolom', 'k');
        $tambah(['k' => 'k-lama'])->assertUnprocessable()->assertJsonPath('kolom', 'k'); // J4
        $tambah(['hari' => 2, 'mulai' => '09:00', 'selesai' => '08:00'])->assertUnprocessable()->assertJsonPath('kolom', 'selesai'); // J1
        $tambah(['hari' => 7])->assertUnprocessable()->assertJsonPath('kolom', 'hari');
        $tambah(['mulai' => '08:00', 'selesai' => '09:00'])->assertUnprocessable() // J2
            ->assertJsonPath('galat', 'Bentrok dengan Fisika (07:30–08:30) di kelas ini.');
        $tambah(['k' => 'k3', 'mulai' => '06:30', 'selesai' => '07:15'])->assertUnprocessable() // J3
            ->assertJsonPath('kolom', 'mulai')->assertJsonPath('galat', 'Bu Sari sudah mengajar Matematika di XI A pada jam itu.');
        $tambah(['k' => 'k3', 'mulai' => '06:30', 'selesai' => '07:00'])->assertCreated(); // bersebelahan, tidak beririsan

        // mengubah jam tidak dibandingkan dengan dirinya sendiri
        $this->putJson("/api/jadwal/{$id}", ['k' => 'k2', 'r' => 'r2', 'hari' => 1, 'mulai' => '08:00', 'selesai' => '09:00'])->assertOk();
        $this->assertDatabaseHas('jadwal', ['id' => $id, 'mulai' => '08:00:00']);
        $this->deleteJson("/api/jadwal/{$id}")->assertNoContent();
        $this->deleteJson("/api/jadwal/{$id}")->assertNotFound();
        $this->putJson("/api/jadwal/{$id}", ['k' => 'k2', 'r' => 'r2', 'hari' => 1, 'mulai' => '08:00', 'selesai' => '09:00'])->assertNotFound();

        $this->masuk('gurusari');
        $tambah(['hari' => 3])->assertForbidden();
        $this->deleteJson('/api/jadwal/slot0')->assertForbidden();
    }

    public function test_jadwal_tiap_peran_sesuai_lingkupnya(): void
    {
        DB::table('jadwal')->insert(['id' => 'slot-fis', 'mapel_id' => 'k2', 'rombel_id' => 'r2', 'hari' => 2, 'mulai' => '09:00:00', 'selesai' => '10:00:00']);

        $this->masuk('adminuji');
        $this->getJson('/api/jadwal')->assertOk()->assertJsonCount(2, 'jadwal')->assertJsonMissingPath('mapel');
        $this->masuk('gurusari');
        $this->getJson('/api/jadwal')->assertOk()->assertJsonCount(1, 'jadwal')->assertJsonPath('jadwal.0.id', 'slot0')
            ->assertJsonPath('jadwal.0.selesai', '08:00');
        $this->masuk('raka');
        $this->getJson('/api/jadwal')->assertJsonCount(1, 'jadwal')->assertJsonPath('jadwal.0.id', 'slot-fis')
            ->assertJsonPath('mapel.0.id', 'k2')->assertJsonPath('pengguna.0.n', 'Pak Budi');
        $this->masuk('ortudina');
        $this->getJson('/api/jadwal')->assertJsonCount(1, 'jadwal')->assertJsonPath('jadwal.0.id', 'slot0')
            ->assertJsonPath('mapel.0.members', ['s1']);
    }

    public function test_data_halaman_presensi_per_peran(): void
    {
        $this->travelTo(Carbon::parse('2026-12-07 10:00', 'Asia/Jakarta')); // Senin
        DB::table('pengguna')->where('id', 'o1')->update(['hp' => '081234567890']);
        $this->masuk('gurusari');
        $this->putJson('/api/presensi', ['k' => 'k1', 'tgl' => '2026-12-07', 'jadwal' => 'slot0', 'topik' => 'Rasio',
            'data' => ['s1' => 'A'], 'ket' => ['s1' => 'Tanpa kabar']])->assertCreated();
        $this->getJson('/api/presensi')->assertOk()
            ->assertJsonPath('presensi.0.slot', 'slot0')->assertJsonPath('presensi.0.jam', ['mulai' => '07:00', 'selesai' => '08:00'])
            ->assertJsonPath('presensi.0.data', ['s1' => 'A'])->assertJsonPath('presensi.0.ket', ['s1' => 'Tanpa kabar'])
            ->assertJsonPath('presensi.0.versi', 0)
            ->assertJsonFragment(['id' => 'o1', 'r' => 'ortu', 'hp' => '081234567890', 'anak' => ['s1']]);

        // jadwal dihapus: pertemuan tetap dengan slot asal dan jamnya
        DB::table('jadwal')->where('id', 'slot0')->delete();
        $this->getJson('/api/presensi')->assertJsonPath('presensi.0.slot', 'slot0')->assertJsonPath('presensi.0.jam.mulai', '07:00');

        $this->masuk('ortudina');
        $this->getJson('/api/presensi')->assertOk()->assertJsonPath('presensi.0.data', ['s1' => 'A'])
            ->assertJsonPath('mapel.0.members', ['s1'])->assertJsonMissingPath('pengguna.0.hp');
        $this->masuk('raka');
        $this->getJson('/api/presensi')->assertOk()->assertJsonCount(0, 'presensi');
        $this->masuk('adminuji');
        $this->getJson('/api/presensi')->assertForbidden();
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])->assertOk();
    }
}
