<?php

namespace App\Http\Controllers;

use App\Models\Akun;
use App\Models\Pengguna;
use App\Services\AlurKuis;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class RaporController
{
    public function __construct(private readonly AlurKuis $kuis) {}

    public function pilihan(Request $request): JsonResponse
    {
        $akun = $request->user();
        $periode = $this->periode($request);
        $opsi = collect([$periode])->merge(DB::table('pengaturan')->get(['tahun_ajaran', 'semester']));
        foreach (['mapel', 'rombel_anggota', 'catatan_wali'] as $sumber) {
            $opsi = $opsi->merge(DB::table($sumber)->distinct()->get(['tahun_ajaran', 'semester']));
        }
        $anak = DB::table('pengguna')->where('peran', 'siswa')->orderBy('nama');
        if ($akun->peran === 'guru') {
            $anak->whereIn('id', $this->rombel($periode, $akun->id)->select('a.siswa_id'));
        } elseif ($akun->peran === 'siswa') {
            $anak->where('id', $akun->id);
        } elseif ($akun->peran === 'ortu') {
            $anak->whereIn('id', DB::table('orang_tua_anak')->where('ortu_id', $akun->id)->select('siswa_id'));
        }

        // guru: rombel yang ia walikan pada periode itu; admin: semua rombel yang punya anggota pada periode itu
        $rombel = in_array($akun->peran, ['guru', 'admin'], true)
            ? $this->rombel($periode, $akun->peran === 'guru' ? $akun->id : null)->orderBy('r.nama')
                ->get(['r.id', 'r.nama', 'a.siswa_id'])->groupBy('id')
                ->map(fn ($baris, $id): array => ['id' => $id, 'nama' => $baris->first()->nama, 'siswa' => $baris->pluck('siswa_id')->all()])
                ->values()->all()
            : [];

        return $this->json([
            'periode' => $periode,
            'pilihanPeriode' => $opsi->unique(fn ($x) => $x->tahun_ajaran.'|'.$x->semester)->values(),
            'siswa' => $anak->get(['id', 'nama']),
            'rombel' => $rombel,
        ]);
    }

    public function lihat(Request $request): JsonResponse
    {
        $akun = $request->user();
        $id = $this->siswaId($request);
        $periode = $this->periode($request);
        $pengelola = in_array($akun->peran, ['admin', 'guru'], true);
        $this->izin($akun, $id, $periode);
        $siswa = DB::table('pengguna')->where(['id' => $id, 'peran' => 'siswa'])->first(['id', 'nama', 'nis_nip as nis']) ?? abort(404);
        $kelas = $this->rombel($periode)->where('a.siswa_id', $id)->first(['r.id', 'r.nama', 'r.tingkat', 'r.wali_id']);
        $this->kuis->finalisasiLewatWaktu($id);
        $mapel = DB::table('mapel as m')->where(['m.tahun_ajaran' => $periode->tahun_ajaran, 'm.semester' => $periode->semester])
            ->where(function (Builder $q) use ($id): void {
                $q->whereExists(DB::table('mapel_anggota as a')->whereColumn('a.mapel_id', 'm.id')->where('a.siswa_id', $id))
                    ->orWhereExists(DB::table('jawaban as j')->join('tugas as t', 't.id', '=', 'j.tugas_id')->whereColumn('t.mapel_id', 'm.id')->where('j.siswa_id', $id))
                    ->orWhereExists(DB::table('kuis_percobaan as p')->join('kuis as k', 'k.id', '=', 'p.kuis_id')
                        ->whereColumn('k.mapel_id', 'm.id')->where('p.siswa_id', $id)->whereNotNull('p.selesai_at'))
                    ->orWhereExists(DB::table('presensi_siswa as s')->join('presensi_pertemuan as p', 'p.id', '=', 's.pertemuan_id')
                        ->whereColumn('p.mapel_id', 'm.id')->where('s.siswa_id', $id));
            })->leftJoin('pengguna as g', 'g.id', '=', 'm.guru_id')
            ->orderBy('m.mapel')->orderBy('m.nama_kelas')->get(['m.id', 'm.mapel', 'm.nama_kelas', 'm.kkm', 'g.nama as guru']);
        $ids = $mapel->pluck('id');
        // tugas yang tenggatnya lewat tanpa jawaban, hanya di mapel yang masih diikuti siswa
        $bolong = DB::table('tugas as t')->join('mapel_anggota as a', 'a.mapel_id', '=', 't.mapel_id')
            ->where('a.siswa_id', $id)->whereIn('t.mapel_id', $ids)->where('t.tenggat', '<', now()->utc()->toDateTimeString())
            ->whereNotExists(DB::table('jawaban as j')->whereColumn('j.tugas_id', 't.id')->where('j.siswa_id', $id))
            ->selectRaw('t.mapel_id, count(*) as n')->groupBy('t.mapel_id')->pluck('n', 'mapel_id');
        $tugas = DB::table('jawaban as j')->join('tugas as t', 't.id', '=', 'j.tugas_id')
            ->where('j.siswa_id', $id)->whereNotNull('j.nilai')->whereIn('t.mapel_id', $ids)
            ->get(['t.mapel_id', 'j.nilai', 't.nilai_maks'])->groupBy('mapel_id');
        $kuis = DB::table('kuis_percobaan as p')->join('kuis as k', 'k.id', '=', 'p.kuis_id')
            ->where('p.siswa_id', $id)->whereNotNull('p.skor')->whereIn('k.mapel_id', $ids)
            ->get(['k.mapel_id', 'k.tampilkan_nilai', 'p.skor'])->groupBy('mapel_id');
        $presensi = DB::table('presensi_siswa as s')->join('presensi_pertemuan as p', 'p.id', '=', 's.pertemuan_id')
            ->where('s.siswa_id', $id)->whereIn('p.mapel_id', $ids)->get(['p.mapel_id', 's.status']);

        return $this->json([
            'periode' => $periode, 'siswa' => $siswa, 'rombel' => $kelas?->nama,
            'kelas' => $kelas ? ['nama' => $kelas->nama, 'tingkat' => $kelas->tingkat, 'wali' => $this->namaWali($kelas, $periode)] : null,
            // nomor HP orang tua untuk ringkasan WhatsApp dari wali kelas dan admin
            'ortu' => $pengelola ? DB::table('orang_tua_anak as o')->join('pengguna as p', 'p.id', '=', 'o.ortu_id')
                ->where('o.siswa_id', $id)->whereNotNull('p.hp')->orderBy('p.nama')->get(['p.nama as n', 'p.hp']) : [],
            'mapel' => $mapel->map(function (object $m) use ($tugas, $kuis, $pengelola, $bolong): array {
                $nilaiTugas = $tugas->get($m->id, collect())->avg(fn (object $n): float => round($n->nilai / $n->nilai_maks * 100));
                $hasilKuis = $kuis->get($m->id, collect());
                $ditahan = ! $pengelola && $hasilKuis->contains(fn (object $n): bool => ! $n->tampilkan_nilai);
                $nilaiKuis = $ditahan ? null : $hasilKuis->avg('skor');
                $tg = $nilaiTugas === null ? null : (int) round($nilaiTugas);
                $qz = $nilaiKuis === null ? null : (int) round($nilaiKuis);
                $akhir = $ditahan ? null : ($tg !== null && $qz !== null ? (int) round(0.6 * $tg + 0.4 * $qz) : ($tg ?? $qz));

                return (array) $m + ['tugas' => $tg, 'kuis' => $qz, 'akhir' => $akhir, 'ditahan' => $ditahan,
                    'nilaiTersembunyi' => $hasilKuis->contains(fn (object $n): bool => ! $n->tampilkan_nilai),
                    'bolong' => (int) $bolong->get($m->id, 0), 'predikat' => $this->predikat($akhir, (int) $m->kkm)];
            }),
            'presensi' => PresensiController::ringkasan($presensi),
            'catatan' => DB::table('catatan_wali')->where($this->kunciCatatan($id, $periode))->first(['isi', 'versi']),
            'bolehMenulis' => $pengelola,
        ]);
    }

    public function catatan(Request $request): JsonResponse
    {
        $akun = $request->user();
        abort_unless(in_array($akun->peran, ['guru', 'admin'], true), 403);
        $id = $this->siswaId($request);
        $periode = $this->periode($request);
        $input = $request->validate(['isi' => ['present', 'nullable', 'string', 'max:5000'], 'versi' => ['nullable', 'integer', 'min:0']]);
        $kunci = $this->kunciCatatan($id, $periode);

        return DB::transaction(function () use ($akun, $id, $periode, $input, $kunci): JsonResponse {
            abort_unless(DB::table('pengguna')->where(['id' => $id, 'peran' => 'siswa'])->lockForUpdate()->first(['id']), 404);
            $this->izin($akun, $id, $periode);
            $catatan = DB::table('catatan_wali')->where($kunci)->lockForUpdate()->first(['isi', 'versi']);
            $versi = $input['versi'] ?? null;
            if (($catatan && ($versi === null || (int) $versi !== (int) $catatan->versi)) || (! $catatan && $versi !== null)) {
                return $this->json(['galat' => 'Catatan wali sudah berubah. Tinjau versi terbaru.', 'catatan' => $catatan], 409);
            }
            $hasil = ['isi' => $input['isi'] ?? '', 'versi' => $catatan ? $catatan->versi + 1 : 0];
            DB::table('catatan_wali')->updateOrInsert($kunci, $hasil + ['penulis_id' => $akun->id, 'diperbarui_at' => now()->utc()->toDateTimeString()]);

            return $this->json(['catatan' => $hasil]);
        });
    }

    /** Wali periode arsip dari rombel_wali_semester; semester aktif memakai wali rombel saat ini. */
    private function namaWali(object $kelas, object $periode): ?string
    {
        $aktif = DB::table('pengaturan')->where(['id' => 1, 'tahun_ajaran' => $periode->tahun_ajaran, 'semester' => $periode->semester])->exists();
        $arsip = $aktif ? null : DB::table('rombel_wali_semester')->where(['rombel_id' => $kelas->id, 'semester' => $periode->semester])->first();
        $wali = $arsip ? $arsip->wali_id : $kelas->wali_id;

        return ($arsip?->nama_wali) ?: ($wali ? DB::table('pengguna')->where('id', $wali)->value('nama') : null);
    }

    private function izin(Akun $akun, string $id, object $periode): void
    {
        if ($akun->peran === 'admin') {
            return;
        }
        if ($akun->peran === 'guru') {
            abort_unless($this->rombel($periode, $akun->id)->where('a.siswa_id', $id)->exists(), 403);

            return;
        }
        $anak = $akun->peran === 'ortu' ? DB::table('orang_tua_anak')->where('ortu_id', $akun->id)->pluck('siswa_id')->all() : [];
        abort_unless(Pengguna::dari($akun)->bolehLihatHasil($id, $anak), 403);
    }

    private function rombel(object $periode, ?string $wali = null): Builder
    {
        $query = DB::table('rombel_anggota as a')->join('rombel as r', 'r.id', '=', 'a.rombel_id')
            ->where(['a.tahun_ajaran' => $periode->tahun_ajaran, 'a.semester' => $periode->semester]);
        if ($wali !== null) {
            $aktif = DB::table('pengaturan')->where(['id' => 1, 'tahun_ajaran' => $periode->tahun_ajaran, 'semester' => $periode->semester])->exists();
            if ($aktif) {
                $query->where('r.wali_id', $wali);
            } else {
                $query->join('rombel_wali_semester as w', 'w.rombel_id', '=', 'r.id')->where(['w.semester' => $periode->semester, 'w.wali_id' => $wali]);
            }
        }

        return $query;
    }

    private function periode(Request $request): object
    {
        $data = $request->validate([
            'tahun' => ['required_with:semester', 'regex:/^[0-9]{4}\/[0-9]{4}$/'],
            'semester' => ['required_with:tahun', Rule::in(['Ganjil', 'Genap'])],
        ]);
        if (isset($data['tahun'], $data['semester'])) {
            return (object) ['tahun_ajaran' => $data['tahun'], 'semester' => $data['semester']];
        }

        return DB::table('pengaturan')->where('id', 1)->first(['tahun_ajaran', 'semester']) ?? abort(404, 'Belum ada semester aktif.');
    }

    private function siswaId(Request $request): string
    {
        return $request->validate(['siswa' => ['required', 'string', 'max:32']])['siswa'];
    }

    private function predikat(?int $nilai, int $kkm): ?string
    {
        if ($nilai === null) {
            return null;
        }
        $interval = (100 - $kkm) / 3;

        return match (true) {
            $nilai < $kkm => 'D',
            $nilai < $kkm + $interval => 'C',
            $nilai < $kkm + 2 * $interval => 'B',
            default => 'A',
        };
    }

    private function kunciCatatan(string $siswa, object $periode): array
    {
        return ['siswa_id' => $siswa, 'tahun_ajaran' => $periode->tahun_ajaran, 'semester' => $periode->semester];
    }

    private function json(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)->header('Cache-Control', 'no-store');
    }
}
