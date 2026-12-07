<?php

namespace App\Models;

final class Siswa extends Pengguna
{
    public function siswaDipantau(): array
    {
        return [$this->id];
    }

    public function bolehKumpul(bool $anggota): bool
    {
        return $anggota;
    }
}
