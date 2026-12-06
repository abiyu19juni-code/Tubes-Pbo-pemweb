<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class AkademikTest extends TestCase
{
    use RefreshDatabase;

    public function test_kuis_memakai_waktu_server_dan_menyaring_nilai_dan_kunci(): void
    {
        $this->siapkan();
        $waktu = Carbon::parse('2026-12-07 09:00:00', 'Asia/Jakarta');
        $this->travelTo($waktu);
        $this->masuk('gurusari');
        $payload = [
            'k' => 'k1', 'judul' => 'Kuis rasio', 'buka' => '2026-12-07T08:50:00+07:00', 'tutup' => '2026-12-07T10:00:00+07:00',
            'durasi' => 5, 'tampilkanNilai' => false, 'izinkanTinjauan' => false,
            'soal' => [['q' => '1 + 1?', 'o' => ['1', '2', '3', '4'], 'a' => 1], ['q' => '2 + 2?', 'o' => ['2', '3', '4', '5'], 'a' => 2]],
        ];
        $this->postJson('/api/kuis', array_replace($payload, ['k' => 'k2']))->assertForbidden();
        $q = '/api/kuis/'.$this->postJson('/api/kuis', $payload)->assertCreated()->json('kuis.id');
        $this->masuk('raka');
        $this->postJson($q.'/mulai')->assertForbidden();
        $this->masuk('dina');
        $coba = $this->postJson($q.'/mulai')->assertCreated()->assertJsonMissingPath('soal.0.a')->json();
        $this->postJson($q.'/mulai')->assertOk()->assertJsonPath('versi', 0);
        $this->putJson($q.'/jawaban', ['versi' => 0, 'jawaban' => [1, 1]])->assertOk()->assertJsonPath('versi', 1);
        $this->putJson($q.'/jawaban', ['versi' => 0, 'soal' => 1, 'pilihan' => 2])->assertConflict();
        $this->getJson($q.'/rekap')->assertForbidden();
        $this->assertSame('2026-12-07T02:05:00+00:00', $coba['batas']);
        $this->travelTo($waktu->copy()->addMinutes(6));
        $this->putJson($q.'/jawaban', ['versi' => 1, 'soal' => 1, 'pilihan' => 2])
            ->assertConflict()->assertJsonPath('status', 'selesai')->assertJsonMissingPath('skor')->assertJsonMissingPath('soal');
        $this->assertDatabaseHas('kuis_percobaan', ['siswa_id' => 's1', 'skor' => 50, 'selesai_at' => '2026-12-07 02:05:00']);
        $this->getJson('/api/kuis')->assertOk()->assertJsonMissingPath('kuis.0.skor');
        $this->getJson('/api/rapor?siswa=s1')->assertOk()->assertJsonPath('mapel.0.akhir', null)->assertJsonPath('mapel.0.predikat', null);
        $this->travelTo($waktu->copy()->addHours(2));
        $this->getJson($q.'/hasil')->assertOk()->assertJsonMissingPath('soal');
        $this->masuk('ortudina');
        $this->getJson('/api/rapor?siswa=s2')->assertForbidden();
        $this->getJson('/api/rapor?siswa=s1')->assertOk()->assertJsonPath('mapel.0.ditahan', true)->assertJsonPath('mapel.0.kuis', null)
            ->assertJsonPath('mapel.0.guru', 'Bu Sari')->assertJsonPath('mapel.0.nilaiTersembunyi', true)->assertJsonPath('ortu', []);
        $this->getJson('/api/rapor/pilihan')->assertOk()->assertJsonPath('rombel', [])->assertJsonPath('siswa.0.id', 's1');
        $this->masuk('gurusari');
        $this->getJson($q.'/rekap')->assertOk()->assertJsonPath('percobaan.0.skor', 50);
        $this->putJson($q, ['versi' => 0, 'izinkanTinjauan' => true])->assertOk();
        $this->putJson($q, ['versi' => 0, 'tampilkanNilai' => true])->assertConflict();
        $this->masuk('dina');
        $this->getJson($q.'/hasil')->assertOk()->assertJsonPath('soal.0.a', 1)->assertJsonMissingPath('skor');
        $this->masuk('adminuji');
        $this->getJson('/api/rapor?siswa=s1')->assertOk()->assertJsonPath('mapel.0.akhir', 72);
    }

    public function test_presensi_mempertahankan_roster_dan_identitas_setelah_jadwal_dibuat_ulang(): void
    {
        $this->siapkan();
        $this->travelTo(Carbon::parse('2026-12-07 09:00:00', 'Asia/Jakarta'));
        $this->masuk('gurubudi');
        $this->getJson('/api/mapel/k1/presensi')->assertForbidden();
        $this->masuk('gurusari');
        $data = ['k' => 'k1', 'tgl' => '2026-12-07', 'jadwal' => 'slot0', 'data' => ['s1' => 'A'], 'ket' => ['s1' => 'Belum ada kabar']];
        $this->putJson('/api/presensi', array_replace($data, ['tgl' => '2026-12-06']))->assertUnprocessable()->assertJsonPath('kolom', 'tgl');
        $sesi = $this->putJson('/api/presensi', $data)->assertCreated()->json('id');
        $this->putJson('/api/presensi', $data)->assertConflict();
        DB::table('jadwal')->where('id', 'slot0')->delete();
        DB::table('mapel_anggota')->where(['mapel_id' => 'k1', 'siswa_id' => 's1'])->delete();
        DB::table('mapel_anggota')->insert(['mapel_id' => 'k1', 'siswa_id' => 's2']);
        $data['jadwal'] = 'slot-baru';
        $this->putJson('/api/presensi', $data)->assertNotFound();
        DB::table('jadwal')->insert(['id' => 'slot-baru', 'mapel_id' => 'k1', 'rombel_id' => 'r1', 'hari' => 1, 'mulai' => '07:00:00', 'selesai' => '08:00:00']);
        $this->putJson('/api/presensi', $data)->assertConflict()->assertJsonPath('pertemuan.id', $sesi);
        $this->putJson('/api/presensi', $data + ['versi' => 0, 'topik' => 'Koreksi topik'])
            ->assertOk()->assertJsonPath('id', $sesi)->assertJsonPath('versi', 1);
        $this->assertDatabaseCount('presensi_pertemuan', 1);
        $this->assertDatabaseCount('presensi_siswa', 1);
        $this->assertDatabaseHas('presensi_pertemuan', ['id' => $sesi, 'slot_asal' => 'slot0', 'jadwal_id' => 'slot-baru', 'jam_mulai' => '07:00:00']);
        $this->assertDatabaseHas('notifikasi', ['anak_id' => 's1', 'penerima_id' => 'o1', 'pertemuan_id' => $sesi]);
        $this->assertSame(1, DB::table('notifikasi')->where('pertemuan_id', $sesi)->count());
        DB::table('jadwal')->where('id', 'slot-baru')->update(['mulai' => '10:00', 'selesai' => '11:00']);
        $edit = ['k' => 'k1', 'tgl' => '2026-12-07', 'pertemuan' => $sesi, 'versi' => 1, 'data' => [], 'topik' => 'Topik arsip'];
        $this->putJson('/api/presensi', array_replace($edit, ['data' => ['s2' => 'H']]))->assertUnprocessable();
        $this->putJson('/api/presensi', $edit)->assertOk();
        $this->masuk('ortudina');
        $this->getJson('/api/presensi/siswa/s2')->assertForbidden();
        $this->getJson('/api/presensi/siswa/s1')->assertOk()->assertJsonPath('rekap.alpa', 1)
            ->assertJsonPath('pertemuan.0.topik', 'Topik arsip')->assertJsonPath('pertemuan.0.jam_mulai', '07:00:00')
            ->assertJsonPath('pertemuan.0.keterangan', 'Belum ada kabar');
    }

    public function test_rapor_arsip_memakai_wali_periode_asal_dan_menyimpan_catatan_setelah_konflik(): void
    {
        $this->siapkan();
        $this->masuk('gurubudi');
        $this->getJson('/api/rapor?siswa=s1')->assertForbidden();
        $this->masuk('gurusari');
        $this->getJson('/api/rapor/pilihan')->assertOk()->assertJsonPath('siswa.0.id', 's1');
        $data = ['siswa' => 's1', 'tahun' => '2026/2027', 'semester' => 'Ganjil'];
        $this->putJson('/api/rapor/catatan', $data + ['isi' => 'Catatan awal'])->assertOk()->assertJsonPath('catatan.versi', 0);
        $this->putJson('/api/rapor/catatan', $data + ['isi' => 'Catatan terbaru', 'versi' => 0])->assertOk();
        $this->putJson('/api/rapor/catatan', $data + ['isi' => 'Draf lama', 'versi' => 0])->assertConflict();
        DB::table('rombel_wali_semester')->insert(['rombel_id' => 'r1', 'semester' => 'Ganjil', 'wali_id' => 'g1', 'nama_wali' => 'Bu Sari']);
        DB::table('rombel')->where('id', 'r1')->update(['wali_id' => 'g2']);
        DB::table('pengaturan')->where('id', 1)->update(['semester' => 'Genap']);
        DB::table('mapel_anggota')->where(['mapel_id' => 'k1', 'siswa_id' => 's1'])->delete();
        $q = '/api/rapor?'.http_build_query($data);
        $this->getJson($q)->assertOk()->assertJsonPath('mapel.0.akhir', 87)->assertJsonPath('catatan.isi', 'Catatan terbaru');
        $this->masuk('gurubudi');
        $this->getJson($q)->assertForbidden();
        $this->masuk('ortudina');
        $this->getJson($q)->assertOk()->assertJsonPath('catatan.isi', 'Catatan terbaru');
        $this->putJson('/api/rapor/catatan', $data + ['isi' => 'Ganti', 'versi' => 1])->assertForbidden();
        $this->assertDatabaseCount('catatan_wali', 1);
    }

    private function siapkan(): void
    {
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
        DB::table('rombel')->insert(['id' => 'r1', 'nama' => 'XI A', 'tingkat' => 'XI', 'tahun_ajaran' => '2026/2027', 'wali_id' => 'g1']);
        DB::table('rombel_anggota')->insert(['rombel_id' => 'r1', 'siswa_id' => 's1', 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil']);
        DB::table('mapel')->where('id', 'k1')->update(['rombel_id' => 'r1']);
        DB::table('jadwal')->insert(['id' => 'slot0', 'mapel_id' => 'k1', 'rombel_id' => 'r1', 'hari' => 1, 'mulai' => '07:00:00', 'selesai' => '08:00:00']);
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Uji-2026'])->assertOk();
    }
}
