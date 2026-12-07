<?php

namespace App\Http\Controllers;

use App\Models\Akun;
use App\Models\Pengguna;
use App\Services\AlurTugas;
use App\Services\DataDasar;
use App\Services\PenyimpananLampiran;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\File;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;
use ZipArchive;

final class AlurTugasController extends Controller
{
    public const EKSTENSI = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png'];

    public function __construct(
        private readonly AlurTugas $alur,
        private readonly PenyimpananLampiran $penyimpanan,
    ) {}

    public function mapel(Request $request): JsonResponse
    {
        $akun = $request->user('elma');
        // Admin: semua periode beserta anggota, untuk kelola pengguna, rombel, dan mapel
        if ($request->boolean('semua') && Pengguna::dari($akun)->bolehLihatAkun()) {
            return $this->respons(['mapel' => (new DataDasar)->mapel()]);
        }
        $mapel = (new DataDasar)->mapel($this->mapelAktif($akun)->pluck('mapel.id')->all());
        // nama guru dan anggota agar halaman bisa menampilkan nama tanpa daftar akun lengkap (khusus admin)
        $orang = collect($mapel)->flatMap(fn (array $k): array => [$k['guru'], ...$k['members']])->filter()->unique()->values();
        $pengguna = DB::table('pengguna')->whereIn('id', $orang)->orderBy('nama')->get(['id', 'nama', 'peran'])
            ->map(fn (object $p): array => ['id' => $p->id, 'n' => $p->nama, 'r' => $p->peran]);

        return $this->respons(['mapel' => $mapel, 'pengguna' => $pengguna]);
    }

    public function tugas(Request $request): JsonResponse
    {
        $akun = $request->user('elma');
        // admin hanya membaca (halaman Laporan); jawaban per tugas lewat mapel/{id}/jawaban
        abort_unless(in_array($akun->peran, ['admin', 'guru', 'siswa'], true), 403);
        $daftar = DB::table('tugas')->join('mapel', 'mapel.id', '=', 'tugas.mapel_id')
            ->whereIn('tugas.mapel_id', $this->mapelAktif($akun)->select('mapel.id'))
            ->orderBy('tugas.tenggat')->orderBy('tugas.id')
            ->get(['tugas.*', 'mapel.mapel', 'mapel.nama_kelas']);
        $jawaban = $akun->peran === 'siswa'
            ? DB::table('jawaban')->where('siswa_id', $akun->id)->whereIn('tugas_id', $daftar->pluck('id'))->get()->keyBy('tugas_id')
            : collect();
        $komentar = $this->komentar($jawaban->pluck('id'));
        $jumlah = $akun->peran === 'guru'
            ? DB::table('jawaban')->whereIn('tugas_id', $daftar->pluck('id'))->groupBy('tugas_id')->selectRaw('tugas_id, count(*) as n')->pluck('n', 'tugas_id')
            : collect();

        return $this->respons([
            'tugas' => $daftar->map(function (object $tugas) use ($jawaban, $akun, $komentar, $jumlah): array {
                $hasil = $this->dataTugas($tugas);
                if ($akun->peran === 'guru') {
                    $hasil['jumlahJawaban'] = (int) $jumlah->get($tugas->id, 0);
                }
                if ($akun->peran === 'siswa') {
                    $isi = $jawaban->get($tugas->id);
                    $hasil['jawaban'] = $isi ? $this->dataJawaban($isi) + ['kom' => $komentar->get($isi->id, [])] : null;
                    $hasil['bolehKumpul'] = ! $isi || ($isi->nilai === null && now()->lessThanOrEqualTo(Carbon::parse($tugas->tenggat, 'UTC')));
                }

                return $hasil;
            }),
        ]);
    }

    public function buat(Request $request): JsonResponse
    {
        abort_unless($request->user('elma')->peran === 'guru', 403);
        $isian = $request->validate(['k' => ['required', 'string', 'max:32']] + $this->aturanTugas());
        $tugas = $this->alur->buat($request->user('elma'), $isian, $request->file('lampiran'));

        return $this->respons(['tugas' => $this->dataTugas($tugas)], 201);
    }

    /** Dikirim sebagai POST multipart dengan _method=PUT bila membawa lampiran baru. */
    public function ubah(Request $request, string $id): JsonResponse
    {
        abort_unless($request->user('elma')->peran === 'guru', 403);
        $isian = $request->validate(['versi' => ['required', 'integer', 'min:0']] + $this->aturanTugas());
        $tugas = $this->alur->ubah($request->user('elma'), $id, $isian, $request->file('lampiran'));

        return $this->respons(['tugas' => $this->dataTugas($tugas)]);
    }

    public function hapus(Request $request, string $id): Response
    {
        abort_unless($request->user('elma')->peran === 'guru', 403);
        $this->alur->hapus($request->user('elma'), $id);

        return response()->noContent();
    }

    public function jawaban(Request $request, string $id): JsonResponse
    {
        $tugas = $this->alur->tugas($id);
        abort_unless(Pengguna::dari($request->user('elma'))->bolehKelolaTugas($tugas->guru_id) && $this->alur->aktif($tugas), 403);
        $jawaban = DB::table('jawaban')->join('pengguna', 'pengguna.id', '=', 'jawaban.siswa_id')
            ->where('jawaban.tugas_id', $id)->orderBy('pengguna.nama')->get(['jawaban.*', 'pengguna.nama as siswa']);
        $belum = DB::table('mapel_anggota')->join('pengguna', 'pengguna.id', '=', 'mapel_anggota.siswa_id')
            ->where('mapel_anggota.mapel_id', $tugas->mapel_id)->whereNotIn('mapel_anggota.siswa_id', $jawaban->pluck('siswa_id'))
            ->orderBy('pengguna.nama')->get(['pengguna.id', 'pengguna.nama']);
        $komentar = $this->komentar($jawaban->pluck('id'));

        return $this->respons([
            'tugas' => $this->dataTugas($tugas),
            'jawaban' => $jawaban->map(fn (object $isi): array => $this->dataJawaban($isi) + [
                'namaSiswa' => $isi->siswa,
                'kom' => $komentar->get($isi->id, []),
            ]),
            'belum' => $belum,
        ]);
    }

    /** Ruang kelas guru: semua jawaban di tugas mapel yang diampu, untuk progres siswa dan antrean penilaian. */
    public function jawabanMapel(Request $request, string $id): JsonResponse
    {
        $mapel = DB::table('mapel')->where('id', $id)->first() ?? abort(404, 'Mata pelajaran tidak ditemukan.');
        $aktor = Pengguna::dari($request->user('elma'));
        abort_unless(($aktor->bolehKelolaTugas($mapel->guru_id) || $aktor->bolehLihatAkun()) && $this->alur->aktif($mapel), 403);
        $ringkas = $request->boolean('ringkas');
        $kolom = $ringkas ? ['id', 'tugas_id', 'siswa_id', 'dikumpulkan_at', 'terlambat', 'status', 'nilai', 'umpan_balik', 'versi'] : ['*'];
        $jawaban = DB::table('jawaban')->whereIn('tugas_id', DB::table('tugas')->where('mapel_id', $id)->select('id'))
            ->orderBy('dikumpulkan_at')->get($kolom);

        return $this->respons(['jawaban' => $jawaban->map(fn (object $isi): array => $this->dataJawaban($isi, $ringkas))]);
    }

    public function kumpul(Request $request, string $id): JsonResponse
    {
        abort_unless($request->user('elma')->peran === 'siswa', 403);
        $isian = $request->validate([
            'teks' => ['nullable', 'string', 'max:5000'],
            'tautan' => ['nullable', 'url:http,https', 'max:500'],
            'berkas' => ['nullable', File::types(self::EKSTENSI)->max(10240), 'extensions:'.implode(',', self::EKSTENSI)],
            'versi' => ['nullable', 'integer', 'min:0'],
        ]);
        $hasil = $this->alur->kumpul($request->user('elma'), $id, $isian, $request->file('berkas'));

        return $this->respons(['jawaban' => $this->dataJawaban($hasil['jawaban'])], $hasil['dibuat'] ? 201 : 200);
    }

    public function nilai(Request $request, string $id): JsonResponse
    {
        abort_unless($request->user('elma')->peran === 'guru', 403);
        $isian = $request->validate([
            'nilai' => ['required', 'integer', 'min:0'],
            'fb' => ['nullable', 'string', 'max:5000'],
            'versi' => ['required', 'integer', 'min:0'],
        ]);
        $hasil = $this->alur->beriNilai($request->user('elma'), $id, $isian);

        return $this->respons(['jawaban' => $this->dataJawaban($hasil)]);
    }

    /** Simpan semua [N5]: hanya baris yang terisi dan berubah dikirim frontend. */
    public function nilaiBanyak(Request $request, string $id): JsonResponse
    {
        abort_unless($request->user('elma')->peran === 'guru', 403);
        $isian = $request->validate([
            'nilai' => ['required', 'array', 'min:1', 'max:500'],
            'nilai.*.id' => ['required', 'string', 'max:32'],
            'nilai.*.nilai' => ['required', 'integer', 'min:0'],
            'nilai.*.fb' => ['nullable', 'string', 'max:5000'],
            'nilai.*.versi' => ['required', 'integer', 'min:0'],
        ], ['nilai.required' => 'Tidak ada nilai baru atau perubahan untuk disimpan.']);

        return $this->respons(['berubah' => $this->alur->beriNilaiBanyak($request->user('elma'), $id, $isian['nilai'])]);
    }

    public function komentarJawaban(Request $request, string $id): JsonResponse
    {
        $jawaban = $this->alur->jawaban($id);
        abort_unless($this->alur->bolehKomentar($request->user('elma'), $this->alur->tugas($jawaban->tugas_id), $jawaban), 403);

        return $this->respons(['kom' => $this->komentar(collect([$id]))->get($id, [])]);
    }

    public function tambahKomentar(Request $request, string $id): JsonResponse
    {
        $isian = $request->validate(['isi' => ['required', 'string', 'max:2000']], ['isi.required' => 'Tulis komentar lebih dulu.']);
        $this->alur->tambahKomentar($request->user('elma'), $id, trim($isian['isi']));

        return $this->respons(['kom' => $this->komentar(collect([$id]))->get($id, [])], 201);
    }

    /** Semua berkas jawaban satu tugas dalam satu ZIP, diberi nama siswa agar mudah diarsip. */
    public function berkasZip(Request $request, string $id): BinaryFileResponse
    {
        $tugas = $this->alur->tugas($id);
        abort_unless(Pengguna::dari($request->user('elma'))->bolehKelolaTugas($tugas->guru_id), 403);
        $berkas = [];
        $jawaban = DB::table('jawaban')->join('pengguna', 'pengguna.id', '=', 'jawaban.siswa_id')
            ->where('jawaban.tugas_id', $id)->whereNotNull('jawaban.berkas_path')->orderBy('pengguna.nama')
            ->get(['jawaban.berkas_path', 'jawaban.berkas_nama', 'pengguna.nama']);
        foreach ($jawaban as $isi) {
            $jalur = $this->penyimpanan->jalurLokal($isi->berkas_path);
            $nama = $this->namaBerkas("{$isi->nama} - {$isi->berkas_nama}");
            for ($i = 2; isset($berkas[$nama]); $i++) {
                $nama = $this->namaBerkas("{$isi->nama} ({$i}) - {$isi->berkas_nama}");
            }
            if ($jalur !== null) {
                $berkas[$nama] = $jalur;
            }
        }
        abort_if($berkas === [], 404, 'Belum ada berkas jawaban untuk tugas ini.');

        $zip = new ZipArchive;
        $lokasi = tempnam(sys_get_temp_dir(), 'elma-zip-');
        abort_unless($zip->open($lokasi, ZipArchive::OVERWRITE) === true, 500, 'Berkas ZIP gagal dibuat.');
        foreach ($berkas as $nama => $jalur) {
            $zip->addFile($jalur, $nama);
        }
        $zip->close();

        return response()->download($lokasi, $this->namaBerkas($tugas->judul.' - jawaban.zip'), ['X-Content-Type-Options' => 'nosniff'])
            ->deleteFileAfterSend();
    }

    public function riwayat(Request $request): JsonResponse
    {
        $akun = $request->user('elma');
        abort_unless(in_array($akun->peran, ['siswa', 'ortu'], true), 403);
        $aktor = Pengguna::dari($akun);
        $anak = $this->anak($akun);
        $isian = $request->validate(['anak' => ['nullable', 'string', 'max:32']]);
        $pilihan = $isian['anak'] ?? null;
        if ($pilihan !== null) {
            abort_unless($aktor->bolehLihatHasil($pilihan, $anak), 403);
        }
        $daftar = $pilihan ? [$pilihan] : ($akun->peran === 'siswa' ? [$akun->id] : $anak);
        $jawaban = DB::table('jawaban')->whereIn('siswa_id', $daftar)->get();
        // mapel yang diikuti (semua periode) atau yang tugasnya pernah dikumpulkan; anggota lain tidak dikirim
        $idMapel = DB::table('mapel_anggota')->whereIn('siswa_id', $daftar)->pluck('mapel_id')
            ->merge(DB::table('tugas')->whereIn('id', $jawaban->pluck('tugas_id'))->pluck('mapel_id'))->unique()->values()->all();
        $mapel = array_map(
            fn (array $k): array => ['members' => array_values(array_intersect($k['members'], $daftar))] + $k,
            (new DataDasar)->mapel($idMapel),
        );
        $tugas = DB::table('tugas')->join('mapel', 'mapel.id', '=', 'tugas.mapel_id')->whereIn('tugas.mapel_id', $idMapel)
            ->orderBy('tugas.tenggat')->orderBy('tugas.id')->get(['tugas.*', 'mapel.mapel', 'mapel.nama_kelas']);
        $pilihanAnak = $akun->peran === 'ortu' ? DB::table('pengguna')->whereIn('id', $anak)->orderBy('nama')->get(['id', 'nama']) : [];
        // daftar ringkas lama, dipakai halaman /integrasi (public/elma-integrasi.js)
        $ringkas = DB::table('jawaban')->join('tugas', 'tugas.id', '=', 'jawaban.tugas_id')
            ->join('mapel', 'mapel.id', '=', 'tugas.mapel_id')
            ->join('pengguna', 'pengguna.id', '=', 'jawaban.siswa_id')
            ->whereIn('jawaban.siswa_id', $daftar)
            ->orderByDesc('jawaban.dinilai_at')->orderByDesc('jawaban.dikumpulkan_at')
            ->get(['jawaban.*', 'tugas.judul', 'tugas.nilai_maks', 'mapel.mapel', 'mapel.semester', 'mapel.tahun_ajaran', 'pengguna.nama as siswa']);

        return $this->respons([
            'anak' => $pilihanAnak,
            'riwayat' => $ringkas->map(fn (object $isi): array => $this->dataJawaban($isi) + [
                'namaSiswa' => $isi->siswa,
                'judul' => $isi->judul,
                'max' => (int) $isi->nilai_maks,
                'mapel' => $isi->mapel,
                'tahun' => $isi->tahun_ajaran,
                'sem' => $isi->semester,
            ]),
            'mapel' => $mapel,
            'tugas' => $tugas->map(fn (object $t): array => $this->dataTugas($t)),
            'jawaban' => $jawaban->map(fn (object $isi): array => $this->dataJawaban($isi)),
        ]);
    }

    public function lampiran(Request $request, string $id): StreamedResponse
    {
        $akun = $request->user('elma');
        $tugas = $this->alur->tugas($id);
        $aktor = Pengguna::dari($akun);
        abort_unless($this->alur->aktif($tugas) && (
            $aktor->bolehKelolaTugas($tugas->guru_id) || $aktor->bolehKumpul($this->alur->anggota($tugas->mapel_id, $akun->id))
        ), 403);
        abort_unless($tugas->lampiran_path, 404, 'Lampiran tidak tersedia.');

        return $this->penyimpanan->unduh($tugas->lampiran_path, $tugas->lampiran_nama);
    }

    public function berkasJawaban(Request $request, string $id): StreamedResponse
    {
        $akun = $request->user('elma');
        $jawaban = $this->alur->jawaban($id);
        $tugas = $this->alur->tugas($jawaban->tugas_id);
        $aktor = Pengguna::dari($akun);
        abort_unless($aktor->bolehKelolaTugas($tugas->guru_id) || $aktor->bolehLihatHasil($jawaban->siswa_id, $this->anak($akun)), 403);
        abort_unless($jawaban->berkas_path, 404, 'Lampiran tidak tersedia.');

        return $this->penyimpanan->unduh($jawaban->berkas_path, $jawaban->berkas_nama);
    }

    private function mapelAktif(Akun $akun): Builder
    {
        abort_unless(in_array($akun->peran, ['admin', 'guru', 'siswa'], true), 403);
        $query = DB::table('mapel')->join('pengaturan', function ($join): void {
            $join->on('pengaturan.tahun_ajaran', '=', 'mapel.tahun_ajaran')
                ->on('pengaturan.semester', '=', 'mapel.semester')->where('pengaturan.id', 1);
        });

        return match ($akun->peran) {
            'guru' => $query->where('mapel.guru_id', $akun->id),
            'siswa' => $query->whereIn('mapel.id', DB::table('mapel_anggota')->where('siswa_id', $akun->id)->select('mapel_id')),
            default => $query,
        };
    }

    /** @return list<string> */
    private function anak(Akun $akun): array
    {
        return $akun->peran === 'ortu' ? DB::table('orang_tua_anak')->where('ortu_id', $akun->id)->pluck('siswa_id')->all() : [];
    }

    /** @return array<string, mixed> */
    private function aturanTugas(): array
    {
        return [
            'judul' => ['required', 'string', 'max:150'],
            'desk' => ['required', 'string', 'max:5000'],
            'tenggat' => ['required', 'date', 'regex:/(?:Z|[+-][0-9]{2}:[0-9]{2})$/'],
            'max' => ['required', 'integer', 'between:1,100'],
            'lampiran' => ['nullable', File::types(self::EKSTENSI)->max(10240), 'extensions:'.implode(',', self::EKSTENSI)],
        ];
    }

    /**
     * Komentar privat per jawaban, bentuk frontend `kom[] {dari, isi, t}`.
     *
     * @param  Collection<int, string>  $jawabanId
     * @return Collection<string, list<array{dari: ?string, isi: string, t: string}>>
     */
    private function komentar(Collection $jawabanId): Collection
    {
        return DB::table('komentar_jawaban')->whereIn('jawaban_id', $jawabanId)->orderBy('dibuat_at')->orderBy('id')->get()
            ->groupBy('jawaban_id')
            ->map(fn (Collection $daftar): array => $daftar->map(fn (object $k): array => [
                'dari' => $k->penulis_id,
                'isi' => $k->isi,
                't' => Carbon::parse($k->dibuat_at, 'UTC')->toIso8601String(),
            ])->all());
    }

    /** Nama berkas aman untuk ZIP dan unduhan (tanpa / \\ : * ? " < > |). */
    private function namaBerkas(string $nama): string
    {
        return preg_replace('/[\\\\\/:*?"<>|\x00-\x1f]+/', '_', $nama) ?? 'berkas';
    }

    private function dataTugas(object $tugas): array
    {
        return [
            'id' => $tugas->id,
            'k' => $tugas->mapel_id,
            'mapel' => $tugas->mapel,
            'kelas' => $tugas->nama_kelas,
            'judul' => $tugas->judul,
            'desk' => $tugas->deskripsi,
            'tenggat' => Carbon::parse($tugas->tenggat, 'UTC')->toIso8601String(),
            'max' => (int) $tugas->nilai_maks,
            'file' => $tugas->lampiran_nama,
            'lampiranTersedia' => (bool) $tugas->lampiran_path,
            'versi' => (int) $tugas->versi,
        ];
    }

    private function dataJawaban(object $jawaban, bool $ringkas = false): array
    {
        return [
            'id' => $jawaban->id,
            't' => $jawaban->tugas_id,
            's' => $jawaban->siswa_id,
            'waktu' => Carbon::parse($jawaban->dikumpulkan_at, 'UTC')->toIso8601String(),
            'terlambat' => (bool) $jawaban->terlambat,
            'st' => $jawaban->status,
            'nilai' => $jawaban->nilai === null ? null : (int) $jawaban->nilai,
            'fb' => $jawaban->umpan_balik,
            'versi' => (int) $jawaban->versi,
        ] + ($ringkas ? [] : [
            'teks' => $jawaban->teks,
            'tautan' => $jawaban->tautan,
            'file' => $jawaban->berkas_nama,
            'berkasTersedia' => (bool) $jawaban->berkas_path,
        ]);
    }

    private function respons(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)->header('Cache-Control', 'no-store');
    }
}
