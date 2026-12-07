<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * Jejak audit: setiap permintaan API yang mengubah data dicatat ke storage/logs/aktivitas-*.log
 * (siapa, aksi, path, status, IP). Isi permintaan tidak dicatat agar password dan data pribadi tidak masuk log.
 */
final class CatatAktivitas
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->isMethodSafe()) {
            return $next($request);
        }

        $sebelum = $request->user('elma');
        $response = $next($request);
        // login: akun baru diketahui setelah permintaan; logout: akun hanya diketahui sebelumnya
        $akun = $sebelum ?? $request->user('elma');
        $username = $request->input('username');

        Log::channel('aktivitas')->info($request->method().' /'.$request->path(), [
            'akun' => $akun?->id,
            'peran' => $akun?->peran,
            'username' => ! $akun && is_string($username) ? mb_substr($username, 0, 64) : null,
            'status' => $response->getStatusCode(),
            'ip' => $request->ip(),
        ]);

        return $response;
    }
}
