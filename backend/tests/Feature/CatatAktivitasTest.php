<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

/** Jejak audit: perubahan data dicatat dengan pelaku dan status, tanpa isi permintaan; GET tidak dicatat. */
final class CatatAktivitasTest extends TestCase
{
    use RefreshDatabase;

    public function test_perubahan_data_dicatat_tanpa_password_dan_isi(): void
    {
        $berkas = tempnam(sys_get_temp_dir(), 'aktivitas');
        config(['logging.channels.aktivitas' => ['driver' => 'single', 'path' => $berkas]]);
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();

        $this->postJson('/api/sesi', ['username' => 'dina', 'password' => 'Salah-Sandi-99'])->assertUnprocessable();
        $this->postJson('/api/sesi', ['username' => 'gurusari', 'password' => 'Sandi-Uji-2026'])->assertOk();
        $this->getJson('/api/tugas')->assertOk();
        $this->putJson('/api/jawaban/j-dina/nilai', ['nilai' => 90, 'fb' => 'Rahasia umpan balik', 'versi' => 0])->assertOk();
        $this->deleteJson('/api/sesi')->assertOk();
        Auth::forgetGuards();

        $isi = file_get_contents($berkas);
        unlink($berkas);
        $baris = array_values(array_filter(explode("\n", $isi)));
        $this->assertCount(4, $baris, $isi);
        $this->assertStringContainsString('POST /api/sesi {"akun":null,"peran":null,"username":"dina","status":422', $baris[0]);
        $this->assertStringContainsString('POST /api/sesi {"akun":"g1","peran":"guru","username":null,"status":200', $baris[1]);
        $this->assertStringContainsString('PUT /api/jawaban/j-dina/nilai {"akun":"g1","peran":"guru","username":null,"status":200', $baris[2]);
        $this->assertStringContainsString('DELETE /api/sesi {"akun":"g1"', $baris[3]);
        $this->assertStringNotContainsString('Sandi', $isi);
        $this->assertStringNotContainsString('Rahasia', $isi);
    }
}
