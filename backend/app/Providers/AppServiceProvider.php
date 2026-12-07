<?php

namespace App\Providers;

use App\Services\PenyimpananLampiran;
use App\Services\PenyimpananLampiranLokal;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(PenyimpananLampiran::class, PenyimpananLampiranLokal::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Batas per username dan IP: throttle tanpa nama berbagi satu penghitung per IP untuk semua rute, sehingga
        // satu sekolah di balik satu IP saling memblokir dan login ikut menghabiskan jatah lupa password.
        $kunci = function (string $jenis, Request $request): string {
            $username = $request->input('username');
            $nama = is_string($username) ? mb_strtolower($username) : '';

            return $jenis.'|'.$nama.'|'.$request->ip();
        };
        // batas kedua per IP saja menahan percobaan satu password ke banyak username (password spraying)
        RateLimiter::for('masuk', fn (Request $request) => [
            Limit::perMinute(10)->by($kunci('masuk', $request)),
            Limit::perMinute(30)->by('masuk-ip|'.$request->ip()),
        ]);
        RateLimiter::for('lupa-password', fn (Request $request) => [
            Limit::perMinute(5)->by($kunci('lupa', $request)),
            Limit::perMinute(30)->by('lupa-ip|'.$request->ip()),
        ]);
        RateLimiter::for('ganti-password', fn (Request $request) => Limit::perMinute(10)->by('sandi|'.$request->user('elma')?->getAuthIdentifier()));
    }
}
