<?php

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\Guru;
use App\Models\OrangTua;
use App\Models\Pengguna;
use App\Models\Siswa;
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
        /** @var array<string, array{Pengguna, list<string>, list<string>}> $kasus  pengguna, siswa dipantau, mapel terlihat */
        $kasus = [
            'admin' => [new Admin('a1'), [], ['k1', 'k2']],
            'guru' => [new Guru('g1'), [], ['k1']],
            'siswa' => [new Siswa('s2'), ['s2'], ['k2']],
            'ortu' => [new OrangTua('o1'), ['s1'], ['k1']],
        ];
        foreach ($kasus as $peran => [$pengguna, $siswa, $mapel]) {
            $this->assertSame($siswa, $pengguna->siswaDipantau(), $peran);
            $this->assertSame($mapel, $pengguna->batasiMapel(DB::table('mapel'))->orderBy('mapel.id')->pluck('mapel.id')->all(), $peran);
        }

        $this->assertTrue((new OrangTua('o1'))->bolehLihatHasil('s1'));
        $this->assertFalse((new OrangTua('o1'))->bolehLihatHasil('s2'));
        $this->assertFalse((new Guru('g1'))->bolehLihatHasil('s1'));
        $this->assertFalse((new Admin('a1'))->bolehLihatHasil('s1'));
    }
}
