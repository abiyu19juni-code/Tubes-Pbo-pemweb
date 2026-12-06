<?php

namespace App\Http\Controllers;

use App\Models\Pengguna;
use App\Services\DataDasar;
use App\Services\KelolaPengguna;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Data Pengguna milik admin: daftar akun, rombel, dan mapel semua periode sebagai bahan formulir, serta tambah,
 * ubah, hapus, dan impor akun. Aturannya ada di KelolaPengguna.
 */
final class PenggunaController extends Controller
{
    public function __construct(private readonly DataDasar $data, private readonly KelolaPengguna $kelola) {}

    public function daftar(Request $request): JsonResponse
    {
        $this->admin($request);

        return $this->json(['pengguna' => $this->data->pengguna()]);
    }

    public function rombel(Request $request): JsonResponse
    {
        $this->admin($request);

        return $this->json(['rombel' => $this->data->rombel()]);
    }

    public function buat(Request $request): JsonResponse
    {
        $this->admin($request);

        return $this->json(['id' => $this->kelola->simpan($request->all(), null)], 201);
    }

    public function ubah(Request $request, string $id): JsonResponse
    {
        $this->admin($request);

        return $this->json(['id' => $this->kelola->simpan($request->all(), $id)]);
    }

    public function hapus(Request $request, string $id): Response
    {
        $this->admin($request);
        $this->kelola->hapus($id);

        return response()->noContent();
    }

    public function impor(Request $request): JsonResponse
    {
        $this->admin($request);
        $isian = $request->validate(
            ['baris' => ['required', 'array', 'max:2000'], 'baris.*' => ['array']],
            ['baris.required' => 'Berkas CSV tidak berisi akun.', 'baris.max' => 'Impor paling banyak 2000 akun sekaligus.']
        );

        return $this->json($this->kelola->impor($isian['baris']));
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
