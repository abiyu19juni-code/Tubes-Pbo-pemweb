<?php

namespace App\Http\Controllers;

use App\Models\Akun;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class SesiController extends Controller
{
    public function lihat(Request $request): JsonResponse
    {
        $akun = $request->user('elma');

        return response()->json([
            'pengguna' => $akun ? ['id' => $akun->id, 'n' => $akun->nama, 'r' => $akun->peran] : null,
            'csrf' => $request->session()->token(),
        ])->header('Cache-Control', 'no-store');
    }

    public function masuk(Request $request): JsonResponse
    {
        $isian = $request->validate([
            'username' => ['required', 'string', 'max:50'],
            'password' => ['required', 'string', 'max:4096'],
        ]);

        if (! Auth::guard('elma')->attempt($isian)) {
            throw ValidationException::withMessages(['username' => 'Nama pengguna atau password keliru.']);
        }

        $request->session()->regenerate();
        /** @var Akun $akun */
        $akun = $request->user('elma');
        $waktu = now()->utc()->toDateTimeString();
        DB::table('pengguna')->where('id', $akun->id)->whereNull('login_pertama')->update(['login_pertama' => $waktu]);
        DB::table('pengguna')->where('id', $akun->id)->increment('jumlah_login', 1, ['login_terakhir' => $waktu]);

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
