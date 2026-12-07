<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Fase 6d: Kelola Data — ekspor lalu ganti menghasilkan data yang sama, kosongkan menyisakan admin. */
final class CadanganTest extends TestCase
{
    use RefreshDatabase;

    public function test_ekspor_ganti_dan_kosongkan_data(): void
    {
        Storage::fake('local');
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        $this->travelTo(Carbon::parse('2026-12-07 09:00', 'Asia/Jakarta'));
        DB::table('rombel')->insert(['id' => 'r1', 'nama' => 'XI A', 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027', 'wali_id' => 'g1']);
        DB::table('rombel_anggota')->insert(['rombel_id' => 'r1', 'siswa_id' => 's1', 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil']);
        DB::table('mapel')->where('id', 'k1')->update(['rombel_id' => 'r1']);
        Storage::disk('local')->put('elma-lampiran/modul', '%PDF-1.4 modul uji');
        DB::table('materi')->insert(['id' => 'm1', 'mapel_id' => 'k1', 'judul' => 'Modul', 'jenis' => 'berkas',
            'berkas_nama' => 'modul.pdf', 'berkas_path' => 'elma-lampiran/modul']);

        $this->masuk('gurusari');
        $this->getJson('/api/cadangan')->assertForbidden();
        $kuis = $this->postJson('/api/kuis', [
            'k' => 'k1', 'judul' => 'Kuis rasio', 'buka' => '2026-12-07T08:00:00+07:00', 'tutup' => '2026-12-07T10:00:00+07:00',
            'durasi' => 30, 'tampilkanNilai' => true, 'izinkanTinjauan' => true, 'soal' => [['q' => '1 + 1?', 'o' => ['1', '2', '3', '4'], 'a' => 1]],
        ])->assertCreated()->json('kuis.id');
        $this->postJson('/api/forum', ['tujuan' => 'k1', 'judul' => 'Halo', 'isi' => 'Selamat pagi'])->assertCreated();
        $this->putJson('/api/rapor/catatan', ['siswa' => 's1', 'tahun' => '2026/2027', 'semester' => 'Ganjil', 'isi' => 'Rajin'])->assertOk();
        $this->masuk('dina');
        $this->postJson("/api/kuis/{$kuis}/mulai")->assertCreated();
        $this->putJson("/api/kuis/{$kuis}/jawaban", ['versi' => 0, 'jawaban' => [1]])->assertOk();

        $this->masuk('adminuji');
        $awal = $this->getJson('/api/cadangan?berkas=1&kredensial=1')->assertOk()->assertJsonPath('format', 'elma-cadangan')
            ->assertJsonPath('berkas.0.id', 'm1')->assertJsonMissingPath('data.users.0.p')->assertJsonStructure(['data' => ['users' => [['ph']]]])->json();
        $this->assertSame('%PDF-1.4 modul uji', base64_decode($awal['berkas'][0]['isi']));

        // editor JSON: tanpa daftar berkas, lampiran tersimpan dipertahankan di path baru
        $editor = $this->getJson('/api/cadangan')->assertOk()->assertJsonMissingPath('data.users.0.ph')->json();
        $this->getJson('/api/cadangan?berkas=1')->assertOk()->assertJsonMissingPath('data.users.0.ph');
        $this->putJson('/api/cadangan', ['data' => $editor['data'], 'versiData' => $editor['versiData']])
            ->assertOk()->assertJsonPath('keluar', false)->assertJsonPath('berkas', 1);
        $this->assertSame($awal, $this->getJson('/api/cadangan?berkas=1&kredensial=1')->json());
        Storage::disk('local')->assertMissing('elma-lampiran/modul');
        $this->masuk('dina');
        $this->getJson('/api/kuis')->assertOk()->assertJsonPath('kuis.0.id', $kuis);

        $this->masuk('adminuji');
        $this->deleteJson('/api/cadangan')->assertOk()->assertJsonPath('keluar', false);
        $this->assertSame(['admin'], DB::table('pengguna')->distinct()->pluck('peran')->all());
        $this->assertDatabaseCount('mapel', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());

        // impor berkas cadangan lengkap memulihkan semuanya, termasuk lampiran
        $this->putJson('/api/cadangan', ['data' => $awal['data'], 'berkas' => $awal['berkas']])->assertOk();
        $this->assertSame($awal, $this->getJson('/api/cadangan?berkas=1&kredensial=1')->json());

        $tanpaAdmin = array_values(array_filter($awal['data']['users'], fn (array $x): bool => $x['r'] !== 'admin'));
        $this->putJson('/api/cadangan', ['data' => ['users' => $tanpaAdmin] + $awal['data'], 'berkas' => []])->assertUnprocessable();
        $this->assertDatabaseHas('pengguna', ['username' => 'adminuji']);
    }

    public function test_impor_password_lama_yang_terlalu_panjang_mempertahankan_data(): void
    {
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        $this->masuk('adminuji');
        $paket = $this->getJson('/api/cadangan?kredensial=1')->assertOk()->json();
        $paket['data']['users'][0]['p'] = str_repeat('é', 37);
        $this->putJson('/api/cadangan', ['data' => $paket['data'], 'berkas' => []])
            ->assertUnprocessable()->assertJsonPath('galat', fn ($pesan) => str_contains($pesan, '72 byte'));
        $this->assertDatabaseCount('pengguna', 7);
        $this->assertDatabaseHas('jawaban', ['id' => 'j-dina', 'nilai' => 87]);
    }

    public function test_editor_usang_ditolak_setelah_guru_menyimpan_nilai(): void
    {
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        $this->travelTo(Carbon::parse('2026-12-07 09:00', 'Asia/Jakarta'));
        $this->masuk('adminuji');
        $editor = $this->getJson('/api/cadangan')->assertOk()->json();
        foreach ($editor['data']['users'] as $user) {
            $this->assertArrayNotHasKey('ph', $user);
        }
        $editor['data']['users'][0]['n'] = 'Nama admin baru';
        $this->putJson('/api/cadangan', ['data' => $editor['data']])->assertUnprocessable()->assertJsonPath('kolom', 'versiData');

        $this->masuk('gurusari');
        $this->putJson('/api/jawaban/j-dina/nilai', ['nilai' => 95, 'versi' => 0])->assertOk();
        $this->masuk('adminuji');
        $this->putJson('/api/cadangan', ['data' => $editor['data'], 'versiData' => $editor['versiData']])->assertConflict();
        $this->assertDatabaseHas('jawaban', ['id' => 'j-dina', 'nilai' => 95]);
        $this->assertDatabaseMissing('pengguna', ['nama' => 'Nama admin baru']);
    }

    public function test_editor_tetap_tersimpan_saat_pengguna_login_dan_membaca_notifikasi(): void
    {
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        $this->travelTo(Carbon::parse('2026-12-07 09:00', 'Asia/Jakarta'));
        DB::table('notifikasi')->insert(['id' => 'n1', 'penerima_id' => 's1', 'mapel_id' => 'k1', 'pesan' => 'Tugas baru', 'tujuan' => 'tugas']);
        $this->masuk('adminuji');
        $editor = $this->getJson('/api/cadangan')->assertOk()->json();
        $editor['data']['users'][0]['n'] = 'Nama admin baru';

        $this->travel(5)->minutes();
        $this->masuk('gurusari');
        $this->masuk('dina');
        $this->putJson('/api/notifikasi/n1/dibaca')->assertNoContent();
        $this->postJson('/api/lupa-password', ['username' => 'gurusari'])->assertOk();
        $loginGuru = DB::table('pengguna')->where('username', 'gurusari')->first(['jumlah_login', 'login_terakhir', 'minta_reset_at']);

        $this->masuk('adminuji');
        $this->putJson('/api/cadangan', ['data' => $editor['data'], 'versiData' => $editor['versiData']])->assertOk();
        $this->assertDatabaseHas('pengguna', ['nama' => 'Nama admin baru']);
        $this->assertDatabaseHas('pengguna', ['username' => 'gurusari'] + (array) $loginGuru);
        $this->assertDatabaseHas('notifikasi', ['id' => 'n1', 'dibaca' => true]);
    }

    public function test_pemulihan_mempertahankan_jadwal_pengganti_dan_jam_asli_presensi(): void
    {
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        $this->travelTo(Carbon::parse('2026-12-07 12:00', 'Asia/Jakarta'));
        DB::table('rombel')->insert(['id' => 'r1', 'nama' => 'XI A', 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027']);
        DB::table('rombel_anggota')->insert(['rombel_id' => 'r1', 'siswa_id' => 's1', 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil']);
        DB::table('mapel')->where('id', 'k1')->update(['rombel_id' => 'r1']);
        DB::table('jadwal')->insert(['id' => 'jadwal-baru', 'mapel_id' => 'k1', 'rombel_id' => 'r1', 'hari' => 1, 'mulai' => '10:00:00', 'selesai' => '11:00:00']);
        DB::table('presensi_pertemuan')->insert([
            'id' => 'pertemuan-awal', 'mapel_id' => 'k1', 'tanggal' => '2026-12-07',
            'slot_asal' => 'jadwal-lama', 'jadwal_id' => 'jadwal-baru', 'jam_mulai' => '07:00:00', 'jam_selesai' => '08:00:00',
        ]);
        DB::table('presensi_siswa')->insert(['pertemuan_id' => 'pertemuan-awal', 'siswa_id' => 's1', 'status' => 'H']);

        $this->masuk('adminuji');
        $paket = $this->getJson('/api/cadangan?berkas=1&kredensial=1')->assertOk()->json();
        $this->putJson('/api/cadangan', ['data' => $paket['data'], 'berkas' => $paket['berkas']])->assertOk();

        $this->masuk('gurusari');
        $isian = ['k' => 'k1', 'jadwal' => 'jadwal-baru', 'tgl' => '2026-12-07', 'data' => ['s1' => 'A']];
        $this->putJson('/api/presensi', $isian)->assertConflict();
        $this->putJson('/api/presensi', $isian + ['versi' => 0])->assertOk()->assertJsonPath('id', 'pertemuan-awal');
        $this->assertDatabaseCount('presensi_pertemuan', 1);
        $this->assertDatabaseHas('presensi_pertemuan', [
            'id' => 'pertemuan-awal', 'slot_asal' => 'jadwal-lama', 'jadwal_id' => 'jadwal-baru', 'jam_mulai' => '07:00:00',
        ]);
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])->assertOk();
    }
}
