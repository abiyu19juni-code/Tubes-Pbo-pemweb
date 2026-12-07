<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class KelolaPenggunaTest extends TestCase
{
    use RefreshDatabase;

    private const SANDI = 'Sandi-Uji-2026';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        DB::table('pengaturan')->insert(['id' => 1, 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil']);
        foreach ([['admin', 'admin'], ['g1', 'guru'], ['g2', 'guru'], ['s1', 'siswa']] as [$id, $peran]) {
            DB::table('pengguna')->insert(['id' => $id, 'username' => $id, 'password_hash' => Hash::make(self::SANDI), 'nama' => strtoupper($id), 'peran' => $peran]);
        }
        DB::table('rombel')->insert(['id' => 'r1', 'nama' => 'XI A', 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027']);
        $mapel = ['guru_id' => 'g1', 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil', 'kkm' => 75];
        DB::table('mapel')->insert(['id' => 'k1', 'nama_kelas' => 'XI A', 'mapel' => 'Matematika', 'rombel_id' => 'r1'] + $mapel);
        DB::table('mapel')->insert(['id' => 'k2', 'nama_kelas' => 'Ekskul', 'mapel' => 'Robotika'] + $mapel);
        $this->masuk('admin');
    }

    public function test_hanya_admin_yang_mengelola_dan_melihat_semua_data(): void
    {
        $this->getJson('/api/pengguna')->assertOk()->assertJsonCount(4, 'pengguna')
            ->assertJsonPath('pengguna.0.u', 'admin')->assertJsonMissingPath('pengguna.0.password_hash');
        $this->getJson('/api/rombel')->assertOk()->assertJsonPath('rombel.0.nama', 'XI A');
        $this->getJson('/api/mapel?semua=1')->assertOk()->assertJsonCount(2, 'mapel')->assertJsonPath('mapel.0.guru', 'g1');
        $this->masuk('g1');
        $this->getJson('/api/pengguna')->assertForbidden();
        $this->getJson('/api/rombel')->assertForbidden();
        $this->postJson('/api/pengguna', $this->siswa())->assertForbidden();
        // guru tetap hanya menerima mapel yang ia ampu di semester aktif, bukan data semua periode milik admin
        DB::table('mapel')->insert(['id' => 'k-lama', 'nama_kelas' => 'X A', 'mapel' => 'Matematika', 'guru_id' => 'g1', 'tahun_ajaran' => '2025/2026', 'semester' => 'Genap']);
        $this->getJson('/api/mapel?semua=1')->assertOk()->assertJsonCount(2, 'mapel')->assertJsonMissing(['id' => 'k-lama']);
    }

    public function test_siswa_baru_masuk_rombel_dan_mapelnya_serta_mapel_pilihan(): void
    {
        $id = $this->postJson('/api/pengguna', $this->siswa(['rombel' => 'r1', 'kelas' => ['k2']]))->assertCreated()->json('id');
        $this->assertDatabaseHas('rombel_anggota', ['rombel_id' => 'r1', 'siswa_id' => $id, 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil']);
        $this->assertDatabaseHas('mapel_anggota', ['mapel_id' => 'k1', 'siswa_id' => $id]);
        $this->assertDatabaseHas('mapel_anggota', ['mapel_id' => 'k2', 'siswa_id' => $id]);
        $this->assertTrue(Hash::check('rahasia1', DB::table('pengguna')->where('id', $id)->value('password_hash')));

        $versi = (int) DB::table('pengguna')->where('id', $id)->value('versi');
        $this->putJson("/api/pengguna/{$id}", $this->siswa(['versi' => $versi, 'p' => '']))->assertOk();
        $this->assertDatabaseMissing('rombel_anggota', ['siswa_id' => $id]);
        $this->assertDatabaseMissing('mapel_anggota', ['siswa_id' => $id]);
        $this->assertTrue(Hash::check('rahasia1', DB::table('pengguna')->where('id', $id)->value('password_hash')));
        $this->putJson("/api/pengguna/{$id}", $this->siswa(['versi' => $versi]))->assertConflict()->assertJsonPath('galat', fn ($g) => str_contains($g, 'baru saja diubah'));
    }

    public function test_isian_salah_ditolak_dengan_kolom_yang_disorot(): void
    {
        $tolak = fn (array $ubah, string $kolom) => $this->postJson('/api/pengguna', $this->siswa($ubah))->assertUnprocessable()->assertJsonPath('kolom', $kolom);
        $tolak(['u' => 'S1'], 'u');
        $tolak(['u' => 'dua kata'], 'u');
        $tolak(['p' => '12345'], 'p');
        $tolak(['p' => str_repeat('é', 37)], 'p');
        $tolak(['p' => ''], 'p');
        $tolak(['r' => 'admin'], 'r');
        $tolak(['hp' => '0812'], 'hp');
        $tolak(['tgl' => '2999-01-01'], 'tgl');
        $tolak(['email' => 'bukan-email'], 'email');
        $tolak(['r' => 'ortu', 'hub' => 'ibu', 'anak' => []], 'anak');
        $tolak(['r' => 'ortu', 'hub' => '', 'anak' => ['s1']], 'hub');
        $tolak(['r' => 'ortu', 'hub' => 'ibu', 'anak' => ['g1']], 'anak');
        $tolak(['rombel' => 'tidak-ada'], 'rombel');
        $this->postJson('/api/pengguna', $this->siswa(['nis' => '1001']))->assertCreated();
        $tolak(['u' => 'lain', 'nis' => '1001'], 'nis');

        $ortu = $this->postJson('/api/pengguna', $this->siswa(['u' => 'ibu1', 'r' => 'ortu', 'hub' => 'ibu', 'anak' => ['s1', 's1']]))->assertCreated()->json('id');
        $this->assertSame(['s1'], DB::table('orang_tua_anak')->where('ortu_id', $ortu)->pluck('siswa_id')->all());
        $this->assertSame(['s1'], collect($this->getJson('/api/pengguna')->json('pengguna'))->firstWhere('id', $ortu)['anak']);
        $this->putJson('/api/pengguna/admin', $this->siswa(['u' => 'admin']))->assertForbidden();
        $this->deleteJson('/api/pengguna/admin')->assertForbidden();
    }

    public function test_csv_menolak_password_melebihi_72_byte(): void
    {
        $hasil = $this->postJson('/api/pengguna/impor', ['baris' => [[
            'no' => 2, 'nama' => 'Siswa Uji', 'username' => 'siswa-baru', 'peran' => 'siswa',
            'password' => str_repeat('é', 37),
        ]]])->assertOk()->assertJsonCount(0, 'dibuat')->assertJsonPath('gagal.0.no', 2);
        $this->assertStringContainsString('72 byte', $hasil->json('gagal.0.pesan'));
        $this->assertDatabaseMissing('pengguna', ['username' => 'siswa-baru']);
    }

    public function test_peran_guru_terkunci_dan_guru_pengampu_atau_wali_tidak_bisa_dihapus(): void
    {
        $this->putJson('/api/pengguna/g1', $this->siswa(['u' => 'g1']))->assertUnprocessable()
            ->assertJsonPath('kolom', 'r')->assertJsonPath('galat', fn ($g) => str_contains($g, 'Alihkan guru pengampu'));
        $this->deleteJson('/api/pengguna/g1')->assertUnprocessable()->assertJsonPath('galat', fn ($g) => str_contains($g, 'mengampu 2 mata pelajaran'));

        DB::table('rombel')->insert(['id' => 'r0', 'nama' => 'X A', 'tingkat' => 'X', 'tahun_ajaran' => '2025/2026']);
        DB::table('rombel_wali_semester')->insert(['rombel_id' => 'r0', 'semester' => 'Genap', 'wali_id' => 'g2', 'nama_wali' => 'G2']);
        $this->putJson('/api/pengguna/g2', $this->siswa(['u' => 'g2']))->assertUnprocessable()
            ->assertJsonPath('galat', fn ($g) => str_contains($g, 'X A (2025/2026) di rapor arsip'));
        $this->deleteJson('/api/pengguna/g2')->assertUnprocessable()->assertJsonPath('galat', fn ($g) => str_contains($g, 'wali kelas X A (2025/2026)'));
    }

    public function test_hapus_siswa_membersihkan_data_dan_berkasnya_tetapi_tulisan_tetap(): void
    {
        DB::table('rombel_anggota')->insert(['rombel_id' => 'r1', 'siswa_id' => 's1', 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil']);
        DB::table('pengguna')->insert(['id' => 'o1', 'username' => 'o1', 'password_hash' => 'x', 'nama' => 'O1', 'peran' => 'ortu', 'hubungan' => 'ibu']);
        DB::table('orang_tua_anak')->insert(['ortu_id' => 'o1', 'siswa_id' => 's1']);
        DB::table('tugas')->insert(['id' => 't1', 'mapel_id' => 'k1', 'judul' => 'T', 'deskripsi' => 'D', 'tenggat' => '2026-12-31 10:00:00', 'nilai_maks' => 100]);
        Storage::disk('local')->put('elma-lampiran/jawaban-s1', 'isi');
        Storage::disk('local')->put('elma-lampiran/foto-s1', 'isi');
        DB::table('pengguna')->where('id', 's1')->update(['foto_path' => 'elma-lampiran/foto-s1']);
        DB::table('jawaban')->insert(['id' => 'j1', 'tugas_id' => 't1', 'siswa_id' => 's1', 'berkas_nama' => 'a.pdf', 'berkas_path' => 'elma-lampiran/jawaban-s1', 'dikumpulkan_at' => '2026-12-01 00:00:00', 'terlambat' => 0, 'status' => 'terkumpul']);
        DB::table('forum_post')->insert(['id' => 'f1', 'mapel_id' => 'k1', 'judul' => 'Tanya', 'penulis_id' => 's1', 'isi' => 'Halo']);

        $this->deleteJson('/api/pengguna/s1')->assertNoContent();
        $this->assertDatabaseMissing('pengguna', ['id' => 's1']);
        $this->assertDatabaseCount('jawaban', 0);
        $this->assertDatabaseCount('rombel_anggota', 0);
        $this->assertDatabaseCount('orang_tua_anak', 0);
        $this->assertDatabaseHas('forum_post', ['id' => 'f1', 'penulis_id' => null]);
        Storage::disk('local')->assertMissing('elma-lampiran/jawaban-s1');
        Storage::disk('local')->assertMissing('elma-lampiran/foto-s1');
    }

    public function test_impor_csv_memproses_siswa_lebih_dulu_dan_melaporkan_baris_gagal(): void
    {
        $hasil = $this->postJson('/api/pengguna/impor', ['baris' => [
            ['no' => 2, 'nama' => 'Ibu Budi', 'username' => 'ibubudi', 'peran' => 'orang tua', 'anak' => 'BUDIH', 'hubungan' => 'Ibu'],
            ['no' => 3, 'nama' => 'Budi', 'username' => 'budih', 'peran' => 'siswa', 'rombel' => 'xi a', 'nis' => '2001'],
            ['no' => 4, 'nama' => 'Ani', 'username' => 'ani', 'peran' => 'siswa', 'rombel' => 'XII Z'],
            ['no' => 5, 'nama' => 'Ganda', 'username' => 'Budih', 'peran' => 'siswa'],
            ['no' => 6, 'nama' => 'Tanpa Peran', 'username' => 'tp', 'peran' => 'kepala'],
            ['no' => 7, 'nama' => 'Ayah X', 'username' => 'ayahx', 'peran' => 'ortu', 'anak' => 'tidakada', 'hubungan' => 'ayah'],
            ['no' => 8, 'nama' => 'Guru Baru', 'username' => 'gb', 'peran' => 'guru', 'password' => 'Guru-Baru-1'],
        ]])->assertOk()->json();

        $this->assertSame(['budih', 'ani', 'gb', 'ibubudi'], array_column($hasil['dibuat'], 'u'));
        $this->assertSame([5, 6, 7], array_column($hasil['gagal'], 'no'));
        $this->assertSame('username sudah dipakai', $hasil['gagal'][0]['pesan']);
        $this->assertSame([4], array_column($hasil['peringatan'], 'no'));
        $budi = DB::table('pengguna')->where('username', 'budih')->value('id');
        $this->assertDatabaseHas('rombel_anggota', ['rombel_id' => 'r1', 'siswa_id' => $budi]);
        $this->assertDatabaseHas('mapel_anggota', ['mapel_id' => 'k1', 'siswa_id' => $budi]);
        $this->assertDatabaseHas('orang_tua_anak', ['siswa_id' => $budi]);

        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => 'budih', 'password' => $hasil['dibuat'][0]['p']])->assertOk();
    }

    /**
     * @param  array<string, mixed>  $ubah
     * @return array<string, mixed>
     */
    private function siswa(array $ubah = []): array
    {
        return $ubah + ['n' => 'Siswa Baru', 'u' => 'siswabaru', 'p' => 'rahasia1', 'r' => 'siswa', 'rombel' => '', 'kelas' => []];
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => self::SANDI])->assertOk();
    }
}
