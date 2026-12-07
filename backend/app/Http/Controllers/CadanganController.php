<?php

namespace App\Http\Controllers;

use App\Models\Pengguna;
use App\Services\CadanganData;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Kelola Data admin: lihat/unduh cadangan, ganti seluruh data dari cadangan, dan kosongkan data. */
final class CadanganController extends Controller
{
    public function __construct(private readonly CadanganData $cadangan) {}

    public function lihat(Request $request): JsonResponse
    {
        $this->admin($request);

        return response()->json($this->cadangan->ekspor(
            $request->boolean('berkas'),
            $request->boolean('kredensial'),
        ))->header('Cache-Control', 'no-store');
    }

    /** berkas tidak dikirim = lampiran tersimpan dipertahankan (editor JSON); berkas [] = tanpa lampiran. */
    public function ganti(Request $request): JsonResponse
    {
        $this->admin($request);
        $isian = $request->validate([
            'data' => ['required', 'array'],
            'berkas' => ['sometimes', 'array', 'list'],
            'versiData' => [
                Rule::requiredIf(! $request->has('berkas')),
                Rule::prohibitedIf($request->has('berkas')),
                'string', 'regex:/^[a-f0-9]{64}$/D',
            ],
        ], [
            'versiData.required' => 'Muat ulang Kelola Data sebelum menyimpan editor JSON.',
        ]);

        return $this->selesai($request, $this->cadangan->ganti($isian['data'], $isian['berkas'] ?? null, $isian['versiData'] ?? null));
    }

    public function kosongkan(Request $request): JsonResponse
    {
        $this->admin($request);

        return $this->selesai($request, $this->cadangan->kosongkan());
    }

    /** Sesi lain ditutup karena ID akun bisa berpindah pemilik; admin yang mengimpor keluar bila akunnya tidak ada lagi. */
    private function selesai(Request $request, array $hasil): JsonResponse
    {
        $akun = $request->user('elma');
        if (config('session.driver') === 'database') {
            DB::table(config('session.table', 'sessions'))->where('id', '!=', $request->session()->getId())->delete();
        }
        $tetap = DB::table('pengguna')->where(['id' => $akun->id, 'username' => $akun->username, 'peran' => 'admin'])->exists();
        if (! $tetap) {
            Auth::guard('elma')->logout();
            $request->session()->invalidate();
        }

        return response()->json($hasil + ['keluar' => ! $tetap]);
    }

    private function admin(Request $request): void
    {
        abort_unless(Pengguna::dari($request->user('elma'))->bolehLihatAkun(), 403);
    }
}
