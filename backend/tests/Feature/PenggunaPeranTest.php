<?php

namespace Tests\Feature;

use App\Models\Akun;
use App\Models\Pengguna;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Polimorfisme Pengguna: tiap peran menjawab sendiri siswa mana yang dipantau dan mapel mana yang terlihat. */
final class PenggunaPeranTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('elma:impor-cadangan', ['path' => base_path('tests/Fixtures/cadangan-lama-tugas.json')])->assertSuccessful();
    }

    public function test_tiap_peran_memantau_siswa_dan_mapel_sesuai_perannya(): void
    {
        $kasus = [
            'a1' => [[], ['k1', 'k2'], null],
            'g1' => [[], ['k1'], null],
            's2' => [['s2'], ['k2'], ['s2']],
            'o1' => [['s1'], ['k1'], ['s1']],
        ];
        foreach ($kasus as $id => [$siswa, $mapel, $siswaLaporan]) {
            $pengguna = Pengguna::dari(Akun::findOrFail($id));
            $this->assertSame($siswa, $pengguna->siswaDipantau(), $id);
            $this->assertSame($mapel, $pengguna->batasiMapel(DB::table('mapel'))->orderBy('mapel.id')->pluck('mapel.id')->all(), $id);
            $this->assertSame($siswaLaporan, $pengguna->siswaLaporan(), $id);
            $this->assertSame(in_array('s1', $siswa, true), $pengguna->bolehLihatHasil('s1'), $id);
            $this->assertSame(in_array('s2', $siswa, true), $pengguna->bolehLihatHasil('s2'), $id);
        }
    }
}
