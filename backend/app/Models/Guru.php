<?php

namespace App\Models;

final class Guru extends Pengguna
{
    public function bolehKelolaTugas(string $guruId): bool
    {
        return $this->id === $guruId;
    }

    public function bolehLihatHasil(string $siswaId, array $anak): bool
    {
        return false;
    }
}
