<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Symfony\Component\HttpFoundation\StreamedResponse;

interface PenyimpananLampiran
{
    public function simpan(UploadedFile $berkas): string;

    public function simpanIsi(string $isi): string;

    public function hapus(string $path): void;

    public function unduh(string $path, string $nama): StreamedResponse;
}
