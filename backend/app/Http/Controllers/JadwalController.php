<?php

namespace App\Http\Controllers;

use App\Models\Pengguna;
use App\Services\KelolaJadwal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Halaman Jadwal Pelajaran: semua peran melihat jadwalnya; admin menambah, mengubah, dan menghapus jam pelajaran.
 */
final class JadwalController extends Controller
{
    public function __construct(private readonly KelolaJadwal $kelola) {}

    public function daftar(Request $request): JsonResponse
    {
        return $this->json($this->kelola->daftar($request->user('elma')));
    }

    public function buat(Request $request): JsonResponse
    {
        return $this->json(['jadwal' => $this->kelola->simpan(null, $this->isian($request))], 201);
    }

    public function ubah(Request $request, string $id): JsonResponse
    {
        return $this->json(['jadwal' => $this->kelola->simpan($id, $this->isian($request))]);
    }

    public function hapus(Request $request, string $id): Response
    {
        $this->admin($request);
        $this->kelola->hapus($id);

        return response()->noContent();
    }

    /** @return array{k: string, r: string, hari: int, mulai: string, selesai: string} */
    private function isian(Request $request): array
    {
        $this->admin($request);

        return $request->validate([
            'k' => ['required', 'string', 'max:32'],
            'r' => ['required', 'string', 'max:32'],
            'hari' => ['required', 'integer', 'between:1,6'],
            'mulai' => ['required', 'date_format:H:i'],
            'selesai' => ['required', 'date_format:H:i'],
        ], [
            'k.required' => 'Pilih mata pelajaran.',
            'hari.*' => 'Pilih hari Senin sampai Sabtu.',
            'mulai.*' => 'Isi jam mulai dengan format JJ:MM.',
            'selesai.*' => 'Isi jam selesai dengan format JJ:MM.',
        ]);
    }

    private function admin(Request $request): void
    {
        abort_unless(Pengguna::dari($request->user('elma'))->bolehLihatAkun(), 403);
    }

    /** @param  array<string, mixed>  $data */
    private function json(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)->header('Cache-Control', 'no-store');
    }
}
