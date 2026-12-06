<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;
use ZipArchive;

/** Fase 3: ubah/hapus tugas, nilai banyak sekaligus, komentar jawaban, ZIP berkas, dan data halaman tugas/riwayat. */
final class TugasPenilaianTest extends TestCase
{
    use RefreshDatabase;

    private const JSON = ['Accept' => 'application/json'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        Storage::fake('local');
        $this->travelTo(Carbon::parse('2026-12-07T08:00:00+07:00'));
    }

    public function test_guru_mengubah_tugas_sesuai_tenggat_nilai_maks_dan_versi(): void
    {
        $this->masuk('gurusari');
        $tugas = $this->post('/api/tugas', $this->tugas(['lampiran' => $this->pdf('soal-1.pdf')]), self::JSON)->assertCreated()->json('tugas');
        $lama = DB::table('tugas')->where('id', $tugas['id'])->value('lampiran_path');
        $ubah = fn (array $isian) => $this->post("/api/tugas/{$tugas['id']}", $isian + ['_method' => 'PUT'] + $this->tugas(['tenggat' => $tugas['tenggat'], 'versi' => 0]), self::JSON);

        $this->masuk('gurubudi');
        $ubah([])->assertForbidden();
        $this->masuk('gurusari');
        $ubah(['versi' => 3])->assertConflict();
        $ubah(['tenggat' => now()->subHour()->toIso8601String()])->assertUnprocessable()->assertJsonPath('kolom', 'tenggat');

        // tenggat yang tidak diubah tetap boleh walau sudah lewat [T1]
        $this->travel(3)->hours();
        $ubah(['judul' => 'Latihan revisi', 'lampiran' => $this->pdf('soal-2.pdf')])->assertOk()
            ->assertJsonPath('tugas.judul', 'Latihan revisi')->assertJsonPath('tugas.file', 'soal-2.pdf')->assertJsonPath('tugas.versi', 1);
        Storage::disk('local')->assertMissing($lama);

        // nilai maksimal tidak boleh di bawah nilai tertinggi yang sudah diberikan [T3]
        DB::table('jawaban')->insert(['id' => 'j1', 'tugas_id' => $tugas['id'], 'siswa_id' => 's1', 'teks' => 'a', 'dikumpulkan_at' => now()->utc(), 'terlambat' => 0, 'status' => 'sudah dinilai', 'nilai' => 91]);
        $ubah(['versi' => 1, 'max' => 90])->assertUnprocessable()->assertJsonPath('kolom', 'max')
            ->assertJsonPath('galat', 'Nilai maksimal tidak boleh di bawah 91, nilai tertinggi yang sudah diberikan untuk tugas ini.');
        $ubah(['versi' => 1, 'max' => 95])->assertOk()->assertJsonPath('tugas.max', 95);
        $this->assertCount(1, Storage::disk('local')->allFiles());
    }

    public function test_hapus_tugas_beserta_jawaban_dan_berkasnya(): void
    {
        $this->masuk('gurusari');
        $tugas = $this->post('/api/tugas', $this->tugas(['lampiran' => $this->pdf('soal.pdf')]), self::JSON)->assertCreated()->json('tugas.id');
        $this->masuk('dina');
        $this->post("/api/tugas/{$tugas}/jawaban", ['_method' => 'PUT', 'berkas' => $this->pdf('jawaban.pdf')], self::JSON)->assertCreated();
        $this->assertCount(2, Storage::disk('local')->allFiles());

        $this->deleteJson("/api/tugas/{$tugas}")->assertForbidden();
        $this->masuk('gurubudi');
        $this->deleteJson("/api/tugas/{$tugas}")->assertForbidden();
        $this->masuk('gurusari');
        $this->deleteJson("/api/tugas/{$tugas}")->assertNoContent();
        $this->deleteJson("/api/tugas/{$tugas}")->assertNotFound();
        $this->assertDatabaseMissing('jawaban', ['tugas_id' => $tugas]);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_simpan_semua_nilai_dalam_satu_transaksi(): void
    {
        DB::table('mapel_anggota')->insert(['mapel_id' => 'k1', 'siswa_id' => 's2']);
        $this->masuk('gurusari');
        $tugas = $this->postJson('/api/tugas', $this->tugas())->assertCreated()->json('tugas.id');
        $jawaban = [];
        foreach (['dina', 'raka'] as $siswa) {
            $this->masuk($siswa);
            $jawaban[] = $this->putJson("/api/tugas/{$tugas}/jawaban", ['teks' => 'Jawaban '.$siswa])->assertCreated()->json('jawaban.id');
        }
        $url = "/api/tugas/{$tugas}/nilai";
        $this->putJson($url, ['nilai' => [['id' => $jawaban[0], 'nilai' => 80, 'versi' => 0]]])->assertForbidden();

        $this->masuk('gurusari');
        $this->putJson($url, ['nilai' => []])->assertUnprocessable()->assertJsonPath('galat', 'Tidak ada nilai baru atau perubahan untuk disimpan.');
        // satu nilai salah membatalkan semua baris
        $this->putJson($url, ['nilai' => [['id' => $jawaban[0], 'nilai' => 80, 'versi' => 0], ['id' => $jawaban[1], 'nilai' => 101, 'versi' => 0]]])
            ->assertUnprocessable();
        $this->assertDatabaseHas('jawaban', ['id' => $jawaban[0], 'nilai' => null]);
        $this->putJson($url, ['nilai' => [['id' => 'j-raka', 'nilai' => 80, 'versi' => 0]]])->assertNotFound();

        $this->putJson($url, ['nilai' => [['id' => $jawaban[0], 'nilai' => 80, 'versi' => 0], ['id' => $jawaban[1], 'nilai' => 70, 'fb' => 'Lengkapi', 'versi' => 0]]])
            ->assertOk()->assertJsonPath('berubah', ['nilai' => 2, 'fb' => 0]);
        $this->putJson($url, ['nilai' => [['id' => $jawaban[0], 'nilai' => 80, 'fb' => 'Bagus', 'versi' => 1]]])
            ->assertOk()->assertJsonPath('berubah', ['nilai' => 0, 'fb' => 1]);
        $this->putJson($url, ['nilai' => [['id' => $jawaban[1], 'nilai' => 75, 'versi' => 0]]])->assertConflict();
        $this->assertDatabaseHas('jawaban', ['id' => $jawaban[1], 'nilai' => 70, 'umpan_balik' => 'Lengkapi', 'status' => 'sudah dinilai']);
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 'o2', 'pesan' => 'Nilai Latihan baru: 70/100']);
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 's1', 'pesan' => 'Umpan balik baru untuk Latihan baru']);
    }

    public function test_komentar_privat_hanya_untuk_pengampu_dan_pemilik_jawaban(): void
    {
        $this->masuk('dina');
        $url = '/api/jawaban/j-dina/komentar';
        $this->postJson($url, ['isi' => ' '])->assertUnprocessable()->assertJsonPath('kolom', 'isi');
        $this->postJson($url, ['isi' => 'Bu, apakah boleh revisi?'])->assertCreated()
            ->assertJsonPath('kom.0.dari', 's1')->assertJsonPath('kom.0.isi', 'Bu, apakah boleh revisi?');
        $judul = DB::table('tugas')->where('id', 't-lama')->value('judul');
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 'g1', 'tujuan' => 'penilaian', 'pesan' => "Dina mengomentari tugas \"{$judul}\": Bu, apakah boleh revisi?"]);
        $this->getJson('/api/tugas')->assertOk()->assertJsonPath('tugas.0.jawaban.kom.0.isi', 'Bu, apakah boleh revisi?');

        foreach (['raka', 'ortudina', 'gurubudi'] as $orang) {
            $this->masuk($orang);
            $this->getJson($url)->assertForbidden();
            $this->postJson($url, ['isi' => 'Halo'])->assertForbidden();
        }

        $this->masuk('gurusari');
        $this->postJson($url, ['isi' => 'Boleh, sebelum Jumat.'])->assertCreated()->assertJsonCount(2, 'kom');
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 's1', 'tujuan' => 'tugas']);
        $this->getJson('/api/tugas/t-lama/jawaban')->assertOk()->assertJsonPath('jawaban.0.kom.1.dari', 'g1');
    }

    public function test_guru_mengunduh_semua_berkas_jawaban_sebagai_zip(): void
    {
        DB::table('mapel_anggota')->insert(['mapel_id' => 'k1', 'siswa_id' => 's2']);
        $this->masuk('gurusari');
        $tugas = $this->postJson('/api/tugas', $this->tugas())->assertCreated()->json('tugas.id');
        $this->getJson("/api/tugas/{$tugas}/berkas.zip")->assertNotFound()->assertJsonPath('galat', 'Belum ada berkas jawaban untuk tugas ini.');
        foreach (['dina', 'raka'] as $siswa) {
            $this->masuk($siswa);
            $this->post("/api/tugas/{$tugas}/jawaban", ['_method' => 'PUT', 'berkas' => $this->pdf('jawaban.pdf')], self::JSON)->assertCreated();
        }

        $this->getJson("/api/tugas/{$tugas}/berkas.zip")->assertForbidden();
        $this->masuk('gurusari');
        $respons = $this->get("/api/tugas/{$tugas}/berkas.zip")->assertOk()->assertDownload('Latihan baru - jawaban.zip');
        $zip = new ZipArchive;
        $this->assertTrue($zip->open($respons->baseResponse->getFile()->getPathname()));
        $this->assertSame(['Dina - jawaban.pdf', 'Raka - jawaban.pdf'], [$zip->getNameIndex(0), $zip->getNameIndex(1)]);
        $zip->close();
    }

    public function test_data_halaman_tugas_dan_riwayat(): void
    {
        $this->masuk('gurusari');
        $tugas = $this->postJson('/api/tugas', $this->tugas())->assertCreated()->json('tugas.id');
        $this->getJson('/api/mapel')->assertOk()->assertJsonPath('mapel.0.members', ['s1'])->assertJsonPath('mapel.0.guru', 'g1')
            ->assertJsonPath('pengguna', [['id' => 'g1', 'n' => 'Bu Sari', 'r' => 'guru'], ['id' => 's1', 'n' => 'Dina', 'r' => 'siswa']]);
        $this->getJson('/api/tugas')->assertOk()->assertJsonPath('tugas.0.id', 't-lama')->assertJsonPath('tugas.0.jumlahJawaban', 1)
            ->assertJsonPath('tugas.1.jumlahJawaban', 0);

        // riwayat memuat tugas yang belum dikumpulkan dan hanya anggota yang diminta
        DB::table('mapel_anggota')->insert(['mapel_id' => 'k1', 'siswa_id' => 's2']);
        $this->masuk('ortudina');
        $this->getJson('/api/riwayat')->assertOk()
            ->assertJsonPath('mapel.0.members', ['s1'])
            ->assertJsonPath('tugas.1.id', $tugas)
            ->assertJsonCount(1, 'jawaban')->assertJsonPath('jawaban.0.nilai', 87)
            ->assertJsonPath('anak.0.nama', 'Dina');
    }

    /** @return array<string, mixed> */
    private function tugas(array $ubah = []): array
    {
        return $ubah + ['k' => 'k1', 'judul' => 'Latihan baru', 'desk' => 'Kerjakan dua soal.', 'tenggat' => now()->addHours(2)->toIso8601String(), 'max' => 100];
    }

    private function pdf(string $nama): UploadedFile
    {
        return UploadedFile::fake()->create($nama, 10, 'application/pdf');
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])->assertOk();
    }
}
