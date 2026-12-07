<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

/** Fase 6b: data Beranda — ringkasan admin, serta kuis anak untuk orang tua. */
final class BerandaTest extends TestCase
{
    use RefreshDatabase;

    public function test_ringkasan_admin_dan_kuis_anak_untuk_orang_tua(): void
    {
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        $this->travelTo(Carbon::parse('2026-12-07 09:00', 'Asia/Jakarta'));
        $this->masuk('gurusari');
        $this->getJson('/api/beranda')->assertForbidden();
        $id = $this->postJson('/api/kuis', [
            'k' => 'k1', 'judul' => 'Kuis rasio', 'buka' => '2026-12-07T08:00:00+07:00', 'tutup' => '2026-12-07T10:00:00+07:00',
            'durasi' => 30, 'tampilkanNilai' => true, 'izinkanTinjauan' => false,
            'soal' => [['q' => '1 + 1?', 'o' => ['1', '2', '3', '4'], 'a' => 1]],
        ])->assertCreated()->json('kuis.id');

        $this->masuk('dina');
        $this->postJson("/api/kuis/{$id}/mulai")->assertCreated();
        $this->putJson("/api/kuis/{$id}/jawaban", ['versi' => 0, 'jawaban' => [1]])->assertOk();
        $this->postJson("/api/kuis/{$id}/kumpul", ['versi' => 1])->assertOk();

        $this->masuk('ortudina');
        $this->getJson('/api/kuis')->assertOk()->assertJsonPath('kuis.0.jumlahSoal', 1)
            ->assertJsonPath('kuis.0.percobaan.0.s', 's1')->assertJsonPath('kuis.0.percobaan.0.skor', 100)
            ->assertJsonMissingPath('kuis.0.soal');

        $this->masuk('orturaka');
        $this->getJson('/api/kuis')->assertJsonCount(0, 'kuis');

        $this->masuk('adminuji');
        $this->getJson('/api/beranda')->assertOk()->assertJsonPath('jumlahJawaban', 2)->assertJsonPath('jumlahPost', 0)
            ->assertJsonPath('tugas.0.k', 'k1');
        // halaman Laporan admin: endpoint baca guru juga terbuka untuk admin
        $this->getJson('/api/tugas')->assertOk();
        $this->getJson('/api/materi')->assertOk();
        $this->getJson('/api/kuis')->assertOk()->assertJsonPath('kuis.0.soal.0.a', 1)->assertJsonPath('kuis.0.percobaan.0.skor', 100);
        $this->getJson('/api/mapel/k1/jawaban')->assertOk()->assertJsonPath('jawaban.0.s', 's1');
        $this->getJson('/api/mapel/k1/jawaban?ringkas=1')->assertOk()->assertJsonPath('jawaban.0.nilai', 87)
            ->assertJsonMissingPath('jawaban.0.teks')->assertJsonMissingPath('jawaban.0.berkasTersedia');
        $this->postJson('/api/kuis', ['k' => 'k1'])->assertForbidden();
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])->assertOk();
    }
}
