<?php

namespace App\Http\Controllers;

use App\Services\KelolaMateri;
use App\Services\PenyimpananLampiran;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rules\File;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Materi mapel untuk halaman Materi, Tugas (guru), dan ruang kelas. Aturannya ada di KelolaMateri.
 */
final class MateriController extends Controller
{
    public function __construct(
        private readonly KelolaMateri $kelola,
        private readonly PenyimpananLampiran $penyimpanan,
    ) {}

    public function daftar(Request $request): JsonResponse
    {
        return $this->json(['materi' => $this->kelola->daftar($request->user('elma'))]);
    }

    public function buat(Request $request): JsonResponse
    {
        $isian = $request->validate(['k' => ['required', 'string', 'max:32']] + $this->aturan());

        return $this->json(['materi' => $this->kelola->simpan($request->user('elma'), null, $isian, $request->file('berkas'))], 201);
    }

    /** Dikirim sebagai POST multipart dengan _method=PUT bila membawa berkas baru. */
    public function ubah(Request $request, string $id): JsonResponse
    {
        $isian = $request->validate($this->aturan());

        return $this->json(['materi' => $this->kelola->simpan($request->user('elma'), $id, $isian, $request->file('berkas'))]);
    }

    public function hapus(Request $request, string $id): Response
    {
        $this->kelola->hapus($request->user('elma'), $id);

        return response()->noContent();
    }

    public function berkas(Request $request, string $id): StreamedResponse
    {
        $materi = $this->kelola->buka($request->user('elma'), $id);
        abort_unless($materi->berkas_path, 404, 'Berkas materi tidak tersedia.');

        return $this->penyimpanan->unduh($materi->berkas_path, $materi->berkas_nama);
    }

    /** Siswa membuka materi tautan (atau berkas) → dicatat sudah melihat [M2]. */
    public function dilihat(Request $request, string $id): Response
    {
        $this->kelola->buka($request->user('elma'), $id);

        return response()->noContent();
    }

    public function selesai(Request $request, string $id): Response
    {
        $isian = $request->validate(['selesai' => ['required', 'boolean']]);
        $this->kelola->selesai($request->user('elma'), $id, $isian['selesai']);

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    private function aturan(): array
    {
        $ekstensi = AlurTugasController::EKSTENSI;

        return [
            'judul' => ['required', 'string', 'max:150'],
            'jenis' => ['required', 'in:berkas,tautan'],
            'tautan' => ['nullable', 'string', 'max:500'],
            'berkas' => ['nullable', File::types($ekstensi)->max(10240), 'extensions:'.implode(',', $ekstensi)],
        ];
    }

    /** @param  array<string, mixed>  $data */
    private function json(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)->header('Cache-Control', 'no-store');
    }
}
