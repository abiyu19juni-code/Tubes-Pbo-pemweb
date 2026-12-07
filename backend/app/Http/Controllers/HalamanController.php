<?php

namespace App\Http\Controllers;

use Illuminate\Http\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * Menyajikan halaman HTML dan aset frontend ELMA dari folder utama repo, sehingga halaman dan API berada di origin
 * yang sama (cookie sesi dan token CSRF). Penanda elma-api membuat frontend memakai server, bukan localStorage.
 */
final class HalamanController extends Controller
{
    /** @var array<string, string> */
    private const JENIS = [
        'css' => 'text/css; charset=utf-8',
        'js' => 'text/javascript; charset=utf-8',
        'json' => 'application/json',
        'svg' => 'image/svg+xml',
        'png' => 'image/png',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'webp' => 'image/webp',
        'ico' => 'image/x-icon',
        'woff2' => 'font/woff2',
    ];

    public function halaman(string $nama = 'index'): Response
    {
        $path = base_path('../'.$nama.'.html');
        abort_unless(preg_match('/^[a-z]+$/', $nama) === 1 && is_file($path), 404);
        $html = preg_replace('/<head>/', "<head>\n    <meta name=\"elma-api\" content=\"1\">", (string) file_get_contents($path), 1);

        // CSP di <meta> tidak bisa memuat frame-ancestors, jadi larangan iframe (clickjacking) dikirim lewat header
        return response((string) $html)
            ->header('Content-Type', 'text/html; charset=utf-8')
            ->header('Cache-Control', 'no-store')
            ->header('X-Frame-Options', 'DENY')
            ->header('Content-Security-Policy', "frame-ancestors 'none'");
    }

    public function aset(string $path): BinaryFileResponse
    {
        $akar = (string) realpath(base_path('../assets'));
        $berkas = realpath($akar.DIRECTORY_SEPARATOR.$path);
        $jenis = self::JENIS[strtolower(pathinfo((string) $berkas, PATHINFO_EXTENSION))] ?? null;
        abort_unless($akar !== '' && $berkas !== false && $jenis !== null && is_file($berkas)
            && str_starts_with($berkas, $akar.DIRECTORY_SEPARATOR), 404);

        return response()->file($berkas, ['Content-Type' => $jenis, 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'no-cache']);
    }
}
