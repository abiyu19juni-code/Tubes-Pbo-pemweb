<?php

namespace App\Models;

use Illuminate\Database\Query\Builder;

final class Admin extends Pengguna
{
    public function siswaDipantau(): array
    {
        return [];
    }

    public function bolehLihatAkun(): bool
    {
        return true;
    }

    public function siswaLaporan(): ?array
    {
        return null;
    }

    public function batasiMapel(Builder $mapel): Builder
    {
        return $mapel;
    }
}
