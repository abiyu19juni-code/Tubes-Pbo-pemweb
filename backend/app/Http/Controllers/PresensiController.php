<?php

namespace App\Http\Controllers;

use App\Models\Akun;
use App\Models\Pengguna;
use App\Services\AlurTugas;
use App\Services\DataDasar;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class PresensiController
{
    public function __construct(private readonly AlurTugas $kelas) {}

    /**
     * Data halaman Presensi dalam bentuk koleksi frontend (db.presensi). Guru: semua pertemuan mapel aktif yang diampu,
     * nama siswa, dan orang tua (untuk rekap WhatsApp). Siswa/orang tua: mapel semua periode yang diikuti atau pernah
     * tercatat, dengan status dirinya/anaknya saja.
     */
    public function daftar(Request $request): JsonResponse
    {
        $akun = $request->user();
        abort_unless(in_array($akun->peran, ['guru', 'siswa', 'ortu'], true), 403);
        $guru = $akun->peran === 'guru';
        $siswa = $akun->peran === 'siswa' ? [$akun->id] : $this->anak($akun)->all();
        $periode = DB::table('pengaturan')->where('id', 1)->first();
        $mapelId = $guru
            ? DB::table('mapel')->where(['guru_id' => $akun->id, 'tahun_ajaran' => $periode?->tahun_ajaran, 'semester' => $periode?->semester])->pluck('id')
            : DB::table('mapel_anggota')->whereIn('siswa_id', $siswa)->pluck('mapel_id')->merge(
                DB::table('presensi_siswa')->join('presensi_pertemuan as p', 'p.id', '=', 'pertemuan_id')->whereIn('siswa_id', $siswa)->pluck('p.mapel_id')
            )->unique();
        $mapel = collect((new DataDasar)->mapel($mapelId->values()->all()));
        if (! $guru) {
            $mapel = $mapel->map(fn (array $k): array => ['members' => array_values(array_intersect($k['members'], $siswa))] + $k);
        }
        $pertemuan = DB::table('presensi_pertemuan')->whereIn('mapel_id', $mapelId)->orderBy('tanggal')->orderBy('jam_mulai')->get();
        $catatan = DB::table('presensi_siswa')->whereIn('pertemuan_id', $pertemuan->pluck('id'))
            ->when(! $guru, fn ($q) => $q->whereIn('siswa_id', $siswa))->get();
        $perPertemuan = $catatan->groupBy('pertemuan_id');

        $orang = $mapel->pluck('guru')->merge($mapel->pluck('members')->flatten())->merge($catatan->pluck('siswa_id'))->merge($siswa)->filter()->unique();
        $ortu = $guru ? DB::table('orang_tua_anak')->whereIn('siswa_id', $orang)->get()->groupBy('ortu_id') : collect();
        $pengguna = DB::table('pengguna')->whereIn('id', $orang->merge($ortu->keys()))->orderBy('nama')->get(['id', 'nama', 'peran', 'nis_nip', 'hp'])
            ->map(fn (object $p): array => array_filter([
                'id' => $p->id, 'n' => $p->nama, 'r' => $p->peran,
                'nis' => $p->peran === 'siswa' ? $p->nis_nip : null,
                'hp' => $p->peran === 'ortu' ? $p->hp : null,
                'anak' => $p->peran === 'ortu' ? $ortu->get($p->id)?->pluck('siswa_id')->all() : null,
            ], fn (mixed $v): bool => $v !== null));

        return response()->json([
            'mapel' => $mapel->values(),
            'pengguna' => $pengguna,
            'presensi' => $pertemuan->map(function (object $p) use ($perPertemuan): array {
                $baris = $perPertemuan->get($p->id, collect());

                return [
                    'id' => $p->id, 'k' => $p->mapel_id, 'slot' => $p->jadwal_id ?? $p->slot_asal,
                    'jam' => $p->jam_mulai ? ['mulai' => substr($p->jam_mulai, 0, 5), 'selesai' => substr($p->jam_selesai, 0, 5)] : null,
                    'tgl' => substr((string) $p->tanggal, 0, 10), 'topik' => $p->topik ?? '', 'versi' => (int) $p->versi,
                    'data' => (object) $baris->pluck('status', 'siswa_id')->all(),
                    'ket' => (object) $baris->whereNotNull('keterangan')->pluck('keterangan', 'siswa_id')->all(),
                ];
            }),
        ])->header('Cache-Control', 'no-store');
    }

    public function agenda(Request $request): JsonResponse
    {
        $akun = $request->user();
        abort_unless($akun->peran === 'guru', 403);
        $periode = DB::table('pengaturan')->where('id', 1)->first();
        $mapel = DB::table('mapel')->where('guru_id', $akun->id)
            ->where('tahun_ajaran', $periode?->tahun_ajaran)->where('semester', $periode?->semester)
            ->orderBy('nama_kelas')->orderBy('mapel')->get(['id', 'mapel', 'nama_kelas']);
        $jadwal = DB::table('jadwal')->whereIn('mapel_id', $mapel->pluck('id'))->orderBy('hari')->orderBy('mulai')->get();
        $riwayat = DB::table('presensi_pertemuan')->whereIn('mapel_id', $mapel->pluck('id'))->distinct()->pluck('mapel_id');

        return response()->json(['tgl' => now('Asia/Jakarta')->toDateString(), 'mapel' => $mapel, 'jadwal' => $jadwal, 'riwayat' => $riwayat]);
    }

    public function mapel(Request $request, string $id): JsonResponse
    {
        $this->mapelGuru($request->user(), $id);
        $anggota = DB::table('mapel_anggota')->join('pengguna', 'pengguna.id', '=', 'mapel_anggota.siswa_id')
            ->where('mapel_id', $id)->orderBy('pengguna.nama')->get(['pengguna.id', 'pengguna.nama']);
        $sesi = DB::table('presensi_pertemuan')->where('mapel_id', $id)->orderByDesc('tanggal')->orderBy('jam_mulai')->get();
        $roster = DB::table('presensi_siswa')->join('pengguna', 'pengguna.id', '=', 'presensi_siswa.siswa_id')
            ->whereIn('pertemuan_id', $sesi->pluck('id'))->orderBy('pengguna.nama')->get([
                'pertemuan_id', 'siswa_id as id', 'nama', 'status', 'keterangan',
            ])->groupBy('pertemuan_id');

        return response()->json(['anggota' => $anggota, 'pertemuan' => $sesi->map(function (object $s) use ($roster): object {
            $s->siswa = $roster->get($s->id, []);

            return $s;
        })]);
    }

    public function siswa(Request $request, string $id): JsonResponse
    {
        $akun = $request->user();
        abort_unless(Pengguna::dari($akun)->bolehLihatHasil($id, $this->anak($akun)->all()), 403);
        $rekam = DB::table('presensi_siswa as catatan')->where('catatan.siswa_id', $id)
            ->join('presensi_pertemuan as p', 'p.id', '=', 'catatan.pertemuan_id')->join('mapel as m', 'm.id', '=', 'p.mapel_id')
            ->select('p.id', 'p.tanggal', 'p.topik', 'p.jam_mulai', 'p.jam_selesai', 'm.mapel', 'm.nama_kelas', 'm.semester',
                'm.tahun_ajaran', 'catatan.status', 'catatan.keterangan')
            ->orderByDesc('p.tanggal')->orderByDesc('p.jam_mulai')->get();

        return response()->json(['pertemuan' => $rekam, 'rekap' => self::ringkasan($rekam)]);
    }

    public function simpan(Request $request): JsonResponse
    {
        $data = $request->validate([
            'k' => ['required', 'string', 'max:32'], 'tgl' => ['required', 'date_format:Y-m-d'],
            'jadwal' => ['required_without:pertemuan', 'prohibits:pertemuan', 'nullable', 'string', 'max:32'],
            'pertemuan' => ['required_without:jadwal', 'nullable', 'string', 'max:32'],
            'topik' => ['nullable', 'string', 'max:200'], 'versi' => ['nullable', 'integer', 'min:0'],
            'data' => ['present', 'array'], 'data.*' => ['required', Rule::in(['H', 'I', 'S', 'A'])],
            'ket' => ['sometimes', 'array'], 'ket.*' => ['nullable', 'string', 'max:255'],
        ]);
        $akun = $request->user();

        return DB::transaction(function () use ($akun, $data): JsonResponse {
            $mapel = $this->mapelGuru($akun, $data['k'], true);
            $jadwal = null;
            if (isset($data['pertemuan'])) {
                $sesi = DB::table('presensi_pertemuan')->where(['id' => $data['pertemuan'], 'mapel_id' => $mapel->id])
                    ->lockForUpdate()->first() ?? abort(404, 'Pertemuan tidak ditemukan.');
                abort_unless($data['tgl'] === $sesi->tanggal, 422, 'Tanggal pertemuan yang tersimpan tidak bisa diubah.');
            } else {
                $jadwal = DB::table('jadwal')->where(['id' => $data['jadwal'], 'mapel_id' => $mapel->id])
                    ->lockForUpdate()->first() ?? abort(404, 'Jadwal tidak ditemukan. Pilih pertemuan dari riwayat bila sudah tercatat.');
                $hasil = $this->cariSesi($jadwal, $data['tgl']);
                if ($hasil->count() > 1) {
                    return response()->json(['kode' => 'sesi_ambigu', 'galat' => 'Ada beberapa pertemuan yang cocok. Pilih sesi di riwayat.', 'pertemuan' => $hasil->pluck('id')], 409);
                }
                $sesi = $hasil->first();
            }

            $versi = $data['versi'] ?? null;
            if (($sesi && ($versi === null || (int) $versi !== (int) $sesi->versi)) || (! $sesi && $versi !== null)) {
                return response()->json(['galat' => 'Presensi sudah berubah. Tinjau catatan terbaru sebelum menyimpan.', 'pertemuan' => $sesi], 409);
            }

            $roster = $sesi
                ? DB::table('presensi_siswa')->where('pertemuan_id', $sesi->id)->get()->keyBy('siswa_id')
                : DB::table('mapel_anggota')->where('mapel_id', $mapel->id)->get()->keyBy('siswa_id');
            $siswaTakDikenal = array_diff([...array_keys($data['data']), ...array_keys($data['ket'] ?? [])], $roster->keys()->all());
            if ($roster->isEmpty() || $siswaTakDikenal !== []) {
                throw ValidationException::withMessages(['data' => 'Periksa kembali daftar siswa pada pertemuan ini.']);
            }

            $id = $sesi?->id ?? bin2hex(random_bytes(16));
            $versi = $sesi ? $sesi->versi + 1 : 0;
            if ($sesi) {
                DB::table('presensi_pertemuan')->where('id', $id)->update([
                    'jadwal_id' => $jadwal?->id ?? $sesi->jadwal_id, 'slot_asal' => $sesi->slot_asal ?? $jadwal?->id,
                    'jam_mulai' => $sesi->jam_mulai ?? $jadwal?->mulai, 'jam_selesai' => $sesi->jam_selesai ?? $jadwal?->selesai,
                    'topik' => $data['topik'] ?? null, 'versi' => $versi,
                ]);
            } else {
                DB::table('presensi_pertemuan')->insert([
                    'id' => $id, 'mapel_id' => $mapel->id, 'jadwal_id' => $jadwal->id, 'slot_asal' => $jadwal->id,
                    'tanggal' => $data['tgl'], 'jam_mulai' => $jadwal->mulai, 'jam_selesai' => $jadwal->selesai,
                    'topik' => $data['topik'] ?? null,
                ]);
            }

            $baris = [];
            $alpa = [];
            foreach ($roster as $siswa => $lama) {
                $status = $data['data'][$siswa] ?? $lama->status ?? 'H';
                $ket = $data['ket'] ?? [];
                $baris[] = [
                    'pertemuan_id' => $id, 'siswa_id' => $siswa, 'status' => $status,
                    'keterangan' => array_key_exists($siswa, $ket) ? $ket[$siswa] : ($lama->keterangan ?? null),
                ];
                if ($status === 'A' && ($lama->status ?? null) !== 'A') {
                    $alpa[] = $siswa;
                }
            }
            foreach (array_chunk($baris, 200) as $bagian) {
                DB::table('presensi_siswa')->upsert($bagian, ['pertemuan_id', 'siswa_id'], ['status', 'keterangan']);
            }
            $this->notifikasiAlpa($id, $mapel, $alpa);

            return response()->json(['id' => $id, 'versi' => $versi], $sesi ? 200 : 201);
        });
    }

    public function hapus(Request $request, string $id): Response
    {
        $versi = (int) $request->validate(['versi' => ['required', 'integer', 'min:0']])['versi'];
        DB::transaction(function () use ($request, $id, $versi): void {
            $pertemuan = DB::table('presensi_pertemuan')->where('id', $id)->first() ?? abort(404);
            $this->mapelGuru($request->user(), $pertemuan->mapel_id, true);
            $sesi = DB::table('presensi_pertemuan')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            abort_unless((int) $sesi->versi === $versi, 409, 'Presensi sudah berubah. Tinjau catatan terbaru.');
            DB::table('notifikasi')->where('pertemuan_id', $id)->delete();
            DB::table('presensi_pertemuan')->where('id', $id)->delete();
        });

        return response()->noContent();
    }

    public static function ringkasan(Collection $rekam): array
    {
        $jumlah = $rekam->countBy('status');
        $hadir = $jumlah->get('H', 0);

        return [
            'hadir' => $hadir, 'izin' => $jumlah->get('I', 0), 'sakit' => $jumlah->get('S', 0),
            'alpa' => $jumlah->get('A', 0), 'total' => $rekam->count(),
            'persen' => $rekam->isEmpty() ? null : (int) round(100 * $hadir / $rekam->count()),
        ];
    }

    private function mapelGuru(Akun $akun, string $id, bool $kunci = false): object
    {
        abort_unless($akun->peran === 'guru', 403);
        $query = DB::table('mapel')->where('id', $id);
        $mapel = ($kunci ? $query->lockForUpdate() : $query)->first() ?? abort(404, 'Mata pelajaran tidak ditemukan.');
        abort_unless(Pengguna::dari($akun)->bolehKelolaTugas($mapel->guru_id) && $this->kelas->aktif($mapel), 403);

        return $mapel;
    }

    private function cariSesi(object $jadwal, string $tanggal): Collection
    {
        $query = DB::table('presensi_pertemuan')->where(['mapel_id' => $jadwal->mapel_id, 'tanggal' => $tanggal]);
        $langsung = (clone $query)->where('jadwal_id', $jadwal->id)->lockForUpdate()->get();
        if ($langsung->isNotEmpty()) {
            return $langsung;
        }
        $tanggalWib = Carbon::parse($tanggal, 'Asia/Jakarta');
        if ($tanggal > now('Asia/Jakarta')->toDateString() || $tanggalWib->isoWeekday() !== (int) $jadwal->hari) {
            throw ValidationException::withMessages(['tgl' => 'Pilih tanggal sesuai hari jadwal dan paling lambat hari ini.']);
        }
        $riwayat = (clone $query)->whereNull('jadwal_id')->whereNotNull('slot_asal')
            ->where(['jam_mulai' => $jadwal->mulai, 'jam_selesai' => $jadwal->selesai])->lockForUpdate()->get();
        if ($riwayat->isNotEmpty()) {
            return $riwayat;
        }
        $pertama = DB::table('jadwal')->where(['mapel_id' => $jadwal->mapel_id, 'hari' => $jadwal->hari])
            ->orderBy('mulai')->orderBy('id')->value('id');

        return $pertama === $jadwal->id ? $query->whereNull('slot_asal')->whereNull('jadwal_id')->lockForUpdate()->get() : collect();
    }

    private function anak(Akun $akun): Collection
    {
        return $akun->peran === 'ortu' ? DB::table('orang_tua_anak')->where('ortu_id', $akun->id)->pluck('siswa_id') : collect();
    }

    private function notifikasiAlpa(string $sesi, object $mapel, array $alpa): void
    {
        if ($alpa === []) {
            return;
        }
        $terkirim = DB::table('notifikasi')->where('pertemuan_id', $sesi)->get(['penerima_id', 'anak_id'])
            ->mapWithKeys(fn (object $n): array => [$n->penerima_id.'|'.$n->anak_id => true]);
        $penerima = DB::table('orang_tua_anak')->whereIn('siswa_id', $alpa)->join('pengguna', 'pengguna.id', '=', 'siswa_id')
            ->get(['ortu_id', 'siswa_id', 'nama']);
        $pesan = $penerima->reject(fn (object $p): bool => $terkirim->has($p->ortu_id.'|'.$p->siswa_id))->map(fn (object $p): array => [
            'id' => bin2hex(random_bytes(16)), 'penerima_id' => $p->ortu_id, 'anak_id' => $p->siswa_id,
            'mapel_id' => $mapel->id, 'pertemuan_id' => $sesi, 'tujuan' => 'presensi',
            'pesan' => $p->nama.' tercatat alpa pada '.$mapel->mapel.'.',
        ]);
        foreach ($pesan->chunk(100) as $bagian) {
            DB::table('notifikasi')->insert($bagian->all());
        }
    }
}
