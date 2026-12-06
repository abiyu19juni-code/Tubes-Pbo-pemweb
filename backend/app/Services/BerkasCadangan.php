<?php

namespace App\Services;

use Illuminate\Validation\ValidationException;
use Symfony\Component\Mime\MimeTypes;

final class BerkasCadangan
{
    private const EKSTENSI = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png'];

    public static function referensi(array $data): array
    {
        $referensi = [];
        foreach ($data['users'] as $akun) {
            $referensi['av:'.$akun['id']] = null;
        }
        foreach (['materi', 'tugas', 'kumpul'] as $bagian) {
            foreach ($data[$bagian] ?? [] as $baris) {
                $nama = $bagian === 'materi' ? (($baris['jenis'] ?? null) === 'berkas' ? $baris['src'] : null) : ($baris['file'] ?? null);
                if ($nama === null || $nama === '') {
                    continue;
                }
                $id = self::kunci($baris);
                if (array_key_exists($id, $referensi)) {
                    self::tolak('Beberapa entri memakai kunci berkas yang sama.');
                }
                $referensi[$id] = $nama;
            }
        }

        return $referensi;
    }

    public static function kunci(array $baris): string
    {
        return ($baris['fileId'] ?? '') ?: $baris['id'];
    }

    public static function baca(array $entri, ?string $nama): string
    {
        $maks = ($nama === null ? 2 : 10) * 1024 * 1024;
        $base64 = $entri['isi'] ?? null;
        if (! is_string($base64) || strlen($base64) > (int) ceil($maks / 3) * 4) {
            self::tolak('Isi atau ukuran berkas cadangan tidak valid.');
        }
        $isi = base64_decode($base64, true);
        if ($isi === false || $isi === '' || strlen($isi) > $maks) {
            self::tolak('Isi atau ukuran berkas cadangan tidak valid.');
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($isi);
        if ($nama === null) {
            $gambar = @getimagesizefromstring($isi);
            if (! $gambar || ! in_array($gambar['mime'], ['image/jpeg', 'image/png', 'image/webp'], true)) {
                self::tolak('Foto profil dalam cadangan harus berupa JPEG, PNG, atau WebP.');
            }
        } else {
            $ext = strtolower(pathinfo($nama, PATHINFO_EXTENSION));
            if (! in_array($ext, self::EKSTENSI, true)
                || ! is_string($mime)
                || ! in_array($ext, MimeTypes::getDefault()->getExtensions($mime), true)) {
                self::tolak('Isi lampiran dalam cadangan tidak sesuai dengan jenis berkasnya.');
            }
        }

        return $isi;
    }

    private static function tolak(string $pesan): never
    {
        throw ValidationException::withMessages(['berkas' => $pesan]);
    }
}
