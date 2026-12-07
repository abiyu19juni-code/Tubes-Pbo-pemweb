<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class LaporanTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        DB::table('pengaturan')->where('id', 1)->update(['semester' => 'Genap']);
    }

    public function test_arsip_hanya_memuat_mapel_dan_jawaban_dalam_lingkup_peran(): void
    {
        $arsip = '/api/laporan?tahun=2026%2F2027&semester=Ganjil';
        $kasus = [
            'adminuji' => [['k1', 'k2'], ['s1', 's2']],
            'gurusari' => [['k1'], ['s1']],
            'ortudina' => [['k1'], ['s1']],
        ];
        foreach ($kasus as $username => [$mapel, $siswa]) {
            $this->masuk($username);
            $this->getJson('/api/laporan')
                ->assertOk()->assertJsonPath('periode.sem', 'Genap')->assertJsonCount(0, 'mapel');
            $this->getJson($arsip)->assertOk()
                ->assertJsonPath('periode.sem', 'Ganjil')->assertJsonPath('pilihan.1.sem', 'Ganjil')
                ->assertJsonPath('mapel.*.id', $mapel)->assertJsonPath('pengguna.*.id', $siswa)
                ->assertJsonPath('jawaban.0.nilai', 87)->assertJsonMissingPath('jawaban.0.teks');
        }
        $this->masuk('dina');
        $this->getJson($arsip)->assertForbidden();
    }

    public function test_orang_tua_tetap_melihat_hasil_anak_yang_pindah_dengan_nilai_kuis_tersembunyi(): void
    {
        DB::table('mapel_anggota')->where(['mapel_id' => 'k1', 'siswa_id' => 's1'])->delete();
        DB::table('mapel_anggota')->insert(['mapel_id' => 'k1', 'siswa_id' => 's2']);
        DB::table('kuis')->insert([
            'id' => 'q-arsip', 'mapel_id' => 'k1', 'judul' => 'Kuis arsip', 'dibuka' => '2026-11-18 00:00:00',
            'ditutup' => '2026-11-20 00:00:00', 'durasi_menit' => 30, 'tampilkan_nilai' => false,
        ]);
        foreach (['s1' => 80, 's2' => 90] as $id => $skor) {
            DB::table('kuis_percobaan')->insert([
                'id' => 'p-'.$id, 'kuis_id' => 'q-arsip', 'siswa_id' => $id, 'urutan_tampil' => '[]',
                'mulai_at' => '2026-11-18 01:00:00', 'selesai_at' => '2026-11-18 01:20:00', 'skor' => $skor,
            ]);
        }
        $arsip = '/api/laporan?tahun=2026%2F2027&semester=Ganjil';
        $this->masuk('ortudina');
        $this->getJson($arsip)->assertOk()
            ->assertJsonPath('mapel.0.members', [])->assertJsonCount(1, 'jawaban')
            ->assertJsonPath('jawaban.0.nilai', 87)->assertJsonPath('pengguna.*.id', ['s1'])
            ->assertJsonCount(1, 'percobaan')->assertJsonPath('percobaan.0.s', 's1')
            ->assertJsonPath('percobaan.0.skor', null)->assertJsonMissingPath('kuis.0.soal');
        $this->masuk('gurusari');
        $this->getJson($arsip)->assertOk()
            ->assertJsonFragment(['s' => 's1', 'skor' => 80]);
    }

    public function test_periode_harus_dikirim_sebagai_pasangan_yang_valid(): void
    {
        $this->masuk('adminuji');
        $this->getJson('/api/laporan?semester=Ganjil')->assertUnprocessable()->assertJsonPath('kolom', 'tahun');
        $this->getJson('/api/laporan?tahun=2026%2F2027&semester[]=Ganjil')
            ->assertUnprocessable()->assertJsonPath('kolom', 'semester');
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])->assertOk();
    }
}
