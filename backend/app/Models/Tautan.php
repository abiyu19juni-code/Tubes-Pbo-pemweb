<?php

namespace App\Models;

use DomainException;

/**
 * Tautan materi atau jawaban [M1] [T5]: alamat tanpa skema dilengkapi https://, selain http(s) ditolak.
 */
final class Tautan
{
    private string $alamat;

    public function __construct(string $alamat)
    {
        $alamat = trim($alamat);
        if (! preg_match('/^[a-z][a-z\d+.-]*:/i', $alamat)) {
            $alamat = 'https://'.$alamat;
        }
        if (! preg_match('/^https?:\/\//i', $alamat) || mb_strlen($alamat) > 500 || filter_var($alamat, FILTER_VALIDATE_URL) === false) {
            throw new DomainException('Masukkan tautan yang diawali http:// atau https://.');
        }

        $this->alamat = $alamat;
    }

    public function alamat(): string
    {
        return $this->alamat;
    }
}
