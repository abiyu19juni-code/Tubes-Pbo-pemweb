<?php

namespace App\Services;

use App\Models\Akun;
use App\Models\Pengguna;
use App\Models\Tautan;
use DomainException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Materi mapel [M1]–[M4]: guru pengampu menambah, mengubah, dan menghapus; siswa anggota membuka lalu menandai selesai.
 * Bentuk keluaran mengikuti koleksi frontend `materi` (docs/api-endpoint.md).
 */
final class KelolaMateri
{
    public function __construct(
        private readonly PenyimpananLampiran $lampiran,
        private readonly AlurTugas $alur,
    ) {}

    /**
     * Materi di mapel semester aktif milik pengguna. Siswa hanya menerima progres dirinya, orang tua progres anaknya.
     *
     * @return list<array<string, mixed>>
     */
    public function daftar(Akun $akun): array
    {
        abort_unless(in_array($akun->peran, ['admin', 'guru', 'siswa', 'ortu'], true), 403);
        $siswa = $akun->peran === 'ortu' ? DB::table('orang_tua_anak')->where('ortu_id', $akun->id)->pluck('siswa_id')->all() : [$akun->id];
        $mapel = DB::table('mapel')->join('pengaturan', function ($join): void {
            $join->on('pengaturan.tahun_ajaran', '=', 'mapel.tahun_ajaran')
                ->on('pengaturan.semester', '=', 'mapel.semester')->where('pengaturan.id', 1);
        });
        $mapel = match ($akun->peran) {
            'admin' => $mapel,
            'guru' => $mapel->where('mapel.guru_id', $akun->id),
            default => $mapel->whereIn('mapel.id', DB::table('mapel_anggota')->whereIn('siswa_id', $siswa)->select('mapel_id')),
        };
        $materi = DB::table('materi')->whereIn('mapel_id', $mapel->select('mapel.id'))->orderBy('dibuat_at')->orderBy('id')->get();
        $progres = DB::table('materi_progres')->whereIn('materi_id', $materi->pluck('id'))
            ->when(! in_array($akun->peran, ['admin', 'guru'], true), fn ($q) => $q->whereIn('siswa_id', $siswa))
            ->orderBy('siswa_id')->get()->groupBy('materi_id');

        return $materi->map(fn (object $m): array => $this->bentuk($m, $progres->get($m->id, collect())->all()))->all();
    }

    /**
     * Tambah (id null) atau ubah materi. Berkas lama dihapus setelah transaksi bila diganti berkas baru atau tautan.
     *
     * @param  array{k?: string, judul: string, jenis: string, tautan?: ?string}  $isian
     * @return array<string, mixed>
     */
    public function simpan(Akun $akun, ?string $id, array $isian, ?UploadedFile $berkas): array
    {
        $lama = $id === null ? null : $this->materi($id);
        $mapelId = $lama->mapel_id ?? $isian['k'];
        $this->pastikanPengampu($akun, $mapelId);
        $tautan = null;
        if ($isian['jenis'] === 'tautan') {
            try {
                $tautan = (new Tautan((string) ($isian['tautan'] ?? '')))->alamat();
            } catch (DomainException $galat) {
                throw ValidationException::withMessages(['tautan' => $galat->getMessage()]);
            }
        } elseif (! $berkas && ! ($lama && $lama->jenis === 'berkas')) {
            throw ValidationException::withMessages(['berkas' => 'Pilih berkas materi.']);
        }

        $path = $isian['jenis'] === 'berkas' && $berkas ? $this->lampiran->simpan($berkas) : null;
        try {
            [$id, $berkasLama] = DB::transaction(function () use ($akun, $id, $lama, $mapelId, $isian, $tautan, $berkas, $path): array {
                $this->pastikanPengampu($akun, $mapelId, true);
                $data = ['judul' => $isian['judul'], 'jenis' => $isian['jenis'], 'tautan' => $tautan];
                if ($isian['jenis'] === 'tautan') {
                    $data += ['berkas_nama' => null, 'berkas_path' => null];
                } elseif ($path !== null) {
                    $data += ['berkas_nama' => $berkas->getClientOriginalName(), 'berkas_path' => $path];
                }
                if ($lama) {
                    $kini = DB::table('materi')->where('id', $id)->lockForUpdate()->first() ?? abort(404, 'Materi tidak ditemukan.');
                    DB::table('materi')->where('id', $id)->update($data);

                    return [$id, $kini->berkas_path !== null && array_key_exists('berkas_path', $data) ? $kini->berkas_path : null];
                }
                $id = 'm'.bin2hex(random_bytes(8));
                DB::table('materi')->insert($data + ['id' => $id, 'mapel_id' => $mapelId, 'dibuat_at' => now()->utc()->toDateTimeString()]);
                $this->kabari($mapelId, 'Materi baru: '.$isian['judul']);

                return [$id, null];
            });
        } catch (Throwable $galat) {
            if ($path !== null) {
                $this->lampiran->hapus($path);
            }
            throw $galat;
        }
        if ($berkasLama) {
            $this->lampiran->hapus($berkasLama);
        }

        return $this->bentuk($this->materi($id), DB::table('materi_progres')->where('materi_id', $id)->get()->all());
    }

    /** Hapus materi; progres siswa ikut terhapus lewat relasi [M4]. */
    public function hapus(Akun $akun, string $id): void
    {
        $path = DB::transaction(function () use ($akun, $id): ?string {
            $materi = DB::table('materi')->where('id', $id)->lockForUpdate()->first() ?? abort(404, 'Materi tidak ditemukan.');
            $this->pastikanPengampu($akun, $materi->mapel_id);
            DB::table('materi')->where('id', $id)->delete();

            return $materi->berkas_path;
        });
        if ($path) {
            $this->lampiran->hapus($path);
        }
    }

    /** Materi yang boleh dibuka: guru pengampu atau siswa anggota. Siswa yang membuka dicatat sudah melihat [M2]. */
    public function buka(Akun $akun, string $id): object
    {
        $materi = $this->materi($id);
        $mapel = DB::table('mapel')->where('id', $materi->mapel_id)->first();
        $aktor = Pengguna::dari($akun);
        $anggota = $this->alur->anggota($materi->mapel_id, $akun->id);
        abort_unless($this->alur->aktif($mapel) && ($aktor->bolehKelolaTugas($mapel->guru_id) || $aktor->bolehKumpul($anggota)), 403);
        if ($akun->peran === 'siswa') {
            DB::table('materi_progres')->insertOrIgnore([
                'materi_id' => $id, 'siswa_id' => $akun->id, 'dilihat_at' => now()->utc()->toDateTimeString(),
            ]);
        }

        return $materi;
    }

    /** Tandai selesai hanya setelah materi dibuka [M2]; membatalkan tanda selesai selalu boleh. */
    public function selesai(Akun $akun, string $id, bool $selesai): void
    {
        abort_unless($akun->peran === 'siswa', 403);
        $materi = $this->materi($id);
        $mapel = DB::table('mapel')->where('id', $materi->mapel_id)->first();
        abort_unless(Pengguna::dari($akun)->bolehKumpul($this->alur->anggota($materi->mapel_id, $akun->id)) && $this->alur->aktif($mapel), 403);
        $progres = DB::table('materi_progres')->where(['materi_id' => $id, 'siswa_id' => $akun->id]);
        if ($selesai && ! $progres->exists()) {
            throw ValidationException::withMessages(['selesai' => 'Buka materinya dulu, baru bisa ditandai selesai.']);
        }
        $progres->update(['selesai_at' => $selesai ? now()->utc()->toDateTimeString() : null]);
    }

    private function materi(string $id): object
    {
        return DB::table('materi')->where('id', $id)->first() ?? abort(404, 'Materi tidak ditemukan.');
    }

    private function pastikanPengampu(Akun $akun, string $mapelId, bool $kunci = false): void
    {
        $query = DB::table('mapel')->where('id', $mapelId);
        $mapel = ($kunci ? $query->lockForUpdate() : $query)->first() ?? abort(404, 'Mata pelajaran tidak ditemukan.');
        abort_unless(Pengguna::dari($akun)->bolehKelolaTugas($mapel->guru_id) && $this->alur->aktif($mapel), 403);
    }

    /** Materi baru → notifikasi ke semua anggota mapel [M3]. */
    private function kabari(string $mapelId, string $pesan): void
    {
        $anggota = DB::table('mapel_anggota')->where('mapel_id', $mapelId)->pluck('siswa_id');
        foreach ($anggota->chunk(100) as $kelompok) {
            DB::table('notifikasi')->insert($kelompok->map(fn (string $siswa): array => [
                'id' => bin2hex(random_bytes(16)), 'penerima_id' => $siswa, 'mapel_id' => $mapelId, 'pesan' => $pesan, 'tujuan' => 'materi',
            ])->values()->all());
        }
    }

    /**
     * @param  list<object>  $progres
     * @return array<string, mixed>
     */
    private function bentuk(object $m, array $progres): array
    {
        return [
            'id' => $m->id,
            'k' => $m->mapel_id,
            'judul' => $m->judul,
            'jenis' => $m->jenis,
            'src' => $m->jenis === 'tautan' ? $m->tautan : $m->berkas_nama,
            'fileId' => $m->berkas_path ? "materi/{$m->id}/berkas" : null,
            'lihat' => array_column($progres, 'siswa_id'),
            'done' => array_values(array_column(array_filter($progres, fn (object $p): bool => $p->selesai_at !== null), 'siswa_id')),
        ];
    }
}
