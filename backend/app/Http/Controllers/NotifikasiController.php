<?php

namespace App\Http\Controllers;

use App\Models\Akun;
use App\Services\KelolaForum;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Notifikasi milik akun yang masuk (lonceng dan halaman Notifikasi), termasuk pengingat tenggat tugas untuk siswa.
 */
final class NotifikasiController extends Controller
{
    public function daftar(Request $request): JsonResponse
    {
        $akun = $request->user('elma');
        if ($akun->peran === 'siswa') {
            $this->ingatkanTenggat($akun);
        }
        $daftar = DB::table('notifikasi')->where('penerima_id', $akun->id)->orderByDesc('dibuat_at')->limit(200)->get();

        return response()->json(['notifikasi' => $daftar->map(fn (object $n): array => [
            'id' => $n->id, 'to' => $n->penerima_id, 'pesan' => $n->pesan, 'ke' => $n->tujuan, 'k' => $n->mapel_id,
            'anak' => $n->anak_id, 'pertemuan' => $n->pertemuan_id, 'baca' => (bool) $n->dibaca, 't' => KelolaForum::waktu($n->dibuat_at),
        ])->all()])->header('Cache-Control', 'no-store');
    }

    public function baca(Request $request, string $id): Response
    {
        DB::table('notifikasi')->where(['id' => $id, 'penerima_id' => $request->user('elma')->id])->update(['dibaca' => true]);

        return response()->noContent();
    }

    public function bacaSemua(Request $request): Response
    {
        DB::table('notifikasi')->where('penerima_id', $request->user('elma')->id)->update(['dibaca' => true]);

        return response()->noContent();
    }

    /** SRS fitur 10: sekali per tugas (dan per tenggat), saat tenggat <= 24 jam lagi dan siswa belum mengumpulkan. */
    private function ingatkanTenggat(Akun $siswa): void
    {
        $sekarang = now()->utc();
        $tugas = DB::table('tugas')
            ->join('mapel', 'mapel.id', '=', 'tugas.mapel_id')
            ->join('pengaturan', function ($join): void {
                $join->on('pengaturan.tahun_ajaran', '=', 'mapel.tahun_ajaran')
                    ->on('pengaturan.semester', '=', 'mapel.semester')->where('pengaturan.id', 1);
            })
            ->whereIn('tugas.mapel_id', DB::table('mapel_anggota')->where('siswa_id', $siswa->id)->select('mapel_id'))
            ->whereNotIn('tugas.id', DB::table('jawaban')->where('siswa_id', $siswa->id)->select('tugas_id'))
            ->where('tugas.tenggat', '>', $sekarang->toDateTimeString())
            ->where('tugas.tenggat', '<=', $sekarang->copy()->addDay()->toDateTimeString())
            ->get(['tugas.id', 'tugas.judul', 'tugas.tenggat', 'tugas.mapel_id']);
        foreach ($tugas as $t) {
            $kunci = "tg:{$t->id}:{$siswa->id}:".Carbon::parse($t->tenggat, 'UTC')->timestamp;
            if (DB::table('notifikasi')->where('kunci_pengingat', $kunci)->exists()) {
                continue;
            }
            $tutup = Carbon::parse($t->tenggat, 'UTC')->setTimezone('Asia/Jakarta')->format('d/m/Y H:i');
            DB::table('notifikasi')->insert([
                'id' => bin2hex(random_bytes(16)), 'penerima_id' => $siswa->id, 'mapel_id' => $t->mapel_id, 'tujuan' => 'tugas',
                'pesan' => mb_substr("Tenggat dekat: \"{$t->judul}\" ditutup {$tutup} WIB", 0, 500), 'kunci_pengingat' => $kunci,
                'dibuat_at' => $sekarang->toDateTimeString(),
            ]);
        }
    }
}
