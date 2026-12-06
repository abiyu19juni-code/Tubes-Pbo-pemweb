<?php

namespace App\Http\Controllers;

use App\Models\Akun;
use App\Models\Pengguna;
use App\Services\AlurTugas;
use App\Services\PenyimpananLampiran;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\File;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class AlurTugasController extends Controller
{
    private const EKSTENSI = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png'];

    public function __construct(
        private readonly AlurTugas $alur,
        private readonly PenyimpananLampiran $penyimpanan,
    ) {}

    public function pengguna(Request $request): JsonResponse
    {
        abort_unless(Pengguna::dari($request->user('elma'))->bolehLihatAkun(), 403);
        $daftar = DB::table('pengguna')->orderBy('nama')->get(['id', 'nama as n', 'username as u', 'peran as r']);

        return $this->respons(['pengguna' => $daftar]);
    }

    public function mapel(Request $request): JsonResponse
    {
        $akun = $request->user('elma');
        $daftar = $this->mapelAktif($akun)->orderBy('mapel.mapel')->get(['mapel.id', 'mapel.mapel', 'mapel.nama_kelas as nama']);

        return $this->respons(['mapel' => $daftar]);
    }

    public function tugas(Request $request): JsonResponse
    {
        $akun = $request->user('elma');
        abort_unless(in_array($akun->peran, ['guru', 'siswa'], true), 403);
        $daftar = DB::table('tugas')->join('mapel', 'mapel.id', '=', 'tugas.mapel_id')
            ->whereIn('tugas.mapel_id', $this->mapelAktif($akun)->select('mapel.id'))
            ->orderBy('tugas.tenggat')->orderBy('tugas.id')
            ->get(['tugas.*', 'mapel.mapel', 'mapel.nama_kelas']);
        $jawaban = $akun->peran === 'siswa'
            ? DB::table('jawaban')->where('siswa_id', $akun->id)->whereIn('tugas_id', $daftar->pluck('id'))->get()->keyBy('tugas_id')
            : collect();

        return $this->respons([
            'tugas' => $daftar->map(function (object $tugas) use ($jawaban, $akun): array {
                $hasil = $this->dataTugas($tugas);
                if ($akun->peran === 'siswa') {
                    $isi = $jawaban->get($tugas->id);
                    $hasil['jawaban'] = $isi ? $this->dataJawaban($isi) : null;
                    $hasil['bolehKumpul'] = ! $isi || ($isi->nilai === null && now()->lessThanOrEqualTo(Carbon::parse($tugas->tenggat, 'UTC')));
                }

                return $hasil;
            }),
        ]);
    }

    public function buat(Request $request): JsonResponse
    {
        abort_unless($request->user('elma')->peran === 'guru', 403);
        $isian = $request->validate([
            'k' => ['required', 'string', 'max:32'],
            'judul' => ['required', 'string', 'max:150'],
            'desk' => ['required', 'string', 'max:5000'],
            'tenggat' => ['required', 'date', 'regex:/(?:Z|[+-][0-9]{2}:[0-9]{2})$/'],
            'max' => ['required', 'integer', 'between:1,100'],
            'lampiran' => ['nullable', File::types(self::EKSTENSI)->max(10240), 'extensions:'.implode(',', self::EKSTENSI)],
        ]);
        $tugas = $this->alur->buat($request->user('elma'), $isian, $request->file('lampiran'));

        return $this->respons(['tugas' => $this->dataTugas($tugas)], 201);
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

        return $this->respons([
            'tugas' => $this->dataTugas($tugas),
            'jawaban' => $jawaban->map(fn (object $isi): array => $this->dataJawaban($isi) + ['namaSiswa' => $isi->siswa]),
            'belum' => $belum,
        ]);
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
        $hasil = DB::table('jawaban')->join('tugas', 'tugas.id', '=', 'jawaban.tugas_id')
            ->join('mapel', 'mapel.id', '=', 'tugas.mapel_id')
            ->join('pengguna', 'pengguna.id', '=', 'jawaban.siswa_id')
            ->whereIn('jawaban.siswa_id', $daftar)
            ->orderByDesc('jawaban.dinilai_at')->orderByDesc('jawaban.dikumpulkan_at')
            ->get(['jawaban.*', 'tugas.judul', 'tugas.nilai_maks', 'mapel.mapel', 'mapel.semester', 'mapel.tahun_ajaran', 'pengguna.nama as siswa']);
        $pilihanAnak = $akun->peran === 'ortu' ? DB::table('pengguna')->whereIn('id', $anak)->orderBy('nama')->get(['id', 'nama']) : [];

        return $this->respons([
            'anak' => $pilihanAnak,
            'riwayat' => $hasil->map(fn (object $isi): array => $this->dataJawaban($isi) + [
                'namaSiswa' => $isi->siswa,
                'judul' => $isi->judul,
                'max' => (int) $isi->nilai_maks,
                'mapel' => $isi->mapel,
                'tahun' => $isi->tahun_ajaran,
                'sem' => $isi->semester,
            ]),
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

    private function dataJawaban(object $jawaban): array
    {
        return [
            'id' => $jawaban->id,
            't' => $jawaban->tugas_id,
            's' => $jawaban->siswa_id,
            'teks' => $jawaban->teks,
            'tautan' => $jawaban->tautan,
            'file' => $jawaban->berkas_nama,
            'berkasTersedia' => (bool) $jawaban->berkas_path,
            'waktu' => Carbon::parse($jawaban->dikumpulkan_at, 'UTC')->toIso8601String(),
            'terlambat' => (bool) $jawaban->terlambat,
            'st' => $jawaban->status,
            'nilai' => $jawaban->nilai === null ? null : (int) $jawaban->nilai,
            'fb' => $jawaban->umpan_balik,
            'versi' => (int) $jawaban->versi,
        ];
    }

    private function respons(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)->header('Cache-Control', 'no-store');
    }
}
