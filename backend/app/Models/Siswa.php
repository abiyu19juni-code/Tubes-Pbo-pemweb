<?php

namespace App\Models;

final class Siswa extends Pengguna
{
    public function bolehKumpul(bool $anggota): bool
    {
        return $anggota;
    }

    public function bolehLihatHasil(string $siswaId, array $anak): bool
    {
        return $this->id === $siswaId;
    }
}
