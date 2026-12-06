<?php

namespace App\Http\Controllers;

use App\Services\KelolaForum;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Halaman Pengumuman & Forum: pengumuman sekolah (admin), postingan per mapel, dan balasannya.
 */
final class ForumController extends Controller
{
    public function __construct(private readonly KelolaForum $kelola) {}

    public function daftar(Request $request): JsonResponse
    {
        return response()->json($this->kelola->daftar($request->user('elma')))->header('Cache-Control', 'no-store');
    }

    public function kirim(Request $request): JsonResponse
    {
        $isian = $request->validate([
            'tujuan' => ['required', 'string', 'max:32'],
            'judul' => ['required', 'string', 'max:150'],
            'isi' => ['required', 'string', 'max:10000'],
            'untuk' => ['nullable', 'in:semua,guru,siswa,ortu'],
            'tipe' => ['nullable', 'in:diskusi,pengumuman'],
        ], [
            'tujuan.required' => 'Pilih tujuan postingan.',
            'judul.required' => 'Isi judul postingan.',
            'judul.max' => 'Judul paling banyak 150 karakter.',
            'isi.required' => 'Isi postingan tidak boleh kosong.',
            'isi.max' => 'Isi postingan terlalu panjang.',
        ]);

        return response()->json(['id' => $this->kelola->kirim($request->user('elma'), $isian)], 201);
    }

    public function hapus(Request $request, string $id): Response
    {
        $this->kelola->hapusPost($request->user('elma'), $id);

        return response()->noContent();
    }

    public function hapusPengumuman(Request $request, string $id): Response
    {
        $this->kelola->hapusPengumuman($request->user('elma'), $id);

        return response()->noContent();
    }

    public function balas(Request $request, string $id): Response
    {
        $isian = $request->validate(['isi' => ['required', 'string', 'max:5000']], [
            'isi.required' => 'Tulis balasan terlebih dahulu.',
            'isi.max' => 'Balasan terlalu panjang.',
        ]);
        $this->kelola->balas($request->user('elma'), $id, $isian['isi']);

        return response()->noContent(201);
    }

    public function hapusBalasan(Request $request, string $id, int $balasan): Response
    {
        $this->kelola->hapusBalasan($request->user('elma'), $id, $balasan);

        return response()->noContent();
    }
}
