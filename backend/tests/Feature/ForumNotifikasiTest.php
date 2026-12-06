<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Fase 6a: forum, pengumuman sekolah, notifikasi, dan pengingat tenggat dari server. */
final class ForumNotifikasiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
    }

    public function test_postingan_balasan_dan_hak_hapus(): void
    {
        $this->masuk('gurusari');
        $id = $this->postJson('/api/forum', ['tujuan' => 'k1', 'judul' => 'Ulangan', 'isi' => 'Besok ulangan.', 'tipe' => 'pengumuman'])
            ->assertCreated()->json('id');
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 's1', 'mapel_id' => 'k1', 'pesan' => 'Pengumuman baru: Ulangan']);
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 'o1', 'pesan' => 'Pengumuman baru di Matematika: Ulangan']);
        $this->postJson('/api/forum', ['tujuan' => 'k2', 'judul' => 'x', 'isi' => 'y'])->assertForbidden();

        $this->masuk('dina');
        $this->postJson("/api/forum/{$id}/balasan", ['isi' => 'Siap, Bu.'])->assertCreated();
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 'g1', 'pesan' => 'Dina membalas "Ulangan"']);
        $balasan = $this->getJson('/api/forum')->assertOk()->assertJsonPath('forum.0.tipe', 'pengumuman')
            ->assertJsonPath('forum.0.balas.0.isi', 'Siap, Bu.')->json('forum.0.balas.0.id');
        $this->deleteJson("/api/forum/{$id}")->assertForbidden();

        $this->masuk('ortudina');
        $this->getJson('/api/forum')->assertJsonCount(1, 'forum');
        $this->postJson("/api/forum/{$id}/balasan", ['isi' => 'x'])->assertForbidden();

        $this->masuk('raka');
        $this->getJson('/api/forum')->assertJsonCount(0, 'forum');

        $this->masuk('gurusari');
        $this->deleteJson("/api/forum/{$id}/balasan/{$balasan}")->assertNoContent();
        $this->deleteJson("/api/forum/{$id}")->assertNoContent();
        $this->deleteJson("/api/forum/{$id}")->assertNotFound();
    }

    public function test_pengumuman_sekolah_hanya_admin_dan_sesuai_sasaran(): void
    {
        $this->masuk('gurusari');
        $this->postJson('/api/forum', ['tujuan' => 'sekolah', 'judul' => 'Libur', 'isi' => 'x'])->assertForbidden();

        $this->masuk('adminuji');
        $id = $this->postJson('/api/forum', ['tujuan' => 'sekolah', 'judul' => 'Libur', 'isi' => 'Sekolah libur.', 'untuk' => 'siswa'])
            ->assertCreated()->json('id');
        $this->assertSame(2, DB::table('notifikasi')->where('pesan', 'Pengumuman sekolah: Libur')->count());

        $this->masuk('dina');
        $this->getJson('/api/forum')->assertJsonPath('pengumuman.0.judul', 'Libur');
        $this->getJson('/api/notifikasi')->assertJsonPath('notifikasi.0.pesan', 'Pengumuman sekolah: Libur')
            ->assertJsonPath('notifikasi.0.baca', false);
        $this->putJson('/api/notifikasi/dibaca')->assertNoContent();
        $this->getJson('/api/notifikasi')->assertJsonPath('notifikasi.0.baca', true);

        $this->masuk('gurusari');
        $this->getJson('/api/forum')->assertJsonCount(0, 'pengumuman');
        $this->deleteJson("/api/pengumuman/{$id}")->assertForbidden();
        $this->masuk('adminuji');
        $this->deleteJson("/api/pengumuman/{$id}")->assertNoContent();
    }

    public function test_pengingat_tenggat_dibuat_sekali(): void
    {
        $this->travelTo(Carbon::parse('2026-12-07 09:00', 'Asia/Jakarta'));
        DB::table('tugas')->insert(['id' => 't-dekat', 'mapel_id' => 'k1', 'judul' => 'Esai', 'deskripsi' => '-', 'tenggat' => '2026-12-07 10:00:00']);

        $this->masuk('dina');
        $this->getJson('/api/notifikasi')->assertOk()
            ->assertJsonPath('notifikasi.0.pesan', 'Tenggat dekat: "Esai" ditutup 07/12/2026 17:00 WIB')->assertJsonPath('notifikasi.0.ke', 'tugas');
        $id = $this->getJson('/api/notifikasi')->assertJsonCount(1, 'notifikasi')->json('notifikasi.0.id');
        $this->putJson("/api/notifikasi/{$id}/dibaca")->assertNoContent();
        $this->assertDatabaseHas('notifikasi', ['id' => $id, 'dibaca' => true]);
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])->assertOk();
    }
}
