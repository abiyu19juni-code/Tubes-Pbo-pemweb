<?php

namespace App\Http\Controllers;

use App\Models\Pengguna;
use App\Services\DataDasar;
use App\Services\KelolaRombel;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Kelas & Wali Kelas serta semester aktif milik admin. Aturannya ada di KelolaRombel.
 */
final class RombelController extends Controller
{
    public function __construct(private readonly KelolaRombel $kelola) {}

    public function buat(Request $request): JsonResponse
    {
        $this->admin($request);

        return $this->json($this->kelola->simpan($request->all(), null), 201);
    }

    public function ubah(Request $request, string $id): JsonResponse
    {
        $this->admin($request);

        return $this->json($this->kelola->simpan($request->all(), $id));
    }

    public function hapus(Request $request, string $id): Response
    {
        $this->admin($request);
        $this->kelola->hapus($id);

        return response()->noContent();
    }

    public function tambahMapel(Request $request, string $id): JsonResponse
    {
        $this->admin($request);

        return $this->json(['dibuat' => $this->kelola->tambahMapel($id, $request->all())], 201);
    }

    public function pengaturan(): JsonResponse
    {
        return $this->json(['set' => (new DataDasar)->semesterAktif()]);
    }

    public function gantiSemester(Request $request): JsonResponse
    {
        $this->admin($request);
        $this->kelola->gantiSemester((string) $request->input('tahun', ''), (string) $request->input('sem', ''));

        return $this->pengaturan();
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
