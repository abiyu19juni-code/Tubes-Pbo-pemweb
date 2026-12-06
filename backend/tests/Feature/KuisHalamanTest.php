<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

/** Fase 5: data halaman kuis untuk guru (soal, kunci, percobaan) dan siswa (tanpa kunci), serta notifikasi kuis baru. */
final class KuisHalamanTest extends TestCase
{
    use RefreshDatabase;

    public function test_guru_dan_siswa_menerima_data_kuis_sesuai_haknya(): void
    {
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        $this->travelTo(Carbon::parse('2026-12-07 09:00', 'Asia/Jakarta'));
        $this->masuk('gurusari');
        $id = $this->postJson('/api/kuis', [
            'k' => 'k1', 'judul' => 'Kuis rasio', 'buka' => '2026-12-07T08:00:00+07:00', 'tutup' => '2026-12-07T10:00:00+07:00',
            'durasi' => 30, 'tampilkanNilai' => true, 'izinkanTinjauan' => true,
            'soal' => [['q' => '1 + 1?', 'o' => ['1', '2', '3', '4'], 'a' => 1], ['q' => '2 + 2?', 'o' => ['2', '3', '4', '5'], 'a' => 2]],
        ])->assertCreated()->json('kuis.id');
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 's1', 'mapel_id' => 'k1', 'pesan' => 'Kuis baru: Kuis rasio (dibuka 07/12/2026 08:00 WIB)']);

        $this->masuk('dina');
        $this->getJson('/api/kuis')->assertOk()->assertJsonPath('kuis.0.jumlahSoal', 2)->assertJsonPath('kuis.0.percobaan', null)
            ->assertJsonMissingPath('kuis.0.soal');
        $this->postJson("/api/kuis/{$id}/mulai")->assertCreated()->assertJsonPath('jumlahSoal', 2)->assertJsonMissingPath('soal.0.a');
        $this->putJson("/api/kuis/{$id}/jawaban", ['versi' => 0, 'jawaban' => [1, 0]])->assertOk();
        $this->postJson("/api/kuis/{$id}/kumpul", ['versi' => 1])->assertOk()
            ->assertJsonPath('skor', 50)->assertJsonPath('benar', 1)->assertJsonPath('selesai', '2026-12-07T02:00:00+00:00');
        $this->getJson('/api/kuis')->assertJsonPath('kuis.0.percobaan.selesai', '2026-12-07T02:00:00+00:00')->assertJsonPath('kuis.0.skor', 50);

        $this->masuk('gurusari');
        $this->getJson('/api/kuis')->assertOk()->assertJsonPath('kuis.0.soal.1.a', 2)
            ->assertJsonPath('kuis.0.percobaan.0.s', 's1')->assertJsonPath('kuis.0.percobaan.0.skor', 50)
            ->assertJsonPath('kuis.0.percobaan.0.jawab', [1, 0])->assertJsonMissingPath('kuis.0.status');
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])->assertOk();
    }
}
