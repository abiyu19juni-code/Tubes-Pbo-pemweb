<?php

namespace App\Models;

use Illuminate\Validation\ValidationException;

final class Sandi
{
    private const MAKS_BYTE = 72;

    public static function formatValid(string $nilai): bool
    {
        return strlen($nilai) <= self::MAKS_BYTE && ! str_contains($nilai, "\0");
    }

    public static function validasiBaru(string $nilai, string $kolom): void
    {
        if (mb_strlen($nilai) < 6) {
            throw ValidationException::withMessages([$kolom => 'Password harus memuat minimal 6 karakter.']);
        }
        if (! self::formatValid($nilai)) {
            throw ValidationException::withMessages([
                $kolom => strlen($nilai) > self::MAKS_BYTE
                    ? 'Password terlalu panjang. Gunakan maksimal 72 byte. Huruf atau simbol tertentu memakai lebih dari satu byte.'
                    : 'Password mengandung karakter yang tidak didukung.',
            ]);
        }
    }
}
