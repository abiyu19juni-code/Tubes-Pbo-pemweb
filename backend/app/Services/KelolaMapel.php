<?php

namespace App\Services;

use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Menu Mata Pelajaran milik admin: aturan K4a, K5, K6, K6a, K7, K8, dan K10 di docs/aturan-bisnis.md. Perilakunya sama
 * dengan pages/kelas.js pada mode localStorage.
 */
final class KelolaMapel
{
    private const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

    public function __construct(private readonly PenyimpananLampiran $penyimpanan) {}

    /**
     * Tambah atau ubah mapel beserta materi awal (berkas dan/atau tautan).
     *
     * @param  array<string, mixed>  $isian  nama, mapel, tahun, sem, kkm, guru, rombel, tautan, versi (saat mengubah)
     * @return array{id: string, materi: int, rombel: ?string}
     */
    public function simpan(array $isian, ?string $id, ?UploadedFile $berkas): array
    {
        $tautan = $this->tautan((string) ($isian['tautan'] ?? ''));
        // berkas disimpan dulu di luar transaksi; dihapus lagi bila penyimpanan mapel gagal
        $path = $berkas ? $this->penyimpanan->simpan($berkas) : null;
        try {
            return DB::transaction(fn (): array => $this->simpanMapel($isian, $id, $berkas, $path, $tautan));
        } catch (Throwable $galat) {
            if ($path) {
                $this->penyimpanan->hapus($path);
            }
            throw $galat;
        }
    }

    /**
     * Hapus mapel beserta isinya (K8). Baris terkait ikut terhapus lewat foreign key; berkasnya dihapus setelah commit.
     *
     * @param  list<string>  $id
     */
    public function hapus(array $id): int
    {
        $berkas = DB::transaction(function () use ($id): array {
            $ada = DB::table('mapel')->whereIn('id', $id)->lockForUpdate()->pluck('id')->all();
            if (count($ada) !== count(array_unique($id))) {
                $this->tolak(404, 'Sebagian mata pelajaran sudah dihapus. Muat ulang halaman.');
            }
            $tugas = DB::table('tugas')->whereIn('mapel_id', $ada);
            $berkas = [
                ...DB::table('materi')->whereIn('mapel_id', $ada)->whereNotNull('berkas_path')->pluck('berkas_path'),
                ...(clone $tugas)->whereNotNull('lampiran_path')->pluck('lampiran_path'),
                ...DB::table('jawaban')->whereIn('tugas_id', (clone $tugas)->select('id'))->whereNotNull('berkas_path')->pluck('berkas_path'),
            ];
            DB::table('mapel')->whereIn('id', $ada)->delete();

            return $berkas;
        });
        foreach ($berkas as $path) {
            $this->penyimpanan->hapus($path);
        }

        return count(array_unique($id));
    }

    public function daftarkan(string $id, string $siswa): void
    {
        DB::transaction(function () use ($id, $siswa): void {
            $this->mapelManual($id);
            if (! DB::table('pengguna')->where(['id' => $siswa, 'peran' => 'siswa'])->exists()) {
                $this->tolak(404, 'Siswa tidak ditemukan. Muat ulang halaman.');
            }
            if ($this->anggota($id, $siswa)) {
                $this->tolak(409, 'Siswa itu sudah terdaftar di mata pelajaran ini.');
            }
            DB::table('mapel_anggota')->insert(['mapel_id' => $id, 'siswa_id' => $siswa]);
        });
    }

    public function keluarkan(string $id, string $siswa): void
    {
        DB::transaction(function () use ($id, $siswa): void {
            $this->mapelManual($id);
            if (! DB::table('mapel_anggota')->where(['mapel_id' => $id, 'siswa_id' => $siswa])->delete()) {
                $this->tolak(404, 'Siswa itu sudah tidak terdaftar di mata pelajaran ini.');
            }
        });
    }

    /** Pindahkan siswa ke mapel lain (K10): mapel tujuan tidak boleh sudah berisi siswa itu. */
    public function pindah(string $id, string $siswa, string $ke): void
    {
        DB::transaction(function () use ($id, $siswa, $ke): void {
            $this->mapelManual($id);
            if ($ke === $id) {
                $this->gagal('ke', 'Pilih mata pelajaran tujuan yang lain.');
            }
            $tujuan = DB::table('mapel')->where('id', $ke)->lockForUpdate()->first() ?? $this->gagal('ke', 'Mata pelajaran tujuan tidak ditemukan.');
            if ($tujuan->rombel_id !== null) {
                $this->gagal('ke', 'Mata pelajaran tujuan mengikuti anggota kelasnya. Atur siswa lewat menu Kelas & Wali Kelas.');
            }
            if ($this->anggota($ke, $siswa)) {
                $this->gagal('ke', 'Siswa itu sudah terdaftar di mata pelajaran tujuan.');
            }
            if (! DB::table('mapel_anggota')->where(['mapel_id' => $id, 'siswa_id' => $siswa])->delete()) {
                $this->tolak(404, 'Siswa itu sudah tidak terdaftar di mata pelajaran asal.');
            }
            DB::table('mapel_anggota')->insert(['mapel_id' => $ke, 'siswa_id' => $siswa]);
        });
    }

    /**
     * @param  array<string, mixed>  $isian
     * @return array{id: string, materi: int, rombel: ?string}
     */
    private function simpanMapel(array $isian, ?string $id, ?UploadedFile $berkas, ?string $path, string $tautan): array
    {
        $lama = null;
        if ($id !== null) {
            $lama = DB::table('mapel')->where('id', $id)->lockForUpdate()->first() ?? $this->tolak(404, 'Mata pelajaran tidak ditemukan. Mungkin sudah dihapus admin lain.');
            if ((int) ($isian['versi'] ?? -1) !== (int) $lama->versi) {
                $this->tolak(409, 'Mata pelajaran ini baru saja diubah admin lain. Halaman sudah memuat data terbaru; silakan ulangi.');
            }
        }
        $o = $this->periksa($isian, $lama);
        $pindahPeriode = $lama && ($o['tahun_ajaran'] !== $lama->tahun_ajaran || $o['semester'] !== $lama->semester);
        $pindahRombel = $lama && $o['rombel_id'] !== $lama->rombel_id;
        if (($pindahPeriode || $pindahRombel) && $this->punyaRiwayat($id)) {
            $this->gagal($pindahRombel ? 'rombel' : ($o['tahun_ajaran'] !== $lama->tahun_ajaran ? 'tahun' : 'sem'),
                'Mata pelajaran ini sudah punya riwayat belajar. Buat mata pelajaran baru untuk kelas atau periode tujuan.');
        }
        if ($lama) {
            $this->periksaJadwal($id, $lama, $o, $pindahRombel);
        }

        $id ??= 'k'.bin2hex(random_bytes(8));
        if ($lama) {
            DB::table('mapel')->where('id', $id)->update($o + ['versi' => $lama->versi + 1]);
            if ($o['rombel_id'] !== null) {
                DB::table('jadwal')->where('mapel_id', $id)->update(['rombel_id' => $o['rombel_id']]);
            }
        } else {
            DB::table('mapel')->insert($o + ['id' => $id]);
        }
        if ($o['rombel_id'] !== null && (! $lama || $pindahRombel || $pindahPeriode)) {
            DB::table('mapel_anggota')->where('mapel_id', $id)->delete();
            $anggota = $this->anggotaRombel($o['rombel_id'], $o['tahun_ajaran'], $o['semester']);
            DB::table('mapel_anggota')->insert(array_map(fn (string $s): array => ['mapel_id' => $id, 'siswa_id' => $s], $anggota));
        }
        if ($o['guru_id'] !== ($lama->guru_id ?? null)) {
            DB::table('notifikasi')->insert([
                'id' => bin2hex(random_bytes(16)), 'penerima_id' => $o['guru_id'], 'mapel_id' => $id,
                'pesan' => "Anda mengampu {$o['mapel']} di {$o['nama_kelas']}", 'tujuan' => 'kelas',
            ]);
        }

        $materi = [];
        if ($berkas) {
            $materi[] = ['judul' => mb_substr(pathinfo($berkas->getClientOriginalName(), PATHINFO_FILENAME), 0, 150) ?: 'Materi', 'jenis' => 'berkas',
                'berkas_nama' => $berkas->getClientOriginalName(), 'berkas_path' => $path];
        }
        if ($tautan !== '') {
            $materi[] = ['judul' => 'Video pembelajaran', 'jenis' => 'tautan', 'tautan' => $tautan];
        }
        foreach ($materi as $baris) {
            DB::table('materi')->insert($baris + ['id' => 'm'.bin2hex(random_bytes(8)), 'mapel_id' => $id]);
        }

        return [
            'id' => $id,
            'materi' => count($materi),
            'rombel' => $o['rombel_id'] ? DB::table('rombel')->where('id', $o['rombel_id'])->value('nama') : null,
        ];
    }

    /**
     * @param  array<string, mixed>  $isian
     * @return array{nama_kelas: string, mapel: string, tahun_ajaran: string, semester: string, kkm: int, guru_id: string, rombel_id: ?string}
     */
    private function periksa(array $isian, ?object $lama): array
    {
        $nama = trim((string) ($isian['nama'] ?? ''));
        if ($nama === '' || mb_strlen($nama) > 50) {
            $this->gagal('nama', 'Isi nama kelas, maksimal 50 karakter.');
        }
        $mapel = trim((string) ($isian['mapel'] ?? ''));
        if ($mapel === '' || mb_strlen($mapel) > 80) {
            $this->gagal('mapel', 'Isi nama mata pelajaran, maksimal 80 karakter.');
        }
        $tahun = trim((string) ($isian['tahun'] ?? ''));
        if (! preg_match('/^(\d{4})\/(\d{4})$/', $tahun, $cocok) || (int) $cocok[2] !== (int) $cocok[1] + 1) {
            $this->gagal('tahun', 'Isi tahun ajaran dua tahun berurutan, contoh 2026/2027.');
        }
        $sem = (string) ($isian['sem'] ?? '');
        if (! in_array($sem, ['Ganjil', 'Genap'], true)) {
            $this->gagal('sem', 'Pilih semester Ganjil atau Genap.');
        }
        $guru = (string) ($isian['guru'] ?? '');
        if (! DB::table('pengguna')->where(['id' => $guru, 'peran' => 'guru'])->exists()) {
            $this->gagal('guru', 'Pilih guru pengampu dari daftar.');
        }
        $rombel = (string) ($isian['rombel'] ?? '');
        if ($rombel === '' && ! $lama) {
            // mapel baru dengan nama kelas yang sama dengan rombel tahun itu otomatis terhubung
            $rombel = (string) DB::table('rombel')->where('tahun_ajaran', $tahun)->whereRaw('LOWER(nama) = ?', [mb_strtolower($nama)])->value('id');
        }
        if ($rombel !== '' && DB::table('rombel')->where('id', $rombel)->value('tahun_ajaran') !== $tahun) {
            $this->gagal('rombel', 'Pilih kelas dengan tahun ajaran yang sama dengan mata pelajaran.');
        }
        $ganda = DB::table('mapel')->where(['tahun_ajaran' => $tahun, 'semester' => $sem])->where('id', '!=', $lama->id ?? '')
            ->whereRaw('LOWER(TRIM(nama_kelas)) = ? AND LOWER(TRIM(mapel)) = ?', [mb_strtolower($nama), mb_strtolower($mapel)])->first();
        if ($ganda) {
            $this->gagal('mapel', "{$ganda->mapel} untuk {$ganda->nama_kelas} sudah ada pada semester {$sem} {$tahun}. Ubah mata pelajaran yang sudah ada bila ingin mengganti guru.");
        }

        return [
            'nama_kelas' => $nama, 'mapel' => $mapel, 'tahun_ajaran' => $tahun, 'semester' => $sem,
            'kkm' => min(100, max(1, (int) ($isian['kkm'] ?? 75) ?: 75)), 'guru_id' => $guru, 'rombel_id' => $rombel ?: null,
        ];
    }

    /**
     * K6: jadwal mapel harus tetap cocok dengan kelasnya dan tidak bentrok setelah guru, rombel, atau periode berubah.
     *
     * @param  array<string, mixed>  $o
     */
    private function periksaJadwal(string $id, object $lama, array $o, bool $pindahRombel): void
    {
        $jadwal = DB::table('jadwal')->where('mapel_id', $id)->get();
        if ($jadwal->isEmpty()) {
            return;
        }
        $kolom = match (true) {
            $pindahRombel || $jadwal->contains(fn (object $j): bool => $j->rombel_id !== ($o['rombel_id'] ?? $j->rombel_id)) => 'rombel',
            $o['tahun_ajaran'] !== $lama->tahun_ajaran => 'tahun',
            $o['semester'] !== $lama->semester => 'sem',
            $o['guru_id'] !== $lama->guru_id => 'guru',
            default => null,
        };
        foreach ($jadwal as $j) {
            $tujuan = $o['rombel_id'] ?? $j->rombel_id;
            $rombel = DB::table('rombel')->where('id', $tujuan)->first();
            $cocok = $rombel && $rombel->tahun_ajaran === $o['tahun_ajaran'] && ($o['rombel_id'] !== null
                || mb_strtolower(trim($o['nama_kelas'])) === mb_strtolower($rombel->nama)
                || DB::table('mapel_anggota')->where('mapel_id', $id)
                    ->whereIn('siswa_id', DB::table('rombel_anggota')->where('rombel_id', $tujuan)->select('siswa_id'))->exists());
            if (! $cocok) {
                $this->gagal('rombel', 'Pilih kelas yang sesuai untuk jadwal mata pelajaran ini.');
            }
            if ($kolom !== null && ($pesan = $this->bentrok($j, $tujuan, $id, $o))) {
                $this->gagal($kolom, $pesan);
            }
        }
    }

    /**
     * @param  array<string, mixed>  $o
     */
    private function bentrok(object $j, string $rombel, string $id, array $o): ?string
    {
        $jam = fn (string $t): string => substr($t, 0, 5);
        $lain = DB::table('jadwal')->join('mapel', 'mapel.id', '=', 'jadwal.mapel_id')
            ->where('jadwal.id', '!=', $j->id)->where('jadwal.hari', $j->hari)
            ->where('mapel.tahun_ajaran', $o['tahun_ajaran'])->where('mapel.semester', $o['semester'])
            ->orderBy('jadwal.mulai')
            ->get(['jadwal.*', 'mapel.mapel', 'mapel.nama_kelas', 'mapel.guru_id', 'mapel.rombel_id as rombel_mapel']);
        $guru = null;
        foreach ($lain as $x) {
            if ($jam($x->mulai) >= $jam($j->selesai) || $jam($x->selesai) <= $jam($j->mulai)) {
                continue;
            }
            $waktu = self::HARI[$x->hari]." {$jam($x->mulai)}–{$jam($x->selesai)}";
            $rombelLain = $x->mapel_id === $id ? $rombel : ($x->rombel_mapel ?? $x->rombel_id);
            if ($rombelLain === $rombel) {
                return "Kelas ini sudah dijadwalkan untuk {$x->mapel} di {$x->nama_kelas} pada {$waktu}, bentrok dengan jadwal mata pelajaran ini.";
            }
            if ($x->mapel_id !== $id && $x->guru_id === $o['guru_id']) {
                $guru ??= DB::table('pengguna')->where('id', $o['guru_id'])->value('nama')
                    ." sudah mengajar {$x->mapel} di {$x->nama_kelas} pada {$waktu}, bentrok dengan jadwal mata pelajaran ini.";
            }
        }

        return $guru;
    }

    /** K6a: pengumpulan tugas, percobaan kuis, riwayat materi, atau presensi menahan mapel di kelas dan periode asalnya. */
    private function punyaRiwayat(string $id): bool
    {
        return DB::table('jawaban')->whereIn('tugas_id', DB::table('tugas')->where('mapel_id', $id)->select('id'))->exists()
            || DB::table('kuis_percobaan')->whereIn('kuis_id', DB::table('kuis')->where('mapel_id', $id)->select('id'))->exists()
            || DB::table('presensi_pertemuan')->where('mapel_id', $id)->exists()
            || DB::table('materi_progres')->whereIn('materi_id', DB::table('materi')->where('mapel_id', $id)->select('id'))->exists();
    }

    /**
     * Anggota rombel pada semester itu. Bila belum tercatat, pakai anggota semester lain di tahun yang sama kecuali siswa
     * yang sudah tercatat di rombel lain pada semester itu.
     *
     * @return list<string>
     */
    private function anggotaRombel(string $rombel, string $tahun, string $sem): array
    {
        $tercatat = DB::table('rombel_anggota')->where(['rombel_id' => $rombel, 'tahun_ajaran' => $tahun, 'semester' => $sem])->pluck('siswa_id');
        if ($tercatat->isNotEmpty()) {
            return $tercatat->all();
        }

        return DB::table('rombel_anggota')->where(['rombel_id' => $rombel, 'tahun_ajaran' => $tahun])
            ->whereNotIn('siswa_id', DB::table('rombel_anggota')->where(['tahun_ajaran' => $tahun, 'semester' => $sem])->select('siswa_id'))
            ->distinct()->pluck('siswa_id')->all();
    }

    /** Mapel yang anggotanya diatur manual; mapel rombel mengikuti anggota rombelnya (K3). */
    private function mapelManual(string $id): object
    {
        $mapel = DB::table('mapel')->where('id', $id)->lockForUpdate()->first() ?? $this->tolak(404, 'Mata pelajaran tidak ditemukan. Muat ulang halaman.');
        if ($mapel->rombel_id !== null) {
            $this->tolak(409, 'Siswa mata pelajaran ini mengikuti kelasnya. Atur siswa lewat menu Kelas & Wali Kelas.');
        }

        return $mapel;
    }

    private function anggota(string $mapel, string $siswa): bool
    {
        return DB::table('mapel_anggota')->where(['mapel_id' => $mapel, 'siswa_id' => $siswa])->exists();
    }

    /** K7: alamat tanpa skema dilengkapi https://, selain http(s) ditolak. */
    private function tautan(string $tautan): string
    {
        $tautan = trim($tautan);
        if ($tautan !== '' && ! preg_match('/^[a-z][a-z\d+.-]*:/i', $tautan)) {
            $tautan = 'https://'.$tautan;
        }
        if ($tautan !== '' && (! preg_match('/^https?:\/\//i', $tautan) || mb_strlen($tautan) > 500 || filter_var($tautan, FILTER_VALIDATE_URL) === false)) {
            $this->gagal('tautan', 'Tautan video harus diawali http:// atau https://.');
        }

        return $tautan;
    }

    private function gagal(string $kolom, string $pesan): never
    {
        throw ValidationException::withMessages([$kolom => $pesan]);
    }

    private function tolak(int $status, string $pesan): never
    {
        throw new HttpResponseException(response()->json(['galat' => $pesan], $status));
    }
}
