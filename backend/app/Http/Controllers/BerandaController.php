<?php

namespace App\Http\Controllers;

use App\Models\Pengguna;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Beranda admin: materi dan tugas per mapel serta total jawaban dan postingan forum untuk kartu pusat kendali.
 * Peran lain memakai endpoint halaman masing-masing (mapel, tugas, materi, kuis, jadwal, forum, presensi, riwayat).
 */
final class BerandaController extends Controller
{
    public function ringkasan(Request $request): JsonResponse
    {
        abort_unless(Pengguna::dari($request->user('elma'))->bolehLihatAkun(), 403);
        $pasangan = fn (string $tabel): array => DB::table($tabel)->get(['id', 'mapel_id'])
            ->map(fn (object $x): array => ['id' => $x->id, 'k' => $x->mapel_id])->all();

        return response()->json([
            'materi' => $pasangan('materi'),
            'tugas' => $pasangan('tugas'),
            'jumlahJawaban' => DB::table('jawaban')->count(),
            'jumlahPost' => DB::table('forum_post')->count(),
        ])->header('Cache-Control', 'no-store');
    }
}
