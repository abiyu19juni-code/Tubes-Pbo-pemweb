<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Rute yang sebelumnya belum punya tes: hapus kuis, agenda dan hapus presensi, unduh lampiran tugas. */
final class HapusDanUnduhTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        $this->travelTo(Carbon::parse('2026-12-07 09:00', 'Asia/Jakarta'));
        DB::table('rombel')->insert(['id' => 'r1', 'nama' => 'XI A', 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027', 'wali_id' => 'g1']);
        DB::table('mapel')->where('id', 'k1')->update(['rombel_id' => 'r1']);
        DB::table('jadwal')->insert(['id' => 'slot0', 'mapel_id' => 'k1', 'rombel_id' => 'r1', 'hari' => 1, 'mulai' => '07:00:00', 'selesai' => '08:00:00']);
    }

    public function test_kuis_hanya_dihapus_pengampu_dengan_versi_terbaru(): void
    {
        $this->masuk('gurusari');
        $id = $this->postJson('/api/kuis', [
            'k' => 'k1', 'judul' => 'Kuis rasio', 'buka' => '2026-12-07T08:00:00+07:00', 'tutup' => '2026-12-07T10:00:00+07:00',
            'durasi' => 30, 'tampilkanNilai' => true, 'izinkanTinjauan' => true, 'soal' => [['q' => '1 + 1?', 'o' => ['1', '2', '3', '4'], 'a' => 1]],
        ])->assertCreated()->json('kuis.id');

        $this->masuk('gurubudi');
        $this->deleteJson("/api/kuis/{$id}", ['versi' => 0])->assertForbidden();
        $this->masuk('dina');
        $this->deleteJson("/api/kuis/{$id}", ['versi' => 0])->assertForbidden();
        $this->masuk('gurusari');
        $this->deleteJson("/api/kuis/{$id}")->assertUnprocessable()->assertJsonPath('kolom', 'versi');
        $this->deleteJson("/api/kuis/{$id}", ['versi' => 5])->assertConflict();
        $this->deleteJson("/api/kuis/{$id}", ['versi' => 0])->assertNoContent();
        $this->assertDatabaseMissing('kuis', ['id' => $id]);
        $this->assertDatabaseMissing('kuis_soal', ['kuis_id' => $id]);
    }

    public function test_agenda_dan_hapus_presensi_milik_guru_pengampu(): void
    {
        $this->masuk('gurusari');
        $this->getJson('/api/presensi/agenda')->assertOk()->assertJsonPath('tgl', '2026-12-07')
            ->assertJsonPath('mapel.0.id', 'k1')->assertJsonCount(1, 'mapel')->assertJsonPath('jadwal.0.id', 'slot0')->assertJsonPath('riwayat', []);
        $this->masuk('dina');
        $this->getJson('/api/presensi/agenda')->assertForbidden();

        DB::table('presensi_pertemuan')->insert(['id' => 'p1', 'mapel_id' => 'k1', 'tanggal' => '2026-12-07', 'jadwal_id' => 'slot0', 'versi' => 1]);
        DB::table('presensi_siswa')->insert(['pertemuan_id' => 'p1', 'siswa_id' => 's1', 'status' => 'A']);
        DB::table('notifikasi')->insert(['id' => 'n1', 'penerima_id' => 'o1', 'anak_id' => 's1', 'pertemuan_id' => 'p1', 'mapel_id' => 'k1', 'pesan' => 'Alpa', 'tujuan' => 'presensi']);
        $this->masuk('gurubudi');
        $this->deleteJson('/api/presensi/p1', ['versi' => 1])->assertForbidden();
        $this->masuk('gurusari');
        $this->getJson('/api/presensi/agenda')->assertJsonPath('riwayat', ['k1']);
        $this->deleteJson('/api/presensi/p1', ['versi' => 0])->assertConflict();
        $this->deleteJson('/api/presensi/tidak-ada', ['versi' => 0])->assertNotFound();
        $this->deleteJson('/api/presensi/p1', ['versi' => 1])->assertNoContent();
        $this->assertDatabaseMissing('presensi_pertemuan', ['id' => 'p1']);
        $this->assertDatabaseMissing('presensi_siswa', ['pertemuan_id' => 'p1']);
        $this->assertDatabaseMissing('notifikasi', ['id' => 'n1']);
    }

    public function test_lampiran_tugas_hanya_untuk_pengampu_dan_anggota(): void
    {
        $this->masuk('gurusari');
        $id = $this->post('/api/tugas', [
            'k' => 'k1', 'judul' => 'Latihan', 'desk' => 'Kerjakan.', 'tenggat' => now()->addDay()->toIso8601String(), 'max' => 100,
            'lampiran' => UploadedFile::fake()->createWithContent('soal.pdf', '%PDF-1.4 soal'),
        ], ['Accept' => 'application/json'])->assertCreated()->json('tugas.id');

        $this->get("/api/tugas/{$id}/lampiran")->assertOk()->assertDownload('soal.pdf');
        $this->masuk('dina');
        $this->assertSame('%PDF-1.4 soal', $this->get("/api/tugas/{$id}/lampiran")->assertOk()->streamedContent());
        $this->getJson('/api/tugas/t-lama/lampiran')->assertNotFound();
        $this->masuk('raka');
        $this->getJson("/api/tugas/{$id}/lampiran")->assertForbidden();
        $this->masuk('ortudina');
        $this->getJson("/api/tugas/{$id}/lampiran")->assertForbidden();
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])->assertOk();
    }
}
