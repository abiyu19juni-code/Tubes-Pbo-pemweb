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

    public const MIN_KARAKTER = 8;

    /** $minimal lebih rendah hanya untuk password lama dari cadangan browser, yang dulu boleh 6 karakter. */
    public static function validasiBaru(string $nilai, string $kolom, int $minimal = self::MIN_KARAKTER): void
    {
        if (mb_strlen($nilai) < $minimal) {
            throw ValidationException::withMessages([$kolom => "Password harus memuat minimal {$minimal} karakter."]);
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
