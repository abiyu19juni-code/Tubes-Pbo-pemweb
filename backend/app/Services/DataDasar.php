<?php

namespace App\Services;

use App\Models\Akun;
use Illuminate\Support\Facades\DB;

/**
 * Data dasar sekolah (akun, rombel, mapel) dalam bentuk koleksi frontend `users`, `rombel`, dan `classes`
 * (docs/api-endpoint.md, bagian Bentuk data JSON). Hanya membaca; perubahan lewat KelolaPengguna dan seterusnya.
 */
final class DataDasar
{
    /**
     * @return array{tahun: string, sem: string}|null
     */
    public function semesterAktif(): ?array
    {
        $set = DB::table('pengaturan')->where('id', 1)->first();

        return $set ? ['tahun' => $set->tahun_ajaran, 'sem' => $set->semester] : null;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function pengguna(): array
    {
        $anak = DB::table('orang_tua_anak')->orderBy('siswa_id')->get()->groupBy('ortu_id');

        return DB::table('pengguna')->orderBy('nama')->orderBy('id')->get()
            ->map(fn (object $baris): array => Akun::bentuk($baris, $anak->get($baris->id)?->pluck('siswa_id')->all() ?? []))
            ->all();
    }

    /**
     * Anggota per semester (rombel_anggota) dan wali tiap semester. `members` = anggota semester aktif untuk rombel
     * tahun ajaran aktif, atau anggota semester terakhir yang tercatat untuk rombel tahun lalu.
     *
     * @return list<array<string, mixed>>
     */
    public function rombel(): array
    {
        $set = $this->semesterAktif() ?? ['tahun' => '', 'sem' => ''];
        $anggota = DB::table('rombel_anggota')->orderBy('siswa_id')->get()->groupBy('rombel_id');
        $wali = DB::table('rombel_wali_semester')->get()->groupBy('rombel_id');

        return DB::table('rombel')->orderBy('tahun_ajaran')->orderBy('nama')->get()
            ->map(function (object $r) use ($set, $anggota, $wali): array {
                $perSemester = [];
                foreach ($anggota->get($r->id, collect()) as $baris) {
                    $perSemester[$baris->semester][] = $baris->siswa_id;
                }
                $members = $r->tahun_ajaran === $set['tahun']
                    ? $perSemester[$set['sem']] ?? []
                    : $perSemester['Genap'] ?? $perSemester['Ganjil'] ?? [];
                $waliSemester = [];
                foreach ($wali->get($r->id, collect()) as $baris) {
                    $waliSemester[$baris->semester] = $baris->wali_id ? ['id' => $baris->wali_id, 'nama' => $baris->nama_wali] : null;
                }

                return [
                    'id' => $r->id,
                    'nama' => $r->nama,
                    'tingkat' => $r->tingkat,
                    'tahun' => $r->tahun_ajaran,
                    'wali' => $r->wali_id ?? '',
                    'members' => $members,
                    'anggotaSemester' => (object) $perSemester,
                    'waliSemester' => (object) $waliSemester,
                    'versi' => (int) $r->versi,
                ];
            })->all();
    }

    /**
     * @param  list<string>|null  $id  batasi ke mapel ini; null = semua periode
     * @return list<array<string, mixed>>
     */
    public function mapel(?array $id = null): array
    {
        $query = DB::table('mapel')->orderBy('tahun_ajaran')->orderBy('semester')->orderBy('nama_kelas')->orderBy('mapel');
        if ($id !== null) {
            $query->whereIn('id', $id);
        }
        $daftar = $query->get();
        $anggota = DB::table('mapel_anggota')->whereIn('mapel_id', $daftar->pluck('id'))->orderBy('siswa_id')->get()->groupBy('mapel_id');

        return $daftar->map(fn (object $k): array => [
            'id' => $k->id,
            'nama' => $k->nama_kelas,
            'mapel' => $k->mapel,
            'guru' => $k->guru_id,
            'rombel' => $k->rombel_id ?? '',
            'tahun' => $k->tahun_ajaran,
            'sem' => $k->semester,
            'kkm' => (int) $k->kkm,
            'members' => $anggota->get($k->id)?->pluck('siswa_id')->all() ?? [],
            'versi' => (int) $k->versi,
        ])->all();
    }
}
