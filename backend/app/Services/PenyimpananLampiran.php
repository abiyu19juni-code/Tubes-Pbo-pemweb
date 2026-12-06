<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\StreamedResponse;

interface PenyimpananLampiran
{
    public function simpan(UploadedFile $berkas): string;

    public function simpanIsi(string $isi): string;

    public function hapus(string $path): void;

    /** Lokasi berkas di disk server (untuk ZIP), atau null bila berkasnya sudah tidak ada. */
    public function jalurLokal(string $path): ?string;

    public function unduh(string $path, string $nama): StreamedResponse;
}
