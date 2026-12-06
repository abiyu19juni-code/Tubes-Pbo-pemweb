<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

final class KelolaRombelTest extends TestCase
{
    use RefreshDatabase;

    private const SANDI = 'Sandi-Uji-2026';

    protected function setUp(): void
    {
        parent::setUp();
        DB::table('pengaturan')->insert(['id' => 1, 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil']);
        foreach ([['admin', 'admin'], ['g1', 'guru'], ['g2', 'guru'], ['s1', 'siswa'], ['s2', 'siswa']] as [$id, $peran]) {
            DB::table('pengguna')->insert(['id' => $id, 'username' => $id, 'password_hash' => Hash::make(self::SANDI), 'nama' => strtoupper($id), 'peran' => $peran]);
        }
        $periode = ['tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil'];
        DB::table('rombel')->insert(['id' => 'r1', 'nama' => 'XI A', 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027', 'wali_id' => 'g1']);
        DB::table('rombel')->insert(['id' => 'r2', 'nama' => 'XI B', 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027']);
        DB::table('rombel_anggota')->insert(['rombel_id' => 'r1', 'siswa_id' => 's1'] + $periode);
        DB::table('rombel_anggota')->insert(['rombel_id' => 'r2', 'siswa_id' => 's2'] + $periode);
        DB::table('mapel')->insert(['id' => 'k1', 'nama_kelas' => 'XI A', 'mapel' => 'Matematika', 'guru_id' => 'g1', 'rombel_id' => 'r1', 'kkm' => 75] + $periode);
        DB::table('mapel_anggota')->insert(['mapel_id' => 'k1', 'siswa_id' => 's1']);
        $this->masuk('admin');
    }

    public function test_hanya_admin_yang_mengubah_rombel_dan_semester(): void
    {
        $this->masuk('g1');
        $this->postJson('/api/rombel', $this->rombel())->assertForbidden();
        $this->putJson('/api/pengaturan', ['tahun' => '2026/2027', 'sem' => 'Genap'])->assertForbidden();
        $this->getJson('/api/pengaturan')->assertOk()->assertJsonPath('set.sem', 'Ganjil');
    }

    public function test_rombel_baru_memindahkan_siswa_dan_mengabari_wali(): void
    {
        $this->postJson('/api/rombel', $this->rombel(['nama' => 'xi a']))->assertUnprocessable()->assertJsonPath('kolom', 'nama');
        $this->postJson('/api/rombel', $this->rombel(['wali' => 'g1']))->assertUnprocessable()
            ->assertJsonPath('kolom', 'wali')->assertJsonPath('galat', fn ($g) => str_contains($g, 'sudah menjadi wali kelas XI A'));
        $this->postJson('/api/rombel', $this->rombel(['tingkat' => 'XIII']))->assertUnprocessable()->assertJsonPath('kolom', 'tingkat');

        $hasil = $this->postJson('/api/rombel', $this->rombel())->assertCreated()->json();
        $this->assertSame(['S1 (dari XI A)'], $hasil['dipindah']);
        $this->assertDatabaseHas('rombel_anggota', ['rombel_id' => $hasil['id'], 'siswa_id' => 's1', 'semester' => 'Ganjil']);
        $this->assertDatabaseMissing('rombel_anggota', ['rombel_id' => 'r1', 'siswa_id' => 's1']);
        $this->assertDatabaseMissing('mapel_anggota', ['mapel_id' => 'k1', 'siswa_id' => 's1']);
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 'g2', 'pesan' => 'Anda menjadi wali kelas XI C', 'tujuan' => 'rapor']);
    }

    public function test_ubah_rombel_mengganti_wali_dan_menyinkronkan_mapel(): void
    {
        $this->putJson('/api/rombel/r1', $this->rombel(['nama' => 'XI A', 'members' => ['s1', 's2'], 'versi' => 0]))->assertOk();
        $this->assertDatabaseHas('rombel', ['id' => 'r1', 'wali_id' => 'g2', 'versi' => 1]);
        $this->assertDatabaseHas('mapel_anggota', ['mapel_id' => 'k1', 'siswa_id' => 's2']);
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 'g1', 'pesan' => 'Anda tidak lagi menjadi wali kelas XI A']);
        $this->putJson('/api/rombel/r1', $this->rombel(['nama' => 'XI A', 'versi' => 0]))->assertConflict();
        $this->putJson('/api/rombel/tidak-ada', $this->rombel(['versi' => 0]))->assertNotFound();
    }

    public function test_tambah_mapel_lewat_rombel(): void
    {
        $tambah = fn (array $mapel, mixed $kkm = 75) => $this->postJson('/api/rombel/r1/mapel', ['kkm' => $kkm, 'mapel' => $mapel]);
        $tambah([])->assertUnprocessable()->assertJsonPath('kolom', 'mapel');
        $tambah([['nama' => 'Fisika', 'guru' => '']])->assertUnprocessable()->assertJsonPath('galat', 'Pilih guru pengampu untuk Fisika.');
        $tambah([['nama' => ' matematika ', 'guru' => 'g2']])->assertUnprocessable()->assertJsonPath('galat', 'matematika sudah ada di XI A.');
        $tambah([['nama' => 'Kimia', 'guru' => 'g2'], ['nama' => 'KIMIA', 'guru' => 'g1']])->assertUnprocessable();

        $tambah([['nama' => 'Fisika', 'guru' => 'g2'], ['nama' => 'Kimia', 'guru' => 'g1']], 150)->assertCreated()->assertJsonPath('dibuat', 2);
        $fisika = DB::table('mapel')->where('mapel', 'Fisika')->first();
        $this->assertSame(['r1', 'XI A', 100, '2026/2027', 'Ganjil'], [$fisika->rombel_id, $fisika->nama_kelas, (int) $fisika->kkm, $fisika->tahun_ajaran, $fisika->semester]);
        $this->assertDatabaseHas('mapel_anggota', ['mapel_id' => $fisika->id, 'siswa_id' => 's1']);
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 'g2', 'mapel_id' => $fisika->id, 'tujuan' => 'kelas', 'pesan' => 'Anda mengampu Fisika di XI A']);
    }

    public function test_hapus_rombel_mempertahankan_mapel_dan_riwayat_presensi(): void
    {
        DB::table('jadwal')->insert(['id' => 'j1', 'mapel_id' => 'k1', 'rombel_id' => 'r1', 'hari' => 1, 'mulai' => '07:00', 'selesai' => '08:00']);
        DB::table('presensi_pertemuan')->insert(['id' => 'p1', 'mapel_id' => 'k1', 'jadwal_id' => 'j1', 'tanggal' => '2026-09-07']);

        $this->deleteJson('/api/rombel/r1')->assertNoContent();
        $this->assertDatabaseHas('mapel', ['id' => 'k1', 'rombel_id' => null]);
        $this->assertDatabaseHas('mapel_anggota', ['mapel_id' => 'k1', 'siswa_id' => 's1']);
        $this->assertDatabaseCount('jadwal', 0);
        $sesi = DB::table('presensi_pertemuan')->where('id', 'p1')->first();
        $this->assertSame(['j1', null], [$sesi->slot_asal, $sesi->jadwal_id]);
        $this->assertStringStartsWith('07:00', $sesi->jam_mulai);
        $this->deleteJson('/api/rombel/r1')->assertNotFound();
    }

    public function test_ganti_semester_mengarsipkan_wali_dan_memulihkan_anggota(): void
    {
        $this->putJson('/api/pengaturan', ['tahun' => '2026/2028', 'sem' => 'Genap'])->assertUnprocessable()->assertJsonPath('kolom', 'tahun');
        $this->putJson('/api/pengaturan', ['tahun' => '2026/2027', 'sem' => 'Ganjil'])->assertUnprocessable()->assertJsonPath('kolom', 'sem');

        $this->putJson('/api/pengaturan', ['tahun' => '2026/2027', 'sem' => 'Genap'])->assertOk()->assertJsonPath('set.sem', 'Genap');
        $this->assertDatabaseHas('rombel_wali_semester', ['rombel_id' => 'r1', 'semester' => 'Ganjil', 'wali_id' => 'g1', 'nama_wali' => 'G1']);
        $this->assertDatabaseHas('rombel_anggota', ['rombel_id' => 'r1', 'siswa_id' => 's1', 'semester' => 'Genap']);

        // di Genap: s1 pindah ke XI B dan wali XI A diganti; kembali ke Ganjil memulihkan keadaan Ganjil
        $this->putJson('/api/rombel/r1', $this->rombel(['nama' => 'XI A', 'members' => [], 'versi' => 0]))->assertOk();
        $this->putJson('/api/rombel/r2', $this->rombel(['nama' => 'XI B', 'wali' => '', 'members' => ['s1', 's2'], 'versi' => 0]))->assertOk();
        $this->putJson('/api/pengaturan', ['tahun' => '2026/2027', 'sem' => 'Ganjil'])->assertOk();
        $this->assertDatabaseHas('rombel', ['id' => 'r1', 'wali_id' => 'g1']);
        $this->assertDatabaseHas('rombel_wali_semester', ['rombel_id' => 'r1', 'semester' => 'Genap', 'wali_id' => 'g2']);
        $rombel = collect($this->getJson('/api/rombel')->json('rombel'))->keyBy('id');
        $this->assertSame(['s1'], $rombel['r1']['members']);
        $this->assertSame(['s1', 's2'], $rombel['r2']['anggotaSemester']['Genap']);

        // tahun ajaran baru tanpa rombel: rombel tahun lalu tetap utuh untuk rapor arsip
        $this->putJson('/api/pengaturan', ['tahun' => '2027/2028', 'sem' => 'Ganjil'])->assertOk();
        $this->putJson('/api/rombel/r1', $this->rombel(['versi' => 1]))->assertConflict()->assertJsonPath('galat', fn ($g) => str_contains($g, 'rapor arsip'));
        $this->assertDatabaseCount('rombel_anggota', 4);
    }

    /**
     * @param  array<string, mixed>  $ubah
     * @return array<string, mixed>
     */
    private function rombel(array $ubah = []): array
    {
        return $ubah + ['nama' => 'XI C', 'tingkat' => 'XI', 'wali' => 'g2', 'members' => ['s1']];
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => self::SANDI])->assertOk();
    }
}
