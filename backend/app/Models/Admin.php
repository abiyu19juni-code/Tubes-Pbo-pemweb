<?php

namespace App\Models;

final class Admin extends Pengguna
{
    public function bolehLihatAkun(): bool
    {
        return true;
    }

    public function bolehLihatHasil(string $siswaId, array $anak): bool
    {
        return false;
    }
}
