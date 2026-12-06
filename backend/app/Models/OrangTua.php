<?php

namespace App\Models;

final class OrangTua extends Pengguna
{
    public function bolehLihatHasil(string $siswaId, array $anak): bool
    {
        return in_array($siswaId, $anak, true);
    }
}
