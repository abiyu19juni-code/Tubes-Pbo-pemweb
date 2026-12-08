<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Symfony\Component\HttpFoundation\Response;

final class IngatSesi
{
    public function handle(Request $request, Closure $next): Response
    {
        $guard = Auth::guard('elma');
        $nama = $guard->getRecallerName();
        $cookie = $request->cookies->get($nama);
        $lama = $cookie !== null ? explode('|', $cookie, 4) : [];
        if ($cookie !== null) {
            $batas = $lama[3] ?? '';
            if (! ctype_digit($batas) || (int) $batas <= now()->getTimestamp()) {
                $request->cookies->remove($nama);
                Cookie::queue(Cookie::forget($nama));
                $lama = [];
            } elseif (($akun = $guard->user()) && $guard->viaRemember()) {
                $request->session()->put('password_hash_elma', $guard->hashPasswordForCookie($akun->getAuthPassword()));
            }
        }

        $respons = $next($request);
        $baru = Cookie::queued($nama);
        if ($baru === null && $lama && $respons->isSuccessful() && ($akun = $guard->user())) {
            $nilai = $akun->getAuthIdentifier().'|'.$akun->getRememberToken().'|'.$guard->hashPasswordForCookie($akun->getAuthPassword());
            if (hash_equals($nilai, implode('|', array_slice($lama, 0, 3)))) {
                $baru = Cookie::make($nama, $nilai, (int) config('auth.guards.elma.remember'));
            }
        }
        if ($baru?->getValue() !== null) {
            // Sertakan waktu kedaluwarsa di dalam cookie terenkripsi agar server juga dapat memeriksanya.
            Cookie::queue($baru->withValue($baru->getValue().'|'.$baru->getExpiresTime()));
        }

        return $respons;
    }
}
