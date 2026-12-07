<?php

namespace App\Http\Controllers;

use App\Models\Pengguna;
use App\Services\DataLaporan;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class LaporanController extends Controller
{
    public function lihat(Request $request, DataLaporan $laporan): JsonResponse
    {
        $akun = $request->user('elma');
        abort_unless(in_array($akun->peran, ['admin', 'guru', 'ortu'], true), 403);
        $isian = $request->validate([
            'tahun' => ['required_with:semester', 'string', 'regex:/^[0-9]{4}\/[0-9]{4}$/'],
            'semester' => ['required_with:tahun', 'string', Rule::in(['Ganjil', 'Genap'])],
        ]);
        $periode = isset($isian['tahun'], $isian['semester']) ? ['tahun' => $isian['tahun'], 'sem' => $isian['semester']] : null;

        return response()->json($laporan->lihat(Pengguna::dari($akun), $periode))->header('Cache-Control', 'no-store');
    }
}
