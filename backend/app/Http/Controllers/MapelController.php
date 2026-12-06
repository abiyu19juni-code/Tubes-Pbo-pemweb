<?php

namespace App\Http\Controllers;

use App\Models\Pengguna;
use App\Services\KelolaMapel;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rules\File;

/**
 * Menu Mata Pelajaran milik admin: tambah, ubah, hapus, serta daftarkan, keluarkan, dan pindahkan siswa. Aturannya ada
 * di KelolaMapel.
 */
final class MapelController extends Controller
{
    public function __construct(private readonly KelolaMapel $kelola) {}

    public function buat(Request $request): JsonResponse
    {
        return $this->json($this->simpan($request, null), 201);
    }

    /** Dikirim sebagai POST multipart dengan _method=PUT bila membawa berkas materi. */
    public function ubah(Request $request, string $id): JsonResponse
    {
        return $this->json($this->simpan($request, $id));
    }

    public function hapus(Request $request): JsonResponse
    {
        $this->admin($request);
        $isian = $request->validate(
            ['id' => ['required', 'array', 'max:500'], 'id.*' => ['string', 'max:32']],
            ['id.required' => 'Pilih mata pelajaran yang akan dihapus.']
        );

        return $this->json(['dihapus' => $this->kelola->hapus($isian['id'])]);
    }

    public function daftarkan(Request $request, string $id, string $siswa): Response
    {
        $this->admin($request);
        $this->kelola->daftarkan($id, $siswa);

        return response()->noContent();
    }

    public function keluarkan(Request $request, string $id, string $siswa): Response
    {
        $this->admin($request);
        $this->kelola->keluarkan($id, $siswa);

        return response()->noContent();
    }

    public function pindah(Request $request, string $id, string $siswa): Response
    {
        $this->admin($request);
        $this->kelola->pindah($id, $siswa, (string) $request->input('ke', ''));

        return response()->noContent();
    }

    /**
     * @return array{id: string, materi: int, rombel: ?string}
     */
    private function simpan(Request $request, ?string $id): array
    {
        $this->admin($request);
        $ekstensi = AlurTugasController::EKSTENSI;
        $request->validate(
            ['materi' => ['nullable', File::types($ekstensi)->max(10240), 'extensions:'.implode(',', $ekstensi)]],
            ['materi' => 'Format atau ukuran berkas materi tidak valid (pdf, doc, docx, ppt, pptx, xls, xlsx, jpg, png; maks 10 MB).']
        );

        return $this->kelola->simpan($request->except('materi'), $id, $request->file('materi'));
    }

    private function admin(Request $request): void
    {
        abort_unless(Pengguna::dari($request->user('elma'))->bolehLihatAkun(), 403);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function json(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)->header('Cache-Control', 'no-store');
    }
}
