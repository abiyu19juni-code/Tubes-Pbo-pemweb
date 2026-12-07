<?php

namespace App\Models;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Perilaku yang berbeda per peran. Controller cukup memanggil Pengguna::dari($akun) tanpa memeriksa peran sendiri.
 */
abstract class Pengguna
{
    final public function __construct(protected readonly string $id) {}

    public static function dari(Akun $akun): self
    {
        return match ($akun->peran) {
            'admin' => new Admin($akun->id),
            'guru' => new Guru($akun->id),
            'siswa' => new Siswa($akun->id),
            'ortu' => new OrangTua($akun->id),
        };
    }

    /**
     * Siswa yang tugas, nilai, presensi, dan rapornya boleh dilihat pengguna ini sebagai "hasil miliknya".
     *
     * @return list<string>
     */
    abstract public function siswaDipantau(): array;

    public function bolehLihatAkun(): bool
    {
        return false;
    }

    public function bolehKelolaTugas(string $guruId): bool
    {
        return false;
    }

    public function bolehKumpul(bool $anggota): bool
    {
        return false;
    }

    final public function bolehLihatHasil(string $siswaId): bool
    {
        return in_array($siswaId, $this->siswaDipantau(), true);
    }

    /** Batasi query tabel `mapel` ke mapel yang terlihat oleh pengguna ini: bawaannya mapel yang diikuti siswa yang dipantau. */
    public function batasiMapel(Builder $mapel): Builder
    {
        return $mapel->whereIn('mapel.id', DB::table('mapel_anggota')->whereIn('siswa_id', $this->siswaDipantau())->select('mapel_id'));
    }
}
