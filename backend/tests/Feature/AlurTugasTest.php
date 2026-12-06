<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class AlurTugasTest extends TestCase
{
    use RefreshDatabase;

    public function test_cadangan_lama_bisa_dipulihkan_dengan_nilai_dan_waktu_yang_tepat(): void
    {
        $this->impor();
        $akun = DB::table('pengguna')->where('id', 'g1')->first();
        $this->assertTrue(Hash::check('Sandi-Uji-2026', $akun->password_hash));
        $this->assertDatabaseHas('jawaban', [
            'id' => 'j-dina', 'nilai' => 87, 'terlambat' => false, 'dikumpulkan_at' => '2026-11-20 08:30:00',
        ]);
        $this->assertDatabaseHas('tugas', ['id' => 't-lama', 'lampiran_nama' => 'soal-lama.pdf', 'lampiran_path' => null]);
        $this->artisan('elma:impor-cadangan', ['path' => $this->lokasiCadangan()])->assertFailed();
        $this->assertDatabaseCount('pengguna', 7);
    }

    public function test_cadangan_yang_gagal_membatalkan_semua_perubahan(): void
    {
        $cadangan = json_decode(file_get_contents($this->lokasiCadangan()), true, flags: JSON_THROW_ON_ERROR);
        $cadangan['classes'][1]['members'][] = 'akun-tidak-ada';
        // Validasi awal tetap lolos supaya pengujian mencapai transaksi yang sudah menulis akun.
        $path = tempnam(sys_get_temp_dir(), 'elma-test-');
        file_put_contents($path, json_encode($cadangan, JSON_THROW_ON_ERROR));

        try {
            $this->artisan('elma:impor-cadangan', ['path' => $path])->assertFailed();
            $this->assertDatabaseCount('pengguna', 0);
            $this->assertDatabaseCount('pengaturan', 0);
            $this->assertDatabaseCount('mapel', 0);
        } finally {
            unlink($path);
        }
    }

    public function test_importir_melaporkan_atribut_lama_yang_belum_didukung(): void
    {
        $cadangan = json_decode(file_get_contents($this->lokasiCadangan()), true, flags: JSON_THROW_ON_ERROR);
        $cadangan['kumpul'][0]['kom'] = [['isi' => 'Komentar yang tidak termasuk alur ini.']];
        $path = tempnam(sys_get_temp_dir(), 'elma-test-');
        file_put_contents($path, json_encode($cadangan, JSON_THROW_ON_ERROR));

        try {
            $this->artisan('elma:impor-cadangan', ['path' => $path])->assertFailed();
            $this->assertDatabaseCount('pengguna', 0);
            $this->artisan('elma:impor-cadangan', ['path' => $path, '--alur-tugas' => true])
                ->expectsOutput('Bagian yang dilewati: kumpul.kom.')
                ->assertSuccessful();
            $this->assertDatabaseHas('jawaban', ['id' => 'j-dina', 'nilai' => 87]);
        } finally {
            unlink($path);
        }
    }

    public function test_guru_siswa_dan_orang_tua_menyelesaikan_alur_tugas(): void
    {
        $this->impor();
        Storage::fake('local');

        $this->getJson('/api/tugas')->assertUnauthorized();
        $this->masuk('adminuji');
        $this->getJson('/api/pengguna')->assertOk()->assertJsonCount(7, 'pengguna')->assertJsonMissingPath('pengguna.0.password_hash');
        $this->postJson('/api/tugas', [])->assertForbidden();

        $this->masuk('gurusari');
        $this->getJson('/api/mapel')->assertOk()->assertJsonCount(1, 'mapel')->assertJsonPath('mapel.0.id', 'k1');
        $this->postJson('/api/tugas', $this->dataTugas('k2'))->assertForbidden();
        $tugas = $this->postJson('/api/tugas', $this->dataTugas())->assertCreated()->json('tugas.id');
        $this->getJson("/api/tugas/{$tugas}/jawaban")->assertOk()->assertJsonPath('belum.0.id', 's1');

        $this->masuk('raka');
        $this->putJson("/api/tugas/{$tugas}/jawaban", ['teks' => 'Jawaban luar kelas'])->assertForbidden();

        $this->masuk('dina');
        $this->getJson('/api/tugas')->assertOk()->assertJsonMissing(['id' => 't-raka']);
        $jawaban = $this->post("/api/tugas/{$tugas}/jawaban", [
            '_method' => 'PUT', 'teks' => 'Hasil perhitungan', 'berkas' => UploadedFile::fake()->create('jawaban.pdf', 10, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('jawaban.terlambat', false)->json('jawaban.id');

        $this->masuk('gurubudi');
        $this->putJson("/api/jawaban/{$jawaban}/nilai", ['nilai' => 80, 'versi' => 0])->assertForbidden();
        $this->getJson("/api/jawaban/{$jawaban}/berkas")->assertForbidden();

        $this->masuk('gurusari');
        $this->get("/api/jawaban/{$jawaban}/berkas")->assertDownload('jawaban.pdf');
        $this->putJson("/api/jawaban/{$jawaban}/nilai", ['nilai' => 101, 'versi' => 0])->assertUnprocessable()->assertJsonPath('kolom', 'nilai');
        $this->putJson("/api/jawaban/{$jawaban}/nilai", ['nilai' => 91, 'fb' => 'Rapi', 'versi' => 0])->assertOk()->assertJsonPath('jawaban.nilai', 91);
        $this->putJson("/api/jawaban/{$jawaban}/nilai", ['nilai' => 9, 'versi' => 0])->assertConflict();
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 'o1', 'tujuan' => 'riwayat']);

        $this->masuk('ortudina');
        $this->getJson('/api/riwayat?anak=s2')->assertForbidden();
        $this->getJson('/api/riwayat?anak=s1')->assertOk()->assertJsonFragment(['nilai' => 91])->assertJsonMissing(['id' => 'j-raka']);
        $this->get("/api/jawaban/{$jawaban}/berkas")->assertDownload('jawaban.pdf');

        $this->masuk('orturaka');
        $this->getJson("/api/jawaban/{$jawaban}/berkas")->assertForbidden();
    }

    public function test_tenggat_server_menolak_revisi_dan_menerima_pengumpulan_pertama_yang_terlambat(): void
    {
        $this->impor();
        $this->travelTo(Carbon::parse('2026-12-07T08:00:00+07:00'));
        $this->masuk('gurusari');
        $tugas = $this->postJson('/api/tugas', $this->dataTugas())->assertCreated()->json('tugas.id');
        $late = $this->postJson('/api/tugas', array_replace($this->dataTugas(), ['judul' => 'Tugas lain']))->assertCreated()->json('tugas.id');
        $this->masuk('dina');
        $this->putJson("/api/tugas/{$tugas}/jawaban", ['teks' => 'Jawaban asli'])->assertCreated();
        $this->travel(3)->hours();
        $this->putJson("/api/tugas/{$tugas}/jawaban", ['teks' => 'Revisi', 'versi' => 0])->assertUnprocessable();
        $this->putJson("/api/tugas/{$late}/jawaban", ['teks' => 'Pertama kali'])->assertCreated()->assertJsonPath('jawaban.terlambat', true);
        $this->assertDatabaseHas('jawaban', ['tugas_id' => $tugas, 'teks' => 'Jawaban asli', 'terlambat' => false, 'versi' => 0]);
    }

    public function test_konflik_versi_mempertahankan_lampiran_yang_sudah_diterima(): void
    {
        $this->impor();
        Storage::fake('local');
        $this->masuk('gurusari');
        $tugas = $this->postJson('/api/tugas', $this->dataTugas())->assertCreated()->json('tugas.id');
        $this->masuk('dina');
        $data = fn (string $nama, array $tambahan = []): array => [
            '_method' => 'PUT', 'berkas' => UploadedFile::fake()->create($nama, 10, 'application/pdf'), ...$tambahan,
        ];
        $url = "/api/tugas/{$tugas}/jawaban";
        $header = ['Accept' => 'application/json'];
        $jawaban = $this->post($url, $data('awal.pdf'), $header)->assertCreated()->json('jawaban.id');
        $this->post($url, $data('diterima.pdf', ['versi' => 0]), $header)->assertOk();
        $path = DB::table('jawaban')->where('id', $jawaban)->value('berkas_path');
        $this->post($url, $data('ditolak.pdf', ['versi' => 0]), $header)->assertConflict();
        $this->assertSame([$path], Storage::disk('local')->allFiles('elma-lampiran'));
        $this->assertDatabaseHas('jawaban', ['id' => $jawaban, 'berkas_nama' => 'diterima.pdf', 'versi' => 1]);
    }

    private function impor(): void
    {
        $this->artisan('elma:impor-cadangan', ['path' => $this->lokasiCadangan()])->assertSuccessful();
    }

    private function lokasiCadangan(): string
    {
        return base_path('tests/Fixtures/cadangan-lama-tugas.json');
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])
            ->assertOk()->assertJsonStructure(['csrf', 'pengguna']);
    }

    private function dataTugas(string $mapel = 'k1'): array
    {
        return [
            'k' => $mapel, 'judul' => 'Latihan baru', 'desk' => 'Kerjakan dua soal.',
            'tenggat' => now()->addHours(2)->toIso8601String(), 'max' => 100,
        ];
    }
}
