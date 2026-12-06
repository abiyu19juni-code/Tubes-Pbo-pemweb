<?php

namespace App\Models;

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

    /** @param list<string> $anak */
    abstract public function bolehLihatHasil(string $siswaId, array $anak): bool;
}
