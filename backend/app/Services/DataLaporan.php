<?php

namespace App\Services;

use App\Models\Pengguna;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class DataLaporan
{
    public function __construct(private readonly DataDasar $dasar, private readonly AlurKuis $alurKuis) {}

    /**
     * @param  array{tahun: string, sem: string}|null  $periode
     * @return array<string, mixed>
     */
    public function lihat(Pengguna $aktor, ?array $periode): array
    {
        $siswa = $aktor->siswaLaporan();
        $lingkup = $this->lingkupMapel($aktor, $siswa);
        $aktif = $this->dasar->semesterAktif();
        $pilihan = (clone $lingkup)->distinct()->orderByDesc('mapel.tahun_ajaran')->orderByDesc('mapel.semester')
            ->get(['mapel.tahun_ajaran', 'mapel.semester'])
            ->map(fn (object $p): array => ['tahun' => $p->tahun_ajaran, 'sem' => $p->semester])
            ->prepend($aktif)->filter()->unique(fn (array $p): string => $p['tahun'].'|'.$p['sem'])->values();
        if (! $periode || ! $pilihan->containsStrict($periode)) {
            $periode = $aktif ?? $pilihan->first();
        }
        $idMapel = $periode ? (clone $lingkup)->where([
            'mapel.tahun_ajaran' => $periode['tahun'], 'mapel.semester' => $periode['sem'],
        ])->pluck('mapel.id')->all() : [];
        $mapel = $this->dasar->mapel($idMapel);
        if ($siswa !== null) {
            $mapel = array_map(fn (array $k): array => ['members' => array_values(array_intersect($k['members'], $siswa))] + $k, $mapel);
        }

        $tugas = DB::table('tugas')->whereIn('mapel_id', $idMapel)
            ->when($siswa !== null, fn (Builder $q) => $q->where(function (Builder $terlihat) use ($siswa): void {
                $terlihat->whereIn('mapel_id', DB::table('mapel_anggota')->whereIn('siswa_id', $siswa)->select('mapel_id'))
                    ->orWhereIn('id', DB::table('jawaban')->whereIn('siswa_id', $siswa)->select('tugas_id'));
            }))
            ->orderBy('tenggat')->orderBy('id')
            ->get(['id', 'mapel_id', 'judul', 'tenggat', 'nilai_maks']);
        $jawaban = $this->batasiSiswa(DB::table('jawaban')->whereIn('tugas_id', $tugas->pluck('id')), $siswa)
            ->get(['tugas_id', 'siswa_id', 'status', 'terlambat', 'nilai', 'umpan_balik']);
        [$kuis, $percobaan] = $this->kuis($idMapel, $siswa);
        $orang = collect($mapel)->flatMap(fn (array $k): array => $k['members'])
            ->merge($jawaban->pluck('siswa_id'))->merge($percobaan->pluck('siswa_id'))->merge($siswa ?? [])->unique();

        return [
            'periode' => $periode, 'pilihan' => $pilihan, 'mapel' => $mapel,
            'pengguna' => DB::table('pengguna')->whereIn('id', $orang)->orderBy('nama')->get(['id', 'nama', 'peran'])
                ->map(fn (object $p): array => ['id' => $p->id, 'n' => $p->nama, 'r' => $p->peran]),
            'tugas' => $tugas->map(fn (object $t): array => [
                'id' => $t->id, 'k' => $t->mapel_id, 'judul' => $t->judul, 'max' => (int) $t->nilai_maks,
                'tenggat' => Carbon::parse($t->tenggat, 'UTC')->toIso8601String(),
            ]),
            'jawaban' => $jawaban->map(fn (object $x): array => [
                't' => $x->tugas_id, 's' => $x->siswa_id, 'st' => $x->status, 'terlambat' => (bool) $x->terlambat,
                'nilai' => $x->nilai === null ? null : (int) $x->nilai, 'fb' => $x->umpan_balik,
            ]),
            'materi' => $this->materi($idMapel, $siswa),
            'kuis' => $kuis->map(fn (object $q): array => [
                'id' => $q->id, 'k' => $q->mapel_id, 'tutup' => Carbon::parse($q->ditutup, 'UTC')->toIso8601String(),
                'tampilkanNilai' => (bool) $q->tampilkan_nilai,
            ] + ($siswa === null ? ['judul' => $q->judul] : [])),
            'percobaan' => $percobaan->map(fn (object $j): array => [
                'q' => $j->kuis_id, 's' => $j->siswa_id, 'selesai' => Carbon::parse($j->selesai_at, 'UTC')->toIso8601String(),
                'skor' => $j->skor === null ? null : (int) $j->skor,
            ]),
        ];
    }

    /** @param list<string>|null $siswa */
    private function lingkupMapel(Pengguna $aktor, ?array $siswa): Builder
    {
        $mapel = DB::table('mapel');
        if ($siswa === null) {
            return $aktor->batasiMapel($mapel);
        }

        return $mapel->where(function (Builder $q) use ($aktor, $siswa): void {
            $aktor->batasiMapel($q);
            $q->orWhereIn('mapel.id', DB::table('tugas')->join('jawaban', 'jawaban.tugas_id', '=', 'tugas.id')
                ->whereIn('jawaban.siswa_id', $siswa)->select('tugas.mapel_id'));
            $q->orWhereIn('mapel.id', DB::table('kuis')->join('kuis_percobaan', 'kuis_percobaan.kuis_id', '=', 'kuis.id')
                ->whereIn('kuis_percobaan.siswa_id', $siswa)->whereNotNull('kuis_percobaan.selesai_at')->select('kuis.mapel_id'));
        });
    }

    /** @param list<string>|null $siswa */
    private function batasiSiswa(Builder $query, ?array $siswa): Builder
    {
        return $siswa === null ? $query : $query->whereIn('siswa_id', $siswa);
    }

    /**
     * @param  list<string>  $idMapel
     * @param  list<string>|null  $siswa
     * @return array{Collection, Collection}
     */
    private function kuis(array $idMapel, ?array $siswa): array
    {
        $kuis = DB::table('kuis')->whereIn('mapel_id', $idMapel)->get(['id', 'mapel_id', 'judul', 'ditutup', 'tampilkan_nilai']);
        $percobaan = $this->batasiSiswa(DB::table('kuis_percobaan')->whereIn('kuis_id', $kuis->pluck('id')), $siswa);
        (clone $percobaan)->whereNull('selesai_at')->distinct()->pluck('siswa_id')
            ->each(fn (string $id) => $this->alurKuis->finalisasiLewatWaktu($id));
        $skor = $siswa === null ? 'skor' : DB::raw('CASE WHEN kuis.tampilkan_nilai = 1 THEN skor ELSE NULL END AS skor');
        $selesai = $percobaan->join('kuis', 'kuis.id', '=', 'kuis_percobaan.kuis_id')
            ->whereNotNull('selesai_at')->get(['kuis_id', 'siswa_id', 'selesai_at', $skor]);

        return [$kuis, $selesai];
    }

    /**
     * @param  list<string>  $idMapel
     * @param  list<string>|null  $siswa
     * @return Collection<int, array{k: string, done: list<string>, judul?: string}>
     */
    private function materi(array $idMapel, ?array $siswa): Collection
    {
        $materi = DB::table('materi')->whereIn('mapel_id', $idMapel)->get(['id', 'mapel_id', 'judul']);
        $progres = $this->batasiSiswa(DB::table('materi_progres')->whereIn('materi_id', $materi->pluck('id')), $siswa)
            ->whereNotNull('selesai_at')->get(['materi_id', 'siswa_id'])->groupBy('materi_id');

        return $materi->map(fn (object $m): array => [
            'k' => $m->mapel_id, 'done' => $progres->get($m->id)?->pluck('siswa_id')->all() ?? [],
        ] + ($siswa === null ? ['judul' => $m->judul] : []));
    }
}
