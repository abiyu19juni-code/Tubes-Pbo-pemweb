<?php

namespace App\Http\Controllers;

use App\Models\Akun;
use App\Models\Sandi;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class SesiController extends Controller
{
    public function lihat(Request $request): JsonResponse
    {
        /** @var Akun|null $akun */
        $akun = $request->user('elma');
        $set = DB::table('pengaturan')->where('id', 1)->first();

        return response()->json([
            'pengguna' => $akun?->profil(),
            'set' => $set ? ['tahun' => $set->tahun_ajaran, 'sem' => $set->semester] : null,
            'csrf' => $request->session()->token(),
        ])->header('Cache-Control', 'no-store');
    }

    /**
     * [U8] Balasan selalu sama, baik username ada maupun tidak, agar daftar akun tidak bisa ditebak; admin tidak memakai jalur ini.
     */
    public function lupaPassword(Request $request): JsonResponse
    {
        $isian = $request->validate(
            ['username' => ['required', 'string', 'max:50']],
            ['username.required' => 'Isi username Anda dulu, lalu klik Lupa password.']
        );
        // versi tidak dinaikkan: siapa pun bisa memanggil rute ini, jadi jangan sampai membuat suntingan admin terus 409
        DB::table('pengguna')->where('username', $isian['username'])->where('peran', '<>', 'admin')
            ->update(['minta_reset_at' => now()->utc()->toDateTimeString()]);

        return response()->json(['pesan' => 'Permintaan reset password sudah dikirim ke admin sekolah.']);
    }

    public function masuk(Request $request): JsonResponse
    {
        $isian = $request->validate([
            'username' => ['required', 'string', 'max:50'],
            'password' => ['required', 'string', 'max:4096'],
            'ingat' => ['sometimes', 'boolean:strict'],
        ], ['ingat.boolean' => 'Pilihan tetap masuk harus dicentang atau dikosongkan.']);

        $guard = Auth::guard('elma');
        $ingat = $isian['ingat'] ?? false;
        if (! Sandi::formatValid($isian['password']) || ! $guard->attempt([
            'username' => $isian['username'],
            'password' => $isian['password'],
        ], $ingat)) {
            throw ValidationException::withMessages(['username' => 'Nama pengguna atau password keliru.']);
        }

        if (! $ingat && $request->cookies->has($guard->getRecallerName())) {
            Cookie::queue(Cookie::forget($guard->getRecallerName()));
        }

        $request->session()->regenerate();
        /** @var Akun $akun */
        $akun = $request->user('elma');
        $waktu = now()->utc()->toDateTimeString();
        DB::table('pengguna')->where('id', $akun->id)->whereNull('login_pertama')->update(['login_pertama' => $waktu]);
        DB::table('pengguna')->where('id', $akun->id)->increment('jumlah_login', 1, ['login_terakhir' => $waktu]);
        $akun->refresh(); // profil dalam respons memuat waktu dan jumlah login yang baru dicatat

        return $this->lihat($request);
    }

    public function keluar(Request $request): JsonResponse
    {
        Auth::guard('elma')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return $this->lihat($request);
    }
}
