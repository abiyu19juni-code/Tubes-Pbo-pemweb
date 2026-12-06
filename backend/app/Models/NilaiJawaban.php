<?php

namespace App\Models;

use DomainException;

final class NilaiJawaban
{
    private int $nilai;

    public function __construct(int $nilai, int $maksimal)
    {
        $this->beriNilai($nilai, $maksimal);
    }

    public function beriNilai(int $nilai, int $maksimal): void
    {
        if ($nilai < 0 || $nilai > $maksimal) {
            throw new DomainException("Beri nilai antara 0 dan {$maksimal}.");
        }

        $this->nilai = $nilai;
    }

    public function angka(): int
    {
        return $this->nilai;
    }
}
