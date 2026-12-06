<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class KelolaMapelTest extends TestCase
{
    use RefreshDatabase;

    private const SANDI = 'Sandi-Uji-2026';

    private const PERIODE = ['tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil'];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        DB::table('pengaturan')->insert(['id' => 1, 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil']);
        foreach ([['admin', 'admin'], ['g1', 'guru'], ['g2', 'guru'], ['s1', 'siswa'], ['s2', 'siswa'], ['s3', 'siswa']] as [$id, $peran]) {
            DB::table('pengguna')->insert(['id' => $id, 'username' => $id, 'password_hash' => Hash::make(self::SANDI), 'nama' => strtoupper($id), 'peran' => $peran]);
        }
        foreach ([['r1', 'XI A', ['s1', 's2']], ['r2', 'XI B', []], ['r3', 'XI C', ['s3']]] as [$id, $nama, $anggota]) {
            DB::table('rombel')->insert(['id' => $id, 'nama' => $nama, 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027']);
            foreach ($anggota as $s) {
                DB::table('rombel_anggota')->insert(['rombel_id' => $id, 'siswa_id' => $s] + self::PERIODE);
            }
        }
        DB::table('mapel')->insert(['id' => 'k1', 'nama_kelas' => 'XI A', 'mapel' => 'Matematika', 'guru_id' => 'g1', 'rombel_id' => 'r1'] + self::PERIODE);
        DB::table('mapel')->insert(['id' => 'k2', 'nama_kelas' => 'Ekskul', 'mapel' => 'Robotika', 'guru_id' => 'g2'] + self::PERIODE);
        DB::table('mapel_anggota')->insert([['mapel_id' => 'k1', 'siswa_id' => 's1'], ['mapel_id' => 'k1', 'siswa_id' => 's2'], ['mapel_id' => 'k2', 'siswa_id' => 's3']]);
        $this->masuk('admin');
    }

    public function test_hanya_admin_yang_mengelola_mapel(): void
    {
        $this->masuk('g1');
        $this->postJson('/api/mapel', $this->mapel())->assertForbidden();
        $this->deleteJson('/api/mapel', ['id' => ['k1']])->assertForbidden();
        $this->postJson('/api/mapel/k2/anggota/s1')->assertForbidden();
    }

    public function test_mapel_baru_terhubung_ke_rombel_dan_membawa_materi_awal(): void
    {
        $pdf = UploadedFile::fake()->create('Bab 1.pdf', 20, 'application/pdf');
        $hasil = $this->post('/api/mapel', $this->mapel(['nama' => 'xi a', 'kkm' => 0, 'tautan' => 'youtube.com/watch?v=1', 'materi' => $pdf]), ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('materi', 2)->assertJsonPath('rombel', 'XI A')->json();
        $this->assertDatabaseHas('mapel', ['id' => $hasil['id'], 'rombel_id' => 'r1', 'kkm' => 75, 'guru_id' => 'g2']);
        $this->assertSame(['s1', 's2'], DB::table('mapel_anggota')->where('mapel_id', $hasil['id'])->orderBy('siswa_id')->pluck('siswa_id')->all());
        $this->assertDatabaseHas('materi', ['mapel_id' => $hasil['id'], 'jenis' => 'tautan', 'tautan' => 'https://youtube.com/watch?v=1']);
        $berkas = DB::table('materi')->where(['mapel_id' => $hasil['id'], 'jenis' => 'berkas'])->first();
        $this->assertSame(['Bab 1', 'Bab 1.pdf'], [$berkas->judul, $berkas->berkas_nama]);
        Storage::disk('local')->assertExists($berkas->berkas_path);
        $this->assertDatabaseHas('notifikasi', ['penerima_id' => 'g2', 'mapel_id' => $hasil['id'], 'pesan' => 'Anda mengampu Fisika di xi a']);
    }

    public function test_isian_mapel_salah_ditolak_tanpa_meninggalkan_berkas(): void
    {
        $tolak = fn (array $ubah, string $kolom) => $this->post('/api/mapel', $this->mapel($ubah), ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonPath('kolom', $kolom);
        $tolak(['mapel' => ' MATEMATIKA ', 'nama' => 'XI A'], 'mapel');
        $tolak(['tahun' => '2027/2028', 'rombel' => 'r1'], 'rombel');
        $tolak(['guru' => 's1'], 'guru');
        $tolak(['tahun' => '2026-2027'], 'tahun');
        $tolak(['tautan' => 'ftp://contoh.id/video'], 'tautan');
        $tolak(['materi' => UploadedFile::fake()->create('virus.exe', 5)], 'materi');
        // berkas yang sudah disimpan dihapus lagi saat mapel ditolak
        $tolak(['mapel' => 'Matematika', 'nama' => 'XI A', 'materi' => UploadedFile::fake()->create('a.pdf', 5, 'application/pdf')], 'mapel');
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertDatabaseCount('mapel', 2);
    }

    public function test_ubah_mapel_menjaga_riwayat_dan_jadwal(): void
    {
        DB::table('jadwal')->insert(['id' => 'j1', 'mapel_id' => 'k1', 'rombel_id' => 'r1', 'hari' => 1, 'mulai' => '07:00', 'selesai' => '08:00']);
        DB::table('jadwal')->insert(['id' => 'j2', 'mapel_id' => 'k2', 'rombel_id' => 'r2', 'hari' => 1, 'mulai' => '07:30', 'selesai' => '08:30']);
        $ubah = fn (array $isian) => $this->putJson('/api/mapel/k1', $isian + $this->mapel(['nama' => 'XI A', 'mapel' => 'Matematika', 'guru' => 'g1', 'rombel' => 'r1', 'versi' => 0]));

        $ubah(['guru' => 'g2'])->assertUnprocessable()->assertJsonPath('kolom', 'guru')
            ->assertJsonPath('galat', 'G2 sudah mengajar Robotika di Ekskul pada Senin 07:30–08:30, bentrok dengan jadwal mata pelajaran ini.');
        $ubah(['versi' => 5])->assertConflict();

        // pindah rombel tanpa riwayat: jadwal dan anggota ikut pindah
        $ubah(['rombel' => 'r3', 'kkm' => 80])->assertOk();
        $this->assertDatabaseHas('mapel', ['id' => 'k1', 'rombel_id' => 'r3', 'kkm' => 80, 'versi' => 1]);
        $this->assertDatabaseHas('jadwal', ['id' => 'j1', 'rombel_id' => 'r3']);
        $this->assertSame(['s3'], DB::table('mapel_anggota')->where('mapel_id', 'k1')->pluck('siswa_id')->all());

        // setelah ada presensi, periode dan rombel tidak bisa dipindah (K6a)
        DB::table('presensi_pertemuan')->insert(['id' => 'p1', 'mapel_id' => 'k1', 'tanggal' => '2026-09-07']);
        $ubah(['versi' => 1, 'rombel' => 'r3', 'sem' => 'Genap'])->assertUnprocessable()->assertJsonPath('kolom', 'sem')
            ->assertJsonPath('galat', fn ($g) => str_contains($g, 'riwayat belajar'));
        $ubah(['versi' => 1, 'rombel' => 'r3', 'kkm' => 70])->assertOk();
    }

    public function test_hapus_banyak_mapel_beserta_isi_dan_berkasnya(): void
    {
        foreach (['materi-k1', 'soal-k1', 'jawaban-s1'] as $berkas) {
            Storage::disk('local')->put("elma-lampiran/{$berkas}", 'isi');
        }
        DB::table('materi')->insert(['id' => 'm1', 'mapel_id' => 'k1', 'judul' => 'Bab 1', 'jenis' => 'berkas', 'berkas_nama' => 'a.pdf', 'berkas_path' => 'elma-lampiran/materi-k1']);
        DB::table('tugas')->insert(['id' => 't1', 'mapel_id' => 'k1', 'judul' => 'T', 'deskripsi' => 'D', 'tenggat' => '2026-12-31 10:00:00', 'lampiran_nama' => 'soal.pdf', 'lampiran_path' => 'elma-lampiran/soal-k1']);
        DB::table('jawaban')->insert(['id' => 'j1', 'tugas_id' => 't1', 'siswa_id' => 's1', 'berkas_nama' => 'b.pdf', 'berkas_path' => 'elma-lampiran/jawaban-s1', 'dikumpulkan_at' => '2026-12-01 00:00:00', 'terlambat' => 0, 'status' => 'terkumpul']);
        DB::table('notifikasi')->insert(['id' => 'n1', 'penerima_id' => 's1', 'mapel_id' => 'k1', 'pesan' => 'Tugas baru: T', 'tujuan' => 'tugas']);

        $this->deleteJson('/api/mapel', ['id' => ['k1', 'tidak-ada']])->assertNotFound();
        $this->deleteJson('/api/mapel', ['id' => ['k1', 'k2']])->assertOk()->assertJsonPath('dihapus', 2);
        foreach (['mapel', 'mapel_anggota', 'materi', 'tugas', 'jawaban', 'notifikasi'] as $tabel) {
            $this->assertDatabaseCount($tabel, 0);
        }
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_daftarkan_keluarkan_dan_pindahkan_siswa(): void
    {
        $this->postJson('/api/mapel/k1/anggota/s3')->assertConflict()->assertJsonPath('galat', fn ($g) => str_contains($g, 'mengikuti kelasnya'));
        $this->postJson('/api/mapel/k2/anggota/s1')->assertNoContent();
        $this->postJson('/api/mapel/k2/anggota/s1')->assertConflict();
        $this->postJson('/api/mapel/k2/anggota/g1')->assertNotFound();
        $this->deleteJson('/api/mapel/k2/anggota/s1')->assertNoContent();
        $this->deleteJson('/api/mapel/k2/anggota/s1')->assertNotFound();

        DB::table('mapel')->insert(['id' => 'k3', 'nama_kelas' => 'Ekskul', 'mapel' => 'Paduan Suara', 'guru_id' => 'g1'] + self::PERIODE);
        DB::table('mapel_anggota')->insert(['mapel_id' => 'k3', 'siswa_id' => 's3']);
        $this->postJson('/api/mapel/k2/anggota/s3/pindah', ['ke' => 'k1'])->assertUnprocessable()->assertJsonPath('kolom', 'ke');
        $this->postJson('/api/mapel/k2/anggota/s3/pindah', ['ke' => 'k3'])->assertUnprocessable()->assertJsonPath('galat', 'Siswa itu sudah terdaftar di mata pelajaran tujuan.');
        DB::table('mapel_anggota')->where('mapel_id', 'k3')->delete();
        $this->postJson('/api/mapel/k2/anggota/s3/pindah', ['ke' => 'k3'])->assertNoContent();
        $this->assertSame(['k3'], DB::table('mapel_anggota')->where('siswa_id', 's3')->pluck('mapel_id')->all());
    }

    /**
     * @param  array<string, mixed>  $ubah
     * @return array<string, mixed>
     */
    private function mapel(array $ubah = []): array
    {
        return $ubah + ['nama' => 'XI B', 'mapel' => 'Fisika', 'tahun' => '2026/2027', 'sem' => 'Ganjil', 'kkm' => 75, 'guru' => 'g2', 'rombel' => ''];
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => self::SANDI])->assertOk();
    }
}
