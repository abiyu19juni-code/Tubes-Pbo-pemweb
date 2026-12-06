<?php

namespace App\Services;

use App\Models\Akun;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Jadwal pelajaran: aturan J1–J4 di docs/aturan-bisnis.md. Pesan bentroknya sama dengan pages/jadwal.js.
 */
final class KelolaJadwal
{
    /**
     * Jadwal semester aktif: admin semua; guru jadwal mengajarnya; siswa mapelnya; orang tua mapel anaknya.
     * Selain admin juga menerima mapel dan nama guru/anak agar halaman tidak butuh daftar akun lengkap.
     *
     * @return array<string, mixed>
     */
    public function daftar(Akun $akun): array
    {
        $anak = $akun->peran === 'ortu' ? DB::table('orang_tua_anak')->where('ortu_id', $akun->id)->pluck('siswa_id')->all() : [];
        $mapel = $this->mapelAktif();
        match ($akun->peran) {
            'guru' => $mapel->where('mapel.guru_id', $akun->id),
            'siswa', 'ortu' => $mapel->whereIn('mapel.id', DB::table('mapel_anggota')
                ->whereIn('siswa_id', $akun->peran === 'siswa' ? [$akun->id] : $anak)->select('mapel_id')),
            default => null,
        };
        $id = $mapel->pluck('mapel.id')->all();
        $hasil = ['jadwal' => DB::table('jadwal')->whereIn('mapel_id', $id)->orderBy('hari')->orderBy('mulai')->get()
            ->map(fn (object $j): array => self::bentuk($j))->all()];
        if ($akun->peran === 'admin') {
            return $hasil;
        }

        $daftarMapel = collect((new DataDasar)->mapel($id));
        if ($akun->peran === 'ortu') {
            $daftarMapel = $daftarMapel->map(fn (array $k): array => ['members' => array_values(array_intersect($k['members'], $anak))] + $k);
        }
        $orang = $daftarMapel->pluck('guru')->merge($anak)->filter()->unique();

        return $hasil + [
            'mapel' => $daftarMapel->values()->all(),
            'pengguna' => DB::table('pengguna')->whereIn('id', $orang)->orderBy('nama')->get(['id', 'nama', 'peran', 'nis_nip'])
                ->map(fn (object $p): array => array_filter(['id' => $p->id, 'n' => $p->nama, 'r' => $p->peran,
                    'nis' => $p->peran === 'siswa' ? $p->nis_nip : null]))->all(),
        ];
    }

    /**
     * Tambah (id null) atau ubah satu jam pelajaran milik admin.
     *
     * @param  array{k: string, r: string, hari: int, mulai: string, selesai: string}  $isian
     * @return array<string, mixed>
     */
    public function simpan(?string $id, array $isian): array
    {
        return DB::transaction(function () use ($id, $isian): array {
            // satu penulisan jadwal pada satu waktu agar dua admin tidak lolos pemeriksaan bentrok bersamaan
            $periode = DB::table('pengaturan')->where('id', 1)->lockForUpdate()->first();
            if ($id !== null && ! DB::table('jadwal')->where('id', $id)->exists()) {
                $this->tolak(404, 'Jam pelajaran ini sudah dihapus. Muat ulang halaman.');
            }
            $mapel = DB::table('mapel')->where('id', $isian['k'])->first() ?? $this->gagal('k', 'Pilih mata pelajaran.');
            // J4
            if (! $periode || $mapel->tahun_ajaran !== $periode->tahun_ajaran || $mapel->semester !== $periode->semester) {
                $this->gagal('k', 'Hanya mata pelajaran semester aktif yang bisa dijadwalkan.');
            }
            $rombel = DB::table('rombel')->where('id', $isian['r'])->where('tahun_ajaran', $periode->tahun_ajaran)->first()
                ?? $this->tolak(404, 'Kelas tidak ditemukan. Muat ulang halaman.');
            if (! $this->untukRombel($mapel, $rombel)) {
                $this->gagal('k', 'Mata pelajaran ini bukan untuk kelas ini.');
            }
            $mulai = $isian['mulai'].':00';
            $selesai = $isian['selesai'].':00';
            if ($mulai >= $selesai) { // J1
                $this->gagal('selesai', 'Jam selesai harus setelah jam mulai.');
            }
            $baris = ['mapel_id' => $mapel->id, 'rombel_id' => $mapel->rombel_id ?? $rombel->id, 'hari' => $isian['hari'],
                'mulai' => $mulai, 'selesai' => $selesai];
            $this->periksaBentrok($id, $baris, $mapel);

            if ($id === null) {
                $id = 'j'.bin2hex(random_bytes(8));
                DB::table('jadwal')->insert(['id' => $id] + $baris);
            } else {
                DB::table('jadwal')->where('id', $id)->update($baris);
            }

            return self::bentuk((object) (['id' => $id] + $baris));
        });
    }

    public function hapus(string $id): void
    {
        // presensi yang sudah tercatat tetap ada: jadwal_id menjadi kosong, slot_asal dan jamnya dipertahankan
        if (DB::table('jadwal')->where('id', $id)->delete() === 0) {
            $this->tolak(404, 'Jam pelajaran ini sudah dihapus. Muat ulang halaman.');
        }
    }

    /** @return array{id: string, k: string, r: string, hari: int, mulai: string, selesai: string} */
    public static function bentuk(object $j): array
    {
        return ['id' => $j->id, 'k' => $j->mapel_id, 'r' => $j->rombel_id, 'hari' => (int) $j->hari,
            'mulai' => substr((string) $j->mulai, 0, 5), 'selesai' => substr((string) $j->selesai, 0, 5)];
    }

    private function mapelAktif(): Builder
    {
        return DB::table('mapel')->join('pengaturan', function ($join): void {
            $join->on('pengaturan.tahun_ajaran', '=', 'mapel.tahun_ajaran')
                ->on('pengaturan.semester', '=', 'mapel.semester')->where('pengaturan.id', 1);
        });
    }

    /** Sama dengan mapelUntukRombel() di core/layout.js. */
    private function untukRombel(object $mapel, object $rombel): bool
    {
        if ($mapel->rombel_id !== null) {
            return $mapel->rombel_id === $rombel->id;
        }

        return mb_strtolower(trim($mapel->nama_kelas)) === mb_strtolower($rombel->nama)
            || DB::table('mapel_anggota')->where('mapel_id', $mapel->id)
                ->whereIn('siswa_id', DB::table('rombel_anggota')->where('rombel_id', $rombel->id)->select('siswa_id'))->exists();
    }

    /**
     * J2 (kelas yang sama) didahulukan dari J3 (guru yang sama); hanya jadwal semester aktif yang dibandingkan (J4).
     *
     * @param  array<string, mixed>  $baru
     */
    private function periksaBentrok(?string $id, array $baru, object $mapel): void
    {
        $lain = $this->mapelAktif()->join('jadwal', 'jadwal.mapel_id', '=', 'mapel.id')
            ->leftJoin('pengguna', 'pengguna.id', '=', 'mapel.guru_id')
            ->where('jadwal.hari', $baru['hari'])->where('jadwal.mulai', '<', $baru['selesai'])->where('jadwal.selesai', '>', $baru['mulai'])
            ->when($id !== null, fn (Builder $q) => $q->where('jadwal.id', '!=', $id))
            ->orderBy('jadwal.mulai')
            ->get(['jadwal.mulai', 'jadwal.selesai', 'jadwal.rombel_id', 'mapel.rombel_id as rombel_mapel', 'mapel.mapel',
                'mapel.nama_kelas', 'mapel.guru_id', 'pengguna.nama as guru']);
        $jam = fn (string $t): string => substr($t, 0, 5);
        $sekelas = $lain->first(fn (object $x): bool => ($x->rombel_mapel ?? $x->rombel_id) === $baru['rombel_id']);
        if ($sekelas) {
            $this->gagal('mulai', "Bentrok dengan {$sekelas->mapel} ({$jam($sekelas->mulai)}–{$jam($sekelas->selesai)}) di kelas ini.");
        }
        $guru = $lain->first(fn (object $x): bool => $x->guru_id !== null && $x->guru_id === $mapel->guru_id);
        if ($guru) {
            $this->gagal('mulai', "{$guru->guru} sudah mengajar {$guru->mapel} di {$guru->nama_kelas} pada jam itu.");
        }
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
