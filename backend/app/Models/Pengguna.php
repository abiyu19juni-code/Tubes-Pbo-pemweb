<?php

namespace App\Models;

use Illuminate\Database\Query\Builder;

/**
 * Perilaku yang berbeda per peran. Controller cukup memanggil Pengguna::dari($akun) tanpa memeriksa peran sendiri.
 */
abstract class Pengguna
{
    public function __construct(protected readonly string $id) {}

    public static function dari(Akun $akun): self
    {
        return match ($akun->peran) {
            'admin' => new Admin($akun->id),
            'guru' => new Guru($akun->id),
            'siswa' => new Siswa($akun->id),
            'ortu' => new OrangTua($akun),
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

    /**
     * Siswa yang hasilnya boleh dimuat di laporan. Null berarti semua siswa pada lingkup mapel peran.
     *
     * @return list<string>|null
     */
    public function siswaLaporan(): ?array
    {
        return $this->siswaDipantau();
    }

    /** Batasi query tabel `mapel` ke mapel yang terlihat oleh pengguna ini: bawaannya mapel yang diikuti siswa yang dipantau. */
    public function batasiMapel(Builder $mapel): Builder
    {
        return $mapel->whereIn('mapel.id', $mapel->getConnection()->table('mapel_anggota')
            ->whereIn('siswa_id', $this->siswaDipantau())->select('mapel_id'));
    }
}
