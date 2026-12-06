<?php

namespace App\Http\Controllers;

use App\Models\Akun;
use App\Models\Pengguna;
use App\Services\AlurKuis;
use App\Services\AlurTugas;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class KuisController extends Controller
{
    public function __construct(private readonly AlurTugas $kelas, private readonly AlurKuis $alur) {}

    public function daftar(Request $request): JsonResponse
    {
        $akun = $request->user('elma');
        abort_unless(in_array($akun->peran, ['admin', 'guru', 'siswa', 'ortu'], true), 403);
        $periode = DB::table('pengaturan')->where('id', 1)->first();
        if (! $periode) {
            return $this->json(['kuis' => []]);
        }
        if ($akun->peran === 'ortu') {
            return $this->json(['kuis' => $this->kuisAnak($akun, $periode)]);
        }
        // admin membaca seperti guru untuk semua mapel semester aktif (halaman Laporan)
        $guru = in_array($akun->peran, ['guru', 'admin'], true);
        $query = DB::table('kuis')->join('mapel', 'mapel.id', '=', 'kuis.mapel_id')
            ->where('mapel.tahun_ajaran', $periode->tahun_ajaran)->where('mapel.semester', $periode->semester);
        if ($akun->peran === 'guru') {
            $query->where('mapel.guru_id', $akun->id);
        } elseif (! $guru) {
            $this->alur->finalisasiLewatWaktu($akun->id);
            $query->whereIn('kuis.mapel_id', DB::table('mapel_anggota')->where('siswa_id', $akun->id)->select('mapel_id'));
        }
        $kuis = $query->orderBy('kuis.ditutup')->get(['kuis.*', 'mapel.mapel']);
        $idKuis = $kuis->pluck('id');
        if ($guru) {
            // percobaan yang waktunya habis ditutup dulu agar rekap guru memakai skor akhir
            DB::table('kuis_percobaan')->whereIn('kuis_id', $idKuis)->whereNull('selesai_at')->distinct()->pluck('siswa_id')
                ->each(fn (string $siswa) => $this->alur->finalisasiLewatWaktu($siswa));
        }
        $soal = DB::table('kuis_soal')->whereIn('kuis_id', $idKuis)->orderBy('urutan')->get()->groupBy('kuis_id');
        $semua = DB::table('kuis_percobaan')->whereIn('kuis_id', $idKuis)->when(! $guru, fn ($q) => $q->where('siswa_id', $akun->id))->get();
        $percobaan = $semua->keyBy('kuis_id');
        $jawaban = $guru ? DB::table('kuis_jawaban')->whereIn('percobaan_id', $semua->pluck('id'))->get()->groupBy('percobaan_id') : collect();
        $waktu = fn (?string $t): ?string => $t ? Carbon::parse($t, 'UTC')->toIso8601String() : null;

        return $this->json(['kuis' => $kuis->map(function (object $q) use ($percobaan, $guru, $soal, $semua, $jawaban, $waktu): array {
            $butir = $soal->get($q->id, collect());
            if ($guru) {
                // guru menerima soal beserta kunci dan semua percobaan (jawab per urutan soal asli) untuk rekap dan analisis
                $urutan = $butir->pluck('urutan', 'id');

                return $this->meta($q) + [
                    'soal' => $butir->map(fn (object $s): array => $this->opsi($s) + ['a' => (int) $s->kunci])->values()->all(),
                    'percobaan' => $semua->where('kuis_id', $q->id)->map(function (object $p) use ($butir, $urutan, $jawaban, $waktu): array {
                        $jawab = array_fill(0, $butir->count(), null);
                        foreach ($jawaban->get($p->id, collect()) as $x) {
                            $jawab[(int) $urutan->get($x->soal_id)] = $x->pilihan === null ? null : (int) $x->pilihan;
                        }

                        return ['s' => $p->siswa_id, 'mulai' => $waktu($p->mulai_at), 'selesai' => $waktu($p->selesai_at),
                            'skor' => $p->skor === null ? null : (int) $p->skor, 'jawab' => $jawab];
                    })->values()->all(),
                ];
            }
            $j = $percobaan->get($q->id);
            $status = match (true) {
                $j?->selesai_at !== null => 'selesai',
                now()->lt(Carbon::parse($q->dibuka, 'UTC')) => 'belum dibuka',
                now()->gte(Carbon::parse($q->ditutup, 'UTC')) => 'terlewat',
                $j !== null => 'sedang dikerjakan',
                default => 'tersedia',
            };

            return $this->meta($q) + ['status' => $status, 'jumlahSoal' => $butir->count(),
                'percobaan' => $j ? ['mulai' => $waktu($j->mulai_at), 'selesai' => $waktu($j->selesai_at)] : null,
            ] + $this->skorTerlihat($q, $j);
        })->values()]);
    }

    public function buat(Request $request): JsonResponse
    {
        $akun = $request->user('elma');
        abort_unless($akun->peran === 'guru', 403);
        $input = $request->validate(['k' => ['required', 'string', 'max:32']] + $this->aturan());
        [$data, $soal] = $this->dataBaru($input);
        $id = bin2hex(random_bytes(16));
        DB::transaction(function () use ($input, $akun, $id, $data, $soal): void {
            $mapel = DB::table('mapel')->where('id', $input['k'])->lockForUpdate()->first() ?? abort(404);
            abort_unless(Pengguna::dari($akun)->bolehKelolaTugas($mapel->guru_id) && $this->kelas->aktif($mapel), 403);
            DB::table('kuis')->insert($data + ['id' => $id, 'mapel_id' => $mapel->id]);
            $this->simpanSoal($id, $soal);
            $buka = Carbon::parse($data['dibuka'], 'UTC')->setTimezone('Asia/Jakarta')->format('d/m/Y H:i');
            $this->kelas->notifikasi(DB::table('mapel_anggota')->where('mapel_id', $mapel->id)->pluck('siswa_id')->all(),
                $mapel->id, "Kuis baru: {$data['judul']} (dibuka {$buka} WIB)", 'tugas');
        });

        return $this->json(['kuis' => $this->meta($this->ambil($id, $akun, true))], 201);
    }

    public function ubah(Request $request, string $id): JsonResponse
    {
        $akun = $request->user('elma');
        $meta = $request->validate(['versi' => ['required', 'integer', 'min:0']]);

        return DB::transaction(function () use ($request, $id, $akun, $meta): JsonResponse {
            $kuis = $this->ambil($id, $akun, true, true);
            abort_unless((int) $meta['versi'] === (int) $kuis->versi, 409, 'Kuis sudah diperbarui.');
            $adaPercobaan = DB::table('kuis_percobaan')->where('kuis_id', $id)->exists();
            $aturanHasil = [
                'tampilkanNilai' => ['sometimes', 'boolean'], 'izinkanTinjauan' => ['sometimes', 'boolean'],
            ];
            $lengkap = $request->hasAny(['judul', 'buka', 'tutup', 'durasi', 'soal', 'acak']);
            if ($adaPercobaan && $lengkap) {
                abort(409, 'Soal dan jadwal terkunci setelah kuis dimulai siswa.');
            }
            $input = $request->validate($lengkap ? $this->aturan() : $aturanHasil);
            $data = ['versi' => $kuis->versi + 1];
            if ($lengkap) {
                [$dataBaru, $soal] = $this->dataBaru($input);
                $data += $dataBaru;
                DB::table('kuis_soal')->where('kuis_id', $id)->delete();
                $this->simpanSoal($id, $soal);
            } else {
                $data['tampilkan_nilai'] = $input['tampilkanNilai'] ?? (bool) $kuis->tampilkan_nilai;
                $data['izinkan_tinjauan'] = $input['izinkanTinjauan'] ?? (bool) $kuis->izinkan_tinjauan;
            }
            DB::table('kuis')->where('id', $id)->update($data);

            return $this->json(['kuis' => $this->meta((object) array_replace((array) $kuis, $data))]);
        });
    }

    public function hapus(Request $request, string $id): Response
    {
        $request->validate(['versi' => ['required', 'integer', 'min:0']]);
        DB::transaction(function () use ($request, $id): void {
            $kuis = $this->ambil($id, $request->user('elma'), true, true);
            abort_unless((int) $request->input('versi') === (int) $kuis->versi, 409, 'Kuis sudah diperbarui.');
            DB::table('kuis')->where('id', $id)->delete();
        });

        return response()->noContent();
    }

    public function mulai(Request $request, string $id): JsonResponse
    {
        $akun = $request->user('elma');

        return DB::transaction(function () use ($akun, $id): JsonResponse {
            $kuis = $this->ambil($id, $akun, false, true);
            $percobaan = $this->percobaan($id, $akun->id);
            if ($percobaan) {
                if (now()->gte($this->alur->batas($kuis, $percobaan))) {
                    $percobaan = $this->alur->akhiri($kuis, $percobaan);
                }

                return $this->json($this->siswa($kuis, $percobaan));
            }
            abort_unless(
                now()->gte(Carbon::parse($kuis->dibuka, 'UTC')) && now()->lt(Carbon::parse($kuis->ditutup, 'UTC')),
                422, 'Kuis belum dibuka atau sudah ditutup.',
            );
            $urut = $this->alur->soal($id)->keys()->map(fn (int|string $urutan): int => (int) $urutan)->all();
            if ($kuis->acak) {
                shuffle($urut);
            }
            $data = [
                'id' => bin2hex(random_bytes(16)), 'kuis_id' => $id, 'siswa_id' => $akun->id, 'mulai_at' => now()->utc()->toDateTimeString(),
                'urutan_tampil' => json_encode($urut, JSON_THROW_ON_ERROR), 'selesai_at' => null, 'skor' => null, 'versi' => 0,
            ];
            DB::table('kuis_percobaan')->insert($data);

            return $this->json($this->siswa($kuis, (object) $data), 201);
        });
    }

    public function jawab(Request $request, string $id): JsonResponse
    {
        $input = $request->validate([
            'soal' => ['required_without:jawaban', 'prohibits:jawaban', 'integer', 'min:0'],
            'pilihan' => ['present_with:soal', 'nullable', 'integer', 'between:0,3'],
            'jawaban' => ['required_without:soal', 'array', 'max:100'],
            'jawaban.*' => ['nullable', 'integer', 'between:0,3'],
            'versi' => ['required', 'integer', 'min:0'],
        ]);
        $akun = $request->user('elma');

        return DB::transaction(function () use ($akun, $id, $input): JsonResponse {
            $kuis = $this->ambil($id, $akun, false, true);
            $percobaan = $this->percobaan($id, $akun->id) ?? abort(409, 'Mulai kuis terlebih dahulu.');
            if ($percobaan->selesai_at || now()->gte($this->alur->batas($kuis, $percobaan))) {
                $selesai = $this->alur->akhiri($kuis, $percobaan);

                return $this->json($this->siswa($kuis, $selesai) + ['galat' => 'Kuis sudah selesai. Jawaban terakhir sudah disimpan.'], 409);
            }
            abort_unless((int) $input['versi'] === (int) $percobaan->versi, 409, 'Jawaban kuis sudah berubah di tab lain.');
            $soal = $this->alur->soal($id);
            $baris = [];
            foreach ($input['jawaban'] ?? [$input['soal'] => $input['pilihan']] as $urutan => $pilihan) {
                $butir = $soal->get($urutan) ?? abort(404, 'Soal tidak ditemukan.');
                $baris[] = ['percobaan_id' => $percobaan->id, 'soal_id' => $butir->id, 'pilihan' => $pilihan];
            }
            DB::table('kuis_jawaban')->upsert($baris, ['percobaan_id', 'soal_id'], ['pilihan']);
            DB::table('kuis_percobaan')->where('id', $percobaan->id)->increment('versi');

            return $this->json(['versi' => (int) $percobaan->versi + 1]);
        });
    }

    public function kumpul(Request $request, string $id): JsonResponse
    {
        $input = $request->validate(['versi' => ['required', 'integer', 'min:0']]);
        $akun = $request->user('elma');

        return DB::transaction(function () use ($id, $akun, $input): JsonResponse {
            $kuis = $this->ambil($id, $akun, false, true);
            $percobaan = $this->percobaan($id, $akun->id) ?? abort(409, 'Mulai kuis terlebih dahulu.');
            if (! $percobaan->selesai_at && now()->lt($this->alur->batas($kuis, $percobaan))) {
                abort_unless((int) $input['versi'] === (int) $percobaan->versi, 409, 'Jawaban kuis sudah berubah di tab lain.');
            }

            return $this->json($this->siswa($kuis, $this->alur->akhiri($kuis, $percobaan)));
        });
    }

    public function hasil(Request $request, string $id): JsonResponse
    {
        $akun = $request->user('elma');

        return DB::transaction(function () use ($id, $akun): JsonResponse {
            $kuis = $this->ambil($id, $akun, false, true);
            $j = $this->percobaan($id, $akun->id) ?? abort(404);
            if (now()->gte($this->alur->batas($kuis, $j))) {
                $j = $this->alur->akhiri($kuis, $j);
            }
            abort_unless($j->selesai_at, 409, 'Kuis masih dikerjakan.');

            return $this->json($this->siswa($kuis, $j));
        });
    }

    public function rekap(Request $request, string $id): JsonResponse
    {
        $kuis = $this->ambil($id, $request->user('elma'), true);
        $siswa = DB::table('kuis_percobaan')->where('kuis_id', $id)->pluck('siswa_id');
        foreach ($siswa as $idSiswa) {
            $this->alur->finalisasiLewatWaktu($idSiswa);
        }
        $percobaan = DB::table('kuis_percobaan')->join('pengguna', 'pengguna.id', '=', 'kuis_percobaan.siswa_id')
            ->where('kuis_id', $id)->orderBy('pengguna.nama')->get(['pengguna.nama', 'skor', 'selesai_at']);
        $analisis = DB::table('kuis_jawaban')->join('kuis_soal', 'kuis_soal.id', '=', 'kuis_jawaban.soal_id')
            ->join('kuis_percobaan', 'kuis_percobaan.id', '=', 'kuis_jawaban.percobaan_id')
            ->where('kuis_soal.kuis_id', $id)->whereNotNull('kuis_percobaan.selesai_at')
            ->get(['kuis_soal.urutan', 'pilihan', 'kunci'])->groupBy('urutan');
        $soal = $this->alur->soal($id)->map(fn (object $s): array => $this->opsi($s) + [
            'a' => (int) $s->kunci, 'benar' => $analisis->get($s->urutan, collect())->filter(fn ($x) => $x->pilihan !== null && (int) $x->pilihan === (int) $x->kunci)->count(),
        ]);

        return $this->json(['kuis' => $this->meta($kuis), 'percobaan' => $percobaan, 'soal' => $soal->values()]);
    }

    private function ambil(string $id, Akun $akun, bool $guru, bool $kunci = false): object
    {
        $sql = DB::table('kuis')->join('mapel', 'mapel.id', '=', 'kuis.mapel_id')
            ->where('kuis.id', $id)->select('kuis.*', 'mapel.guru_id', 'mapel.mapel', 'mapel.tahun_ajaran', 'mapel.semester');
        if ($kunci) {
            $sql->lockForUpdate();
        }
        $kuis = $sql->first() ?? abort(404, 'Kuis tidak ditemukan.');
        $aktor = Pengguna::dari($akun);
        $boleh = $guru ? $aktor->bolehKelolaTugas($kuis->guru_id)
            : $aktor->bolehKumpul($this->kelas->anggota($kuis->mapel_id, $akun->id));
        abort_unless($boleh && $this->kelas->aktif($kuis), 403);

        return $kuis;
    }

    private function percobaan(string $kuis, string $siswa): ?object
    {
        return DB::table('kuis_percobaan')->where(['kuis_id' => $kuis, 'siswa_id' => $siswa])->lockForUpdate()->first();
    }

    private function aturan(): array
    {
        $tanggal = ['required', 'date', 'regex:/(?:Z|[+-][0-9]{2}:[0-9]{2})$/'];

        return [
            'judul' => ['required', 'string', 'max:150'], 'buka' => $tanggal, 'tutup' => [...$tanggal, 'after:buka'],
            'durasi' => ['required', 'integer', 'between:1,300'], 'acak' => ['sometimes', 'boolean'],
            'tampilkanNilai' => ['sometimes', 'boolean'], 'izinkanTinjauan' => ['sometimes', 'boolean'],
            'soal' => ['required', 'array', 'list', 'max:100'], 'soal.*.q' => ['required', 'string', 'max:5000'],
            'soal.*.o' => ['required', 'array', 'list', 'size:4'], 'soal.*.o.*' => ['required', 'string', 'max:500'],
            'soal.*.a' => ['required', 'integer', 'between:0,3'],
        ];
    }

    private function dataBaru(array $input): array
    {
        $soal = $input['soal'];
        foreach ($soal as $i => $x) {
            if (count(array_unique(array_map(fn (string $opsi): string => mb_strtolower(trim($opsi)), $x['o']))) !== 4) {
                throw ValidationException::withMessages(["soal.{$i}.o" => 'Keempat pilihan dalam satu soal harus berbeda.']);
            }
        }

        $buka = Carbon::parse($input['buka'])->utc()->toDateTimeString();
        $tutup = Carbon::parse($input['tutup'])->utc()->toDateTimeString();
        if ($tutup <= $buka) {
            throw ValidationException::withMessages(['tutup' => 'Waktu tutup harus setelah waktu buka.']);
        }

        return [[
            'judul' => $input['judul'], 'dibuka' => $buka,
            'ditutup' => $tutup, 'durasi_menit' => $input['durasi'],
            'acak' => $input['acak'] ?? false, 'tampilkan_nilai' => $input['tampilkanNilai'] ?? true,
            'izinkan_tinjauan' => $input['izinkanTinjauan'] ?? true,
        ], $soal];
    }

    private function simpanSoal(string $id, array $soal): void
    {
        foreach ($soal as $i => $x) {
            DB::table('kuis_soal')->insert([
                'kuis_id' => $id, 'urutan' => $i, 'pertanyaan' => $x['q'], 'kunci' => $x['a'],
                'opsi_a' => $x['o'][0], 'opsi_b' => $x['o'][1], 'opsi_c' => $x['o'][2], 'opsi_d' => $x['o'][3],
            ]);
        }
    }

    private function siswa(object $kuis, object $percobaan): array
    {
        $selesai = $percobaan->selesai_at !== null;
        $soal = $this->alur->soal($kuis->id);
        $jawab = DB::table('kuis_jawaban')->where('percobaan_id', $percobaan->id)->pluck('pilihan', 'soal_id');
        $hasil = [
            'status' => $selesai ? 'selesai' : 'sedang dikerjakan', 'versi' => (int) $percobaan->versi,
            'batas' => $this->alur->batas($kuis, $percobaan)->toIso8601String(), 'waktuServer' => now()->utc()->toIso8601String(),
            'jumlahSoal' => $soal->count(), 'selesai' => $selesai ? Carbon::parse($percobaan->selesai_at, 'UTC')->toIso8601String() : null,
        ] + $this->skorTerlihat($kuis, $percobaan);
        if (isset($hasil['skor'])) {
            $hasil['benar'] = $soal->filter(fn (object $s): bool => $jawab->get($s->id) !== null && (int) $jawab->get($s->id) === (int) $s->kunci)->count();
        }
        $tinjauan = $selesai && $kuis->izinkan_tinjauan && now()->gte(Carbon::parse($kuis->ditutup, 'UTC'));
        if ($selesai && ! $tinjauan) {
            return $hasil;
        }

        $hasil['soal'] = array_map(function (int $i) use ($soal, $jawab, $tinjauan): array {
            $s = $soal->get($i);
            $pilihan = $jawab->get($s->id);

            return $this->opsi($s) + ['pilihan' => $pilihan === null ? null : (int) $pilihan] + ($tinjauan ? ['a' => (int) $s->kunci] : []);
        }, json_decode($percobaan->urutan_tampil, true, flags: JSON_THROW_ON_ERROR));

        return $hasil;
    }

    private function opsi(object $s): array
    {
        return ['urutan' => (int) $s->urutan, 'q' => $s->pertanyaan, 'o' => [$s->opsi_a, $s->opsi_b, $s->opsi_c, $s->opsi_d]];
    }

    /**
     * Orang tua: kuis mapel anaknya dengan percobaan anak yang sudah selesai; skor hanya bila guru menampilkannya.
     *
     * @return list<array<string, mixed>>
     */
    private function kuisAnak(Akun $akun, object $periode): array
    {
        $anak = DB::table('orang_tua_anak')->where('ortu_id', $akun->id)->pluck('siswa_id')->all();
        foreach ($anak as $siswa) {
            $this->alur->finalisasiLewatWaktu($siswa);
        }
        $kuis = DB::table('kuis')->join('mapel', 'mapel.id', '=', 'kuis.mapel_id')
            ->where('mapel.tahun_ajaran', $periode->tahun_ajaran)->where('mapel.semester', $periode->semester)
            ->whereIn('kuis.mapel_id', DB::table('mapel_anggota')->whereIn('siswa_id', $anak)->select('mapel_id'))
            ->orderBy('kuis.ditutup')->get(['kuis.*', 'mapel.mapel']);
        $jumlahSoal = DB::table('kuis_soal')->whereIn('kuis_id', $kuis->pluck('id'))->selectRaw('kuis_id, count(*) as n')
            ->groupBy('kuis_id')->pluck('n', 'kuis_id');
        $percobaan = DB::table('kuis_percobaan')->whereIn('kuis_id', $kuis->pluck('id'))->whereIn('siswa_id', $anak)
            ->whereNotNull('selesai_at')->get()->groupBy('kuis_id');

        return $kuis->map(fn (object $q): array => $this->meta($q) + [
            'jumlahSoal' => (int) $jumlahSoal->get($q->id, 0),
            'percobaan' => $percobaan->get($q->id, collect())->map(fn (object $p): array => [
                's' => $p->siswa_id, 'selesai' => Carbon::parse($p->selesai_at, 'UTC')->toIso8601String(),
                'skor' => $this->skorTerlihat($q, $p)['skor'] ?? null,
            ])->values()->all(),
        ])->all();
    }

    private function skorTerlihat(object $kuis, ?object $percobaan): array
    {
        return $kuis->tampilkan_nilai && $percobaan?->selesai_at ? ['skor' => (int) $percobaan->skor] : [];
    }

    private function meta(object $kuis): array
    {
        return [
            'id' => $kuis->id, 'k' => $kuis->mapel_id, 'judul' => $kuis->judul, 'mapel' => $kuis->mapel,
            'buka' => Carbon::parse($kuis->dibuka, 'UTC')->toIso8601String(),
            'tutup' => Carbon::parse($kuis->ditutup, 'UTC')->toIso8601String(), 'durasi' => (int) $kuis->durasi_menit,
            'acak' => (bool) $kuis->acak, 'versi' => (int) $kuis->versi, 'tampilkanNilai' => (bool) $kuis->tampilkan_nilai,
            'izinkanTinjauan' => (bool) $kuis->izinkan_tinjauan,
        ];
    }

    private function json(array $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status)->header('Cache-Control', 'no-store');
    }
}
