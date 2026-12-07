<?php

namespace App\Http\Controllers;

use App\Models\Akun;
use App\Models\Sandi;
use App\Services\PenyimpananLampiran;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

final class ProfilController extends Controller
{
    public function __construct(private readonly PenyimpananLampiran $penyimpanan) {}

    public function lihat(Request $request): JsonResponse
    {
        return response()->json($this->akun($request)->profil());
    }

    /**
     * [U9] Password lama harus cocok; password baru minimal 8 karakter, berbeda, dan diketik ulang sama.
     */
    public function gantiPassword(Request $request): JsonResponse
    {
        $isian = $request->validate([
            'lama' => ['required', 'string', 'max:4096'],
            'baru' => ['required', 'string', 'different:lama'],
            'ulang' => ['required', 'same:baru'],
        ], [
            'lama.required' => 'Isi password sekarang.',
            'baru.required' => 'Isi password baru.',
            'baru.different' => 'Password baru harus berbeda dari password sekarang.',
            'ulang.required' => 'Ulangi password baru.',
            'ulang.same' => 'Ulangi password baru dengan isi yang sama.',
        ]);
        $akun = $this->akun($request);
        if (! Sandi::formatValid($isian['lama']) || ! Hash::check($isian['lama'], $akun->password_hash)) {
            throw ValidationException::withMessages(['lama' => 'Password sekarang tidak cocok.']);
        }
        Sandi::validasiBaru($isian['baru'], 'baru');
        $akun->forceFill([
            'password_hash' => Hash::make($isian['baru']),
            'minta_reset_at' => null,
            'versi' => $akun->versi + 1,
        ])->save();

        return response()->json($akun->profil());
    }

    /**
     * [U10] Foto baru disimpan dulu; foto lama dihapus hanya setelah database menunjuk ke foto baru.
     */
    public function gantiFoto(Request $request): JsonResponse
    {
        $request->validate(
            ['foto' => ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:2048']],
            ['foto' => 'Foto harus berupa gambar jpg, png, atau webp dengan ukuran maksimal 2 MB.']
        );
        $akun = $this->akun($request);
        $lama = $akun->foto_path;
        $baru = $this->penyimpanan->simpan($request->file('foto'));
        try {
            $akun->forceFill(['foto_path' => $baru, 'versi' => $akun->versi + 1])->save();
        } catch (Throwable $galat) {
            $this->penyimpanan->hapus($baru);
            throw $galat;
        }
        if ($lama) {
            $this->penyimpanan->hapus($lama);
        }

        return response()->json($akun->profil());
    }

    public function hapusFoto(Request $request): Response
    {
        $akun = $this->akun($request);
        $lama = $akun->foto_path;
        $akun->forceFill(['foto_path' => null, 'versi' => $akun->versi + 1])->save();
        if ($lama) {
            $this->penyimpanan->hapus($lama);
        }

        return response()->noContent();
    }

    /**
     * Foto profil tampil di samping nama pengguna di seluruh halaman, jadi semua akun yang masuk boleh melihatnya.
     */
    public function foto(string $id): StreamedResponse
    {
        $path = DB::table('pengguna')->where('id', $id)->value('foto_path');
        abort_unless(is_string($path), 404);

        $respons = $this->penyimpanan->unduh($path, 'foto');
        $respons->headers->set('Cache-Control', 'private, max-age=86400');

        return $respons;
    }

    private function akun(Request $request): Akun
    {
        /** @var Akun $akun */
        $akun = $request->user('elma');

        return $akun;
    }
}
