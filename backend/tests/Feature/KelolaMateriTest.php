<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Fase 4a: materi [M1]–[M4] dan data ruang kelas guru. */
final class KelolaMateriTest extends TestCase
{
    use RefreshDatabase;

    private const JSON = ['Accept' => 'application/json'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        Storage::fake('local');
    }

    public function test_guru_menambah_materi_berkas_dan_tautan(): void
    {
        $this->masuk('gurusari');
        $tambah = fn (array $isian) => $this->post('/api/materi', $isian + ['k' => 'k1', 'judul' => 'Bab 1', 'jenis' => 'berkas'], self::JSON);
        $tambah([])->assertUnprocessable()->assertJsonPath('kolom', 'berkas');
        $tambah(['jenis' => 'tautan', 'tautan' => 'ftp://contoh.id/video'])->assertUnprocessable()->assertJsonPath('kolom', 'tautan');
        $tambah(['berkas' => UploadedFile::fake()->create('virus.exe', 5)])->assertUnprocessable()->assertJsonPath('kolom', 'berkas');
        $tambah(['k' => 'k2', 'berkas' => $this->pdf()])->assertForbidden();

        $berkas = $tambah(['berkas' => $this->pdf()])->assertCreated()
            ->assertJsonPath('materi.src', 'bab-1.pdf')->assertJsonPath('materi.done', [])->json('materi');
        $this->assertSame("materi/{$berkas['id']}/berkas", $berkas['fileId']);
        $tambah(['judul' => 'Video', 'jenis' => 'tautan', 'tautan' => 'youtube.com/watch?v=1'])->assertCreated()
            ->assertJsonPath('materi.src', 'https://youtube.com/watch?v=1')->assertJsonPath('materi.fileId', null);
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 's1', 'mapel_id' => 'k1', 'pesan' => 'Materi baru: Bab 1', 'tujuan' => 'materi']);
        $this->assertCount(1, Storage::disk('local')->allFiles());

        $this->masuk('gurubudi');
        $this->post('/api/materi', ['k' => 'k1', 'judul' => 'X', 'jenis' => 'tautan', 'tautan' => 'https://a.id'], self::JSON)->assertForbidden();
        $this->post("/api/materi/{$berkas['id']}", ['_method' => 'PUT', 'judul' => 'X', 'jenis' => 'berkas'], self::JSON)->assertForbidden();
    }

    public function test_ubah_dan_hapus_materi_membersihkan_berkas_lama(): void
    {
        $this->masuk('gurusari');
        $id = $this->post('/api/materi', ['k' => 'k1', 'judul' => 'Bab 1', 'jenis' => 'berkas', 'berkas' => $this->pdf()], self::JSON)->json('materi.id');
        $ubah = fn (array $isian) => $this->post("/api/materi/{$id}", $isian + ['_method' => 'PUT', 'judul' => 'Bab 1 revisi', 'jenis' => 'berkas'], self::JSON);

        // judul saja: berkas lama dipertahankan
        $ubah([])->assertOk()->assertJsonPath('materi.judul', 'Bab 1 revisi')->assertJsonPath('materi.src', 'bab-1.pdf');
        $ubah(['berkas' => UploadedFile::fake()->create('bab-1b.pdf', 10, 'application/pdf')])->assertOk()->assertJsonPath('materi.src', 'bab-1b.pdf');
        $this->assertCount(1, Storage::disk('local')->allFiles());
        // berganti jadi tautan: berkas dihapus; kembali ke berkas wajib memilih berkas
        $ubah(['jenis' => 'tautan', 'tautan' => 'https://contoh.id/video'])->assertOk()->assertJsonPath('materi.fileId', null);
        $this->assertSame([], Storage::disk('local')->allFiles());
        $ubah([])->assertUnprocessable()->assertJsonPath('kolom', 'berkas');

        DB::table('materi_progres')->insert(['materi_id' => $id, 'siswa_id' => 's1', 'dilihat_at' => now()]);
        $this->deleteJson("/api/materi/{$id}")->assertNoContent();
        $this->deleteJson("/api/materi/{$id}")->assertNotFound();
        $this->assertDatabaseCount('materi_progres', 0);
    }

    public function test_siswa_membuka_materi_dulu_sebelum_menandai_selesai(): void
    {
        $this->masuk('gurusari');
        $id = $this->post('/api/materi', ['k' => 'k1', 'judul' => 'Bab 1', 'jenis' => 'berkas', 'berkas' => $this->pdf()], self::JSON)->json('materi.id');
        $this->travel(1)->minutes(); // urutan materi mengikuti waktu dibuat
        $video = $this->postJson('/api/materi', ['k' => 'k1', 'judul' => 'Video', 'jenis' => 'tautan', 'tautan' => 'https://contoh.id/v'])->json('materi.id');

        $this->masuk('dina');
        $this->putJson("/api/materi/{$id}/selesai", ['selesai' => true])->assertUnprocessable()->assertJsonPath('kolom', 'selesai');
        $this->get("/api/materi/{$id}/berkas")->assertDownload('bab-1.pdf');
        $this->putJson("/api/materi/{$id}/selesai", ['selesai' => true])->assertNoContent();
        $this->putJson("/api/materi/{$video}/dilihat")->assertNoContent();
        $this->getJson('/api/materi')->assertOk()->assertJsonPath('materi.0.done', ['s1'])
            ->assertJsonPath('materi.1.lihat', ['s1'])->assertJsonPath('materi.1.done', []);
        $this->putJson("/api/materi/{$id}/selesai", ['selesai' => false])->assertNoContent();
        $this->getJson('/api/materi')->assertJsonPath('materi.0.done', []);

        // siswa lain hanya melihat progres dirinya; bukan anggota ditolak
        DB::table('materi_progres')->insert(['materi_id' => $id, 'siswa_id' => 's2', 'dilihat_at' => now(), 'selesai_at' => now()]);
        $this->getJson('/api/materi')->assertJsonPath('materi.0.lihat', ['s1']);
        $this->masuk('raka');
        $this->get("/api/materi/{$id}/berkas")->assertForbidden();
        $this->putJson("/api/materi/{$id}/selesai", ['selesai' => false])->assertForbidden();
        $this->getJson('/api/materi')->assertOk()->assertJsonCount(0, 'materi');
        $this->masuk('ortudina');
        $this->getJson('/api/materi')->assertOk()->assertJsonPath('materi.0.lihat', ['s1']);

        $this->masuk('gurusari');
        $this->getJson('/api/materi')->assertJsonPath('materi.0.done', ['s2'])->assertJsonPath('materi.0.lihat', ['s1', 's2']);
    }

    public function test_ruang_kelas_guru_memuat_jawaban_mapel(): void
    {
        $this->masuk('gurusari');
        $this->getJson('/api/mapel/k1/jawaban')->assertOk()->assertJsonCount(1, 'jawaban')->assertJsonPath('jawaban.0.id', 'j-dina');
        $this->getJson('/api/mapel/k2/jawaban')->assertForbidden();
        $this->masuk('dina');
        $this->getJson('/api/mapel/k1/jawaban')->assertForbidden();
    }

    private function pdf(): UploadedFile
    {
        return UploadedFile::fake()->create('bab-1.pdf', 10, 'application/pdf');
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])->assertOk();
    }
}
