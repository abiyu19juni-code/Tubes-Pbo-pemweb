<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class PenyimpananLampiranLokal implements PenyimpananLampiran
{
    public function simpan(UploadedFile $berkas): string
    {
        $path = $berkas->store('elma-lampiran', 'local');

        if ($path === false) {
            throw new RuntimeException('Lampiran gagal disimpan.');
        }

        return $path;
    }

    public function hapus(string $path): void
    {
        try {
            Storage::disk('local')->delete($path);
        } catch (\Throwable $exception) {
            report($exception);
        }
    }

    public function jalurLokal(string $path): ?string
    {
        $disk = Storage::disk('local');

        return $disk->exists($path) ? $disk->path($path) : null;
    }

    public function simpanIsi(string $isi): string
    {
        $path = 'elma-lampiran/'.bin2hex(random_bytes(20));
        if (! Storage::disk('local')->put($path, $isi)) {
            throw new RuntimeException('Berkas cadangan gagal disimpan.');
        }

        return $path;
    }

    public function unduh(string $path, string $nama): StreamedResponse
    {
        $disk = Storage::disk('local');
        abort_unless($disk->exists($path), 404, 'Lampiran tidak tersedia.');

        return $disk->download($path, $nama, ['X-Content-Type-Options' => 'nosniff']);
    }
}
