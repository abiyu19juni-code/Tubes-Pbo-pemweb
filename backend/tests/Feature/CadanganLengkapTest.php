<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\PendingCommand;
use Tests\TestCase;

final class CadanganLengkapTest extends TestCase
{
    use RefreshDatabase;

    public function test_paket_memulihkan_relasi_dan_isi_berkas(): void
    {
        Storage::fake('local');
        $paket = $this->paket();
        $this->jalan($paket)->assertSuccessful();

        $this->assertDatabaseHas('rombel_anggota', ['siswa_id' => 's1', 'semester' => 'Ganjil', 'rombel_id' => 'r1']);
        $this->assertDatabaseHas('rombel_wali_semester', ['rombel_id' => 'r1', 'semester' => 'Genap', 'nama_wali' => 'Bu Sari']);
        $this->assertDatabaseHas('presensi_pertemuan', ['id' => 'p1', 'jadwal_id' => 'slot1', 'slot_asal' => 'slot1']);
        $this->assertDatabaseHas('presensi_siswa', ['pertemuan_id' => 'p1', 'status' => 'A', 'siswa_id' => 's1']);
        $this->assertDatabaseHas('kuis_percobaan', ['id' => 'try1', 'skor' => 100, 'siswa_id' => 's1']);
        $this->assertDatabaseHas('kuis_jawaban', ['percobaan_id' => 'try1', 'pilihan' => 1]);
        $this->assertDatabaseHas('catatan_wali', ['siswa_id' => 's1', 'isi' => 'Terus berlatih.']);
        $this->assertDatabaseHas('catatan_wali', ['siswa_id' => 's1', 'semester' => 'Genap', 'isi' => '']);
        $this->assertDatabaseHas('komentar_jawaban', ['jawaban_id' => 'j-dina', 'penulis_id' => 'g1']);
        $this->assertDatabaseHas('forum_balasan', ['post_id' => 'forum1', 'penulis_id' => 's1']);
        $this->assertDatabaseHas('pengumuman_sekolah', ['id' => 'umum1']);
        $this->assertDatabaseHas('notifikasi', ['id' => 'n1', 'anak_id' => 's1', 'pertemuan_id' => 'p1']);
        $this->assertDatabaseHas('notifikasi', ['id' => 'n2', 'kunci_pengingat' => 'tg:t-lama:s1']);
        $this->assertDatabaseHas('materi_progres', ['materi_id' => 'm1', 'siswa_id' => 's1']);
        foreach ([
            ['pengguna', 's1', 'foto_path', 0], ['materi', 'm1', 'berkas_path', 1],
            ['tugas', 't-lama', 'lampiran_path', 2], ['jawaban', 'j-dina', 'berkas_path', 3],
        ] as [$tabel, $id, $kolom, $urutan]) {
            $path = DB::table($tabel)->where('id', $id)->value($kolom);
            $this->assertSame(base64_decode($paket['berkas'][$urutan]['isi']), Storage::disk('local')->get($path));
        }
        $this->jalan($paket)->assertFailed();
        $this->assertCount(4, Storage::disk('local')->allFiles());
    }

    public function test_paket_yang_gagal_membatalkan_baris_dan_berkas(): void
    {
        Storage::fake('local');
        $paket = $this->paket();
        $paket['data']['kuisJ'][0]['skor'] = 50;
        $this->jalan($paket)->assertFailed();
        $this->assertDatabaseCount('pengguna', 0);
        $this->assertDatabaseCount('materi', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_paket_menolak_lampiran_dengan_isi_yang_salah(): void
    {
        Storage::fake('local');
        $paket = $this->paket();
        $paket['berkas'][1]['isi'] = base64_encode('Ini teks biasa.');
        $this->jalan($paket)->assertFailed();
        $this->assertDatabaseCount('pengguna', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    private function jalan(array $paket): PendingCommand
    {
        $path = tempnam(sys_get_temp_dir(), 'cadangan-elma-');
        file_put_contents($path, json_encode($paket, JSON_THROW_ON_ERROR));
        $this->beforeApplicationDestroyed(static fn () => unlink($path));

        return $this->artisan('elma:impor-cadangan', ['path' => $path]);
    }

    private function paket(): array
    {
        $data = json_decode(file_get_contents(base_path('tests/Fixtures/cadangan-lama-tugas.json')), true, flags: JSON_THROW_ON_ERROR);
        $data['classes'][0]['rombel'] = 'r1';
        $data['tugas'][0]['fileId'] = 'soal-stabil';
        $data['kumpul'][0]['file'] = 'jawaban.pdf';
        $pesan = ['dari' => 'g1', 'isi' => 'Bagus.', 't' => '2026-11-20T14:00'];
        $data['kumpul'][0]['kom'] = [$pesan];
        $data['rombel'] = [[
            'id' => 'r1', 'nama' => 'XI A', 'tingkat' => 'XI', 'tahun' => '2026/2027', 'wali' => 'g1', 'members' => ['s1'],
            'anggotaSemester' => ['Genap' => ['s1']], 'waliSemester' => ['Genap' => ['id' => 'g1', 'nama' => 'Bu Sari']],
        ]];
        $data['jadwal'] = [['id' => 'slot1', 'r' => 'r1', 'k' => 'k1', 'hari' => 1, 'mulai' => '07:00', 'selesai' => '08:00']];
        $data['presensi'] = [['id' => 'p1', 'k' => 'k1', 'tgl' => '2026-11-16', 'data' => ['s1' => 'A']]];
        $data['materi'] = [['id' => 'm1', 'k' => 'k1', 'judul' => 'Modul', 'jenis' => 'berkas', 'src' => 'modul.pdf', 'done' => ['s1']]];
        $data['kuis'] = [[
            'id' => 'q1', 'k' => 'k1', 'judul' => 'Kuis versi lama', 'buka' => '2026-11-20T08:00', 'tutup' => '2026-11-20T18:00',
            'durasi' => 30, 'soal' => [['q' => '2 + 2?', 'o' => ['3', '4', '5', '6'], 'a' => 1]],
        ]];
        $data['kuisJ'] = [[
            'id' => 'try1', 'q' => 'q1', 's' => 's1', 'mulai' => '2026-11-20T10:00',
            'selesai' => '2026-11-20T10:15', 'jawab' => [1], 'urut' => [0], 'skor' => 100,
        ]];
        $data['forum'] = [$pesan + [
            'id' => 'forum1', 'k' => 'k1', 'judul' => 'Diskusi',
            'balas' => [array_replace($pesan, ['dari' => 's1'])],
        ]];
        $data['pengumuman'] = [$pesan + ['id' => 'umum1', 'judul' => 'Pengumuman', 'untuk' => 'semua']];
        $data['notif'] = [
            [
                'id' => 'n1', 'to' => 'o1', 'pesan' => 'Dina alpa.', 'ke' => 'presensi', 'k' => 'k1', 'anak' => 's1',
                'pertemuan' => 'p1', 't' => '2026-11-16T08:05',
            ],
            [
                'id' => 'n2', 'to' => 's1', 'pesan' => 'Tenggat tugas besok.', 'ke' => 'tugas', 'k' => 'k1',
                'key' => 'tg:t-lama:s1', 't' => '2026-11-19T08:05',
            ],
        ];
        $data['catatan'] = [
            ['s' => 's1', 'tahun' => '2026/2027', 'sem' => 'Ganjil', 'isi' => 'Terus berlatih.', 'oleh' => 'g1'],
            ['s' => 's1', 'tahun' => '2026/2027', 'sem' => 'Genap', 'isi' => '', 'oleh' => 'g1'],
        ];
        $pdf = base64_encode("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
        $foto = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/ZvwAAAAASUVORK5CYII=';

        return ['format' => 'elma-cadangan', 'versi' => 1, 'data' => $data, 'berkas' => [
            ['id' => 'av:s1', 'isi' => $foto, 'mime' => 'image/png'],
            ['id' => 'm1', 'isi' => $pdf, 'mime' => 'application/pdf'],
            ['id' => 'soal-stabil', 'isi' => $pdf, 'mime' => 'application/pdf'],
            ['id' => 'j-dina', 'isi' => $pdf, 'mime' => 'application/pdf'],
        ]];
    }
}
