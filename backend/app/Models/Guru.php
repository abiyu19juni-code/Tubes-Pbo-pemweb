<?php

namespace App\Models;

use Illuminate\Database\Query\Builder;

final class Guru extends Pengguna
{
    public function siswaDipantau(): array
    {
        return [];
    }

    public function bolehKelolaTugas(string $guruId): bool
    {
        return $this->id === $guruId;
    }

    public function siswaLaporan(): ?array
    {
        return null;
    }

    public function batasiMapel(Builder $mapel): Builder
    {
        return $mapel->where('mapel.guru_id', $this->id);
    }
}
