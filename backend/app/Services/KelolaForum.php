<?php

namespace App\Services;

use App\Models\Akun;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Halaman Pengumuman & Forum: aturan F1–F5 dan U14 di docs/aturan-bisnis.md. Perilakunya sama dengan pages/forum.js.
 */
final class KelolaForum
{
    /**
     * Pengumuman sekolah sesuai sasaran dan postingan mapel semester aktif yang terlihat oleh akun ini.
     *
     * @return array<string, mixed>
     */
    public function daftar(Akun $akun): array
    {
        $mapel = $this->mapelTerlihat($akun);
        $post = DB::table('forum_post')->whereIn('mapel_id', $mapel)->orderBy('dibuat_at')->get();
        $balasan = DB::table('forum_balasan')->whereIn('post_id', $post->pluck('id'))->orderBy('dibuat_at')->orderBy('id')->get();
        $pengumuman = DB::table('pengumuman_sekolah')
            ->when($akun->peran !== 'admin', fn ($q) => $q->whereIn('untuk', ['semua', $akun->peran]))->orderBy('dibuat_at')->get();
        $daftarMapel = collect((new DataDasar)->mapel($mapel->all()));
        if ($akun->peran === 'ortu') {
            // orang tua hanya perlu tahu anaknya anggota mapel itu, bukan daftar siswa lain
            $anak = DB::table('orang_tua_anak')->where('ortu_id', $akun->id)->pluck('siswa_id')->all();
            $daftarMapel = $daftarMapel->map(fn (array $k): array => ['members' => array_values(array_intersect($k['members'], $anak))] + $k);
        }
        $orang = $post->pluck('penulis_id')->merge($balasan->pluck('penulis_id'))->merge($pengumuman->pluck('penulis_id'))
            ->merge($daftarMapel->pluck('guru'))->filter()->unique();
        $perPost = $balasan->groupBy('post_id');

        return [
            'forum' => $post->map(fn (object $p): array => [
                'id' => $p->id, 'k' => $p->mapel_id, 'dari' => $p->penulis_id, 'tipe' => $p->tipe, 'judul' => $p->judul,
                'isi' => $p->isi, 't' => self::waktu($p->dibuat_at),
                'balas' => $perPost->get($p->id, collect())->map(fn (object $b): array => [
                    'id' => (int) $b->id, 'dari' => $b->penulis_id, 'isi' => $b->isi, 't' => self::waktu($b->dibuat_at),
                ])->values()->all(),
            ])->all(),
            'pengumuman' => $pengumuman->map(fn (object $p): array => [
                'id' => $p->id, 'dari' => $p->penulis_id, 'judul' => $p->judul, 'isi' => $p->isi, 'untuk' => $p->untuk,
                't' => self::waktu($p->dibuat_at),
            ])->all(),
            'mapel' => $daftarMapel->values()->all(),
            'pengguna' => DB::table('pengguna')->whereIn('id', $orang)->get(['id', 'nama', 'peran'])
                ->map(fn (object $p): array => ['id' => $p->id, 'n' => $p->nama, 'r' => $p->peran])->all(),
        ];
    }

    /**
     * Postingan baru: pengumuman sekolah (admin, F1) atau postingan mapel (F2), lalu notifikasi (F5).
     *
     * @param  array{tujuan: string, judul: string, isi: string, untuk?: string, tipe?: string}  $isian
     */
    public function kirim(Akun $akun, array $isian): string
    {
        $id = bin2hex(random_bytes(16));
        $dasar = ['id' => $id, 'judul' => $isian['judul'], 'isi' => $isian['isi'], 'penulis_id' => $akun->id, 'dibuat_at' => self::sekarang()];

        return DB::transaction(function () use ($akun, $isian, $id, $dasar): string {
            if ($isian['tujuan'] === 'sekolah') {
                $this->izinkan($akun->peran === 'admin', 'Hanya admin yang dapat menerbitkan pengumuman sekolah.');
                $untuk = $isian['untuk'] ?? 'semua';
                DB::table('pengumuman_sekolah')->insert($dasar + ['untuk' => $untuk]);
                $penerima = DB::table('pengguna')->where('peran', '!=', 'admin')
                    ->when($untuk !== 'semua', fn ($q) => $q->where('peran', $untuk))->pluck('id')->all();
                $this->kabari($penerima, null, 'Pengumuman sekolah: '.$isian['judul']);

                return $id;
            }

            $this->izinkan($akun->peran !== 'ortu', 'Orang tua hanya dapat membaca forum.');
            $mapel = DB::table('mapel')->where('id', $isian['tujuan'])->first();
            $this->izinkan($mapel && $this->mapelTerlihat($akun)->contains($mapel->id), 'Pilih mata pelajaran yang Anda ikuti.');
            $tipe = in_array($akun->peran, ['guru', 'admin'], true) ? ($isian['tipe'] ?? 'diskusi') : 'diskusi';
            DB::table('forum_post')->insert($dasar + ['mapel_id' => $mapel->id, 'tipe' => $tipe]);
            if ($tipe === 'pengumuman') {
                $siswa = DB::table('mapel_anggota')->where('mapel_id', $mapel->id)->pluck('siswa_id')->all();
                $this->kabari($siswa, $mapel->id, 'Pengumuman baru: '.$isian['judul']);
                $ortu = DB::table('orang_tua_anak')->whereIn('siswa_id', $siswa)->distinct()->pluck('ortu_id')->all();
                $this->kabari($ortu, $mapel->id, "Pengumuman baru di {$mapel->mapel}: {$isian['judul']}");
            }

            return $id;
        });
    }

    /** F4: pemilik, guru mapel itu, atau admin; balasan ikut terhapus. */
    public function hapusPost(Akun $akun, string $id): void
    {
        $post = $this->post($akun, $id);
        $this->izinkan($this->moderator($akun, $post) || $post->penulis_id === $akun->id, 'Hanya pemilik, guru mapel, atau admin yang dapat menghapus postingan ini.');
        DB::table('forum_post')->where('id', $id)->delete();
    }

    public function hapusPengumuman(Akun $akun, string $id): void
    {
        $this->izinkan($akun->peran === 'admin', 'Hanya admin yang dapat menghapus pengumuman sekolah.');
        if (DB::table('pengumuman_sekolah')->where('id', $id)->delete() === 0) {
            $this->tolak(404, 'Pengumuman sudah dihapus. Muat ulang halaman.');
        }
    }

    /** F3: semua kecuali orang tua; balasan memberi notifikasi pemilik postingan (F5). */
    public function balas(Akun $akun, string $postId, string $isi): void
    {
        $this->izinkan($akun->peran !== 'ortu', 'Orang tua hanya dapat membaca forum.');
        $post = $this->post($akun, $postId);
        DB::table('forum_balasan')->insert(['post_id' => $post->id, 'penulis_id' => $akun->id, 'isi' => $isi, 'dibuat_at' => self::sekarang()]);
        if ($post->penulis_id && $post->penulis_id !== $akun->id) {
            $this->kabari([$post->penulis_id], $post->mapel_id, "{$akun->nama} membalas \"{$post->judul}\"");
        }
    }

    public function hapusBalasan(Akun $akun, string $postId, int $id): void
    {
        $this->izinkan($akun->peran !== 'ortu', 'Orang tua hanya dapat membaca forum.');
        $post = $this->post($akun, $postId);
        $balasan = DB::table('forum_balasan')->where(['id' => $id, 'post_id' => $post->id])->first()
            ?? $this->tolak(404, 'Balasan sudah dihapus. Muat ulang halaman.');
        $this->izinkan($this->moderator($akun, $post) || $balasan->penulis_id === $akun->id, 'Hanya pemilik balasan, guru mapel, atau admin yang dapat menghapusnya.');
        DB::table('forum_balasan')->where('id', $id)->delete();
    }

    /** Mapel semester aktif: admin semua; guru yang diampu; siswa yang diikuti; orang tua milik anaknya. */
    private function mapelTerlihat(Akun $akun): Collection
    {
        $query = DB::table('mapel')->join('pengaturan', function ($join): void {
            $join->on('pengaturan.tahun_ajaran', '=', 'mapel.tahun_ajaran')
                ->on('pengaturan.semester', '=', 'mapel.semester')->where('pengaturan.id', 1);
        });
        $siswa = match ($akun->peran) {
            'siswa' => [$akun->id],
            'ortu' => DB::table('orang_tua_anak')->where('ortu_id', $akun->id)->pluck('siswa_id')->all(),
            default => null,
        };
        if ($akun->peran === 'guru') {
            $query->where('mapel.guru_id', $akun->id);
        } elseif ($siswa !== null) {
            $query->whereIn('mapel.id', DB::table('mapel_anggota')->whereIn('siswa_id', $siswa)->select('mapel_id'));
        }

        return $query->pluck('mapel.id');
    }

    private function post(Akun $akun, string $id): object
    {
        $post = DB::table('forum_post')->where('id', $id)->first() ?? $this->tolak(404, 'Postingan sudah dihapus. Muat ulang halaman.');
        $this->izinkan($this->mapelTerlihat($akun)->contains($post->mapel_id), 'Postingan ini bukan dari mata pelajaran Anda.');

        return $post;
    }

    private function moderator(Akun $akun, object $post): bool
    {
        return $akun->peran === 'admin'
            || ($akun->peran === 'guru' && DB::table('mapel')->where(['id' => $post->mapel_id, 'guru_id' => $akun->id])->exists());
    }

    /** @param list<string> $penerima */
    private function kabari(array $penerima, ?string $mapelId, string $pesan): void
    {
        foreach (array_chunk($penerima, 100) as $kelompok) {
            DB::table('notifikasi')->insert(array_map(fn (string $id): array => [
                'id' => bin2hex(random_bytes(16)), 'penerima_id' => $id, 'mapel_id' => $mapelId, 'pesan' => mb_substr($pesan, 0, 500),
                'tujuan' => 'forum', 'dibuat_at' => self::sekarang(),
            ], $kelompok));
        }
    }

    private static function sekarang(): string
    {
        return now()->utc()->toDateTimeString();
    }

    public static function waktu(?string $nilai): ?string
    {
        return $nilai ? Carbon::parse($nilai, 'UTC')->toIso8601ZuluString() : null;
    }

    private function izinkan(bool $boleh, string $pesan): void
    {
        if (! $boleh) {
            $this->tolak(403, $pesan);
        }
    }

    private function tolak(int $status, string $pesan): never
    {
        throw new HttpResponseException(response()->json(['galat' => $pesan], $status));
    }
}
