<?php

namespace App\Services;

use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Rombel (Kelas & Wali Kelas) dan semester aktif milik admin: aturan K1, K1a, K2, K3, K4, K4a, K5, K9, K11, dan R3a
 * di docs/aturan-bisnis.md. Perilakunya sama dengan pages/rombel.js dan pages/data.js pada mode localStorage.
 */
final class KelolaRombel
{
    private const TINGKAT = ['X', 'XI', 'XII'];

    public function __construct(private readonly KelolaPengguna $pengguna) {}

    /**
     * Tambah atau ubah rombel tahun ajaran aktif beserta wali dan anggota semester aktif. Siswa yang dipilih dari
     * rombel lain dipindahkan (K2).
     *
     * @param  array<string, mixed>  $isian  nama, tingkat, wali, members[], versi (saat mengubah)
     * @return array{id: string, dipindah: list<string>}
     */
    public function simpan(array $isian, ?string $id): array
    {
        $set = $this->semester();

        return DB::transaction(function () use ($isian, $id, $set): array {
            $lama = $id === null ? null : $this->rombelAktif($id, $set);
            if ($lama && (int) ($isian['versi'] ?? -1) !== (int) $lama->versi) {
                $this->tolak(409, 'Kelas ini baru saja diubah admin lain. Halaman sudah memuat data terbaru; silakan ulangi.');
            }
            $nama = trim((string) ($isian['nama'] ?? ''));
            if ($nama === '' || mb_strlen($nama) > 50) {
                $this->gagal('nama', 'Isi nama kelas, maksimal 50 karakter.');
            }
            $lain = DB::table('rombel')->where('tahun_ajaran', $set['tahun'])->where('id', '!=', (string) $id);
            if ((clone $lain)->whereRaw('LOWER(nama) = ?', [mb_strtolower($nama)])->exists()) {
                $this->gagal('nama', 'Nama kelas itu sudah dipakai di tahun ajaran ini.');
            }
            $tingkat = (string) ($isian['tingkat'] ?? '');
            if (! in_array($tingkat, self::TINGKAT, true)) {
                $this->gagal('tingkat', 'Pilih tingkat X, XI, atau XII.');
            }
            $wali = (string) ($isian['wali'] ?? '');
            if ($wali !== '') {
                $guru = DB::table('pengguna')->where('id', $wali)->where('peran', 'guru')->first() ?? $this->gagal('wali', 'Pilih wali kelas dari daftar guru.');
                $kelasWali = (clone $lain)->where('wali_id', $wali)->value('nama');
                if ($kelasWali !== null) {
                    $this->gagal('wali', "{$guru->nama} sudah menjadi wali kelas {$kelasWali}. Satu guru hanya menjadi wali satu kelas per tahun ajaran.");
                }
            }
            $anggota = $isian['members'] ?? [];
            if (! is_array($anggota)) {
                $this->gagal('members', 'Pilih siswa dari daftar.');
            }
            $anggota = array_values(array_unique(array_map('strval', $anggota)));
            if (DB::table('pengguna')->whereIn('id', $anggota)->where('peran', 'siswa')->count() !== count($anggota)) {
                $this->gagal('members', 'Sebagian siswa yang dipilih sudah tidak ada. Muat ulang halaman.');
            }

            $data = ['nama' => $nama, 'tingkat' => $tingkat, 'wali_id' => $wali ?: null];
            if ($lama) {
                // Data lama yang sudah berada di Genap belum menyimpan wali Ganjil untuk rapor arsip (R3a)
                if ($lama->wali_id !== $data['wali_id'] && $set['sem'] === 'Genap'
                    && ! DB::table('rombel_wali_semester')->where(['rombel_id' => $id, 'semester' => 'Ganjil'])->exists()
                    && DB::table('mapel')->where(['rombel_id' => $id, 'tahun_ajaran' => $set['tahun'], 'semester' => 'Ganjil'])->exists()) {
                    $this->arsipkanWali($lama, 'Ganjil');
                }
                DB::table('rombel')->where('id', $id)->update($data + ['versi' => $lama->versi + 1]);
            } else {
                $id = 'r'.bin2hex(random_bytes(8));
                DB::table('rombel')->insert($data + ['id' => $id, 'tahun_ajaran' => $set['tahun']]);
            }

            $dipindah = [];
            $periode = ['tahun_ajaran' => $set['tahun'], 'semester' => $set['sem']];
            $asal = DB::table('rombel_anggota')->join('rombel', 'rombel.id', '=', 'rombel_anggota.rombel_id')
                ->join('pengguna', 'pengguna.id', '=', 'rombel_anggota.siswa_id')
                ->where('rombel_anggota.tahun_ajaran', $set['tahun'])->where('rombel_anggota.semester', $set['sem'])
                ->where('rombel_anggota.rombel_id', '!=', $id)->whereIn('rombel_anggota.siswa_id', $anggota)
                ->orderBy('pengguna.nama')->get(['rombel_anggota.rombel_id', 'rombel_anggota.siswa_id', 'rombel.nama as rombel', 'pengguna.nama']);
            foreach ($asal as $baris) {
                $dipindah[] = "{$baris->nama} (dari {$baris->rombel})";
                DB::table('rombel_anggota')->where($periode + ['rombel_id' => $baris->rombel_id, 'siswa_id' => $baris->siswa_id])->delete();
            }
            DB::table('rombel_anggota')->where($periode + ['rombel_id' => $id])->whereNotIn('siswa_id', $anggota)->delete();
            $ada = DB::table('rombel_anggota')->where($periode + ['rombel_id' => $id])->pluck('siswa_id')->all();
            foreach (array_diff($anggota, $ada) as $siswa) {
                DB::table('rombel_anggota')->insert($periode + ['rombel_id' => $id, 'siswa_id' => $siswa]);
            }
            foreach ([$id, ...$asal->pluck('rombel_id')->unique()] as $rombel) {
                $this->pengguna->sinkronMapelRombel($rombel, $set);
            }

            if ($data['wali_id'] !== ($lama->wali_id ?? null)) {
                if ($data['wali_id']) {
                    $this->kabari($data['wali_id'], "Anda menjadi wali kelas {$nama}", 'rapor');
                }
                if ($lama?->wali_id) {
                    $this->kabari($lama->wali_id, "Anda tidak lagi menjadi wali kelas {$nama}", null);
                }
            }

            return ['id' => $id, 'dipindah' => $dipindah];
        });
    }

    /**
     * Hapus rombel (K9): mapelnya tetap ada tanpa rombel, jadwalnya ikut terhapus. Presensi yang memakai jadwal itu
     * mencatat slot dan jam aslinya lebih dulu agar riwayatnya tetap terbaca.
     */
    public function hapus(string $id): void
    {
        $set = $this->semester();
        DB::transaction(function () use ($id, $set): void {
            $this->rombelAktif($id, $set);
            foreach (DB::table('jadwal')->where('rombel_id', $id)->get() as $jadwal) {
                DB::table('presensi_pertemuan')->where('jadwal_id', $jadwal->id)->whereNull('slot_asal')->update(['slot_asal' => $jadwal->id]);
                DB::table('presensi_pertemuan')->where('jadwal_id', $jadwal->id)->whereNull('jam_mulai')
                    ->update(['jam_mulai' => $jadwal->mulai, 'jam_selesai' => $jadwal->selesai]);
            }
            DB::table('rombel')->where('id', $id)->delete();
        });
    }

    /**
     * Buat beberapa mapel sekaligus untuk rombel di semester aktif (K4, K4a, K5). Anggotanya = anggota rombel.
     *
     * @param  array<string, mixed>  $isian  kkm, mapel[{nama, guru}]
     */
    public function tambahMapel(string $id, array $isian): int
    {
        $set = $this->semester();

        return DB::transaction(function () use ($id, $isian, $set): int {
            $rombel = $this->rombelAktif($id, $set);
            $daftar = $isian['mapel'] ?? null;
            if (! is_array($daftar) || $daftar === []) {
                $this->gagal('mapel', 'Centang minimal satu mata pelajaran.');
            }
            if (count($daftar) > 50) {
                $this->gagal('mapel', 'Tambahkan paling banyak 50 mata pelajaran sekaligus.');
            }
            $kkm = min(100, max(1, (int) ($isian['kkm'] ?? 75) ?: 75));
            $dipakai = DB::table('mapel')->where(['tahun_ajaran' => $set['tahun'], 'semester' => $set['sem']])
                ->whereRaw('LOWER(TRIM(nama_kelas)) = ?', [mb_strtolower(trim($rombel->nama))])
                ->pluck('mapel')->map(fn (string $m): string => mb_strtolower(trim($m)))->all();
            $baru = [];
            foreach ($daftar as $baris) {
                $nama = trim((string) (is_array($baris) ? ($baris['nama'] ?? '') : ''));
                $guru = (string) (is_array($baris) ? ($baris['guru'] ?? '') : '');
                if ($nama === '' || mb_strlen($nama) > 80) {
                    $this->gagal('mapel', 'Isi nama mata pelajaran yang dicentang, maksimal 80 karakter.');
                }
                if (! DB::table('pengguna')->where('id', $guru)->where('peran', 'guru')->exists()) {
                    $this->gagal('mapel', "Pilih guru pengampu untuk {$nama}.");
                }
                if (in_array(mb_strtolower($nama), $dipakai, true)) {
                    $this->gagal('mapel', "{$nama} sudah ada di {$rombel->nama}.");
                }
                $dipakai[] = mb_strtolower($nama);
                $baru[] = [$nama, $guru];
            }
            $anggota = DB::table('rombel_anggota')->where(['rombel_id' => $id, 'tahun_ajaran' => $set['tahun'], 'semester' => $set['sem']])->pluck('siswa_id');
            foreach ($baru as [$nama, $guru]) {
                $mapel = 'k'.bin2hex(random_bytes(8));
                DB::table('mapel')->insert([
                    'id' => $mapel, 'nama_kelas' => $rombel->nama, 'mapel' => $nama, 'guru_id' => $guru, 'rombel_id' => $id,
                    'tahun_ajaran' => $set['tahun'], 'semester' => $set['sem'], 'kkm' => $kkm,
                ]);
                DB::table('mapel_anggota')->insert($anggota->map(fn (string $s): array => ['mapel_id' => $mapel, 'siswa_id' => $s])->all());
                $this->kabari($guru, "Anda mengampu {$nama} di {$rombel->nama}", 'kelas', $mapel);
            }

            return count($baru);
        });
    }

    /**
     * Ganti semester aktif (K11). Wali semester yang ditutup disimpan untuk rapor arsip (R3a). Rombel tahun tujuan
     * memakai anggota yang tercatat untuk semester itu, atau menyalin anggota semester lain di tahun yang sama (K2).
     */
    public function gantiSemester(string $tahun, string $sem): void
    {
        if (! preg_match('/^(\d{4})\/(\d{4})$/', $tahun, $cocok) || (int) $cocok[2] !== (int) $cocok[1] + 1) {
            $this->gagal('tahun', 'Isi tahun ajaran dua tahun berurutan, contoh 2026/2027.');
        }
        if (! in_array($sem, ['Ganjil', 'Genap'], true)) {
            $this->gagal('sem', 'Pilih semester Ganjil atau Genap.');
        }
        DB::transaction(function () use ($tahun, $sem): void {
            $lama = DB::table('pengaturan')->where('id', 1)->lockForUpdate()->first() ?? $this->tolak(409, 'Semester aktif belum diatur. Jalankan php artisan db:seed.');
            if ($lama->tahun_ajaran === $tahun && $lama->semester === $sem) {
                $this->gagal('sem', 'Semester aktif tidak berubah.');
            }
            foreach (DB::table('rombel')->where('tahun_ajaran', $lama->tahun_ajaran)->get() as $rombel) {
                $this->arsipkanWali($rombel, $lama->semester);
            }
            $tujuan = ['tahun' => $tahun, 'sem' => $sem];
            foreach (DB::table('rombel')->where('tahun_ajaran', $tahun)->orderBy('nama')->get() as $rombel) {
                $periode = ['rombel_id' => $rombel->id, 'tahun_ajaran' => $tahun];
                if (! DB::table('rombel_anggota')->where($periode + ['semester' => $sem])->exists()) {
                    // siswa yang sudah tercatat di rombel lain pada semester tujuan tidak disalin (satu rombel per semester)
                    $terisi = DB::table('rombel_anggota')->where(['tahun_ajaran' => $tahun, 'semester' => $sem])->select('siswa_id');
                    $salin = DB::table('rombel_anggota')->where($periode)->where('semester', '!=', $sem)->whereNotIn('siswa_id', $terisi)->pluck('siswa_id');
                    DB::table('rombel_anggota')->insert($salin->map(fn (string $s): array => $periode + ['semester' => $sem, 'siswa_id' => $s])->all());
                }
                $arsip = DB::table('rombel_wali_semester')->where(['rombel_id' => $rombel->id, 'semester' => $sem])->first();
                // shortcut: wali arsip yang kini mewalikan rombel lain di tahun yang sama dibiarkan; admin mengaturnya manual
                if ($arsip && $arsip->wali_id !== $rombel->wali_id
                    && ($arsip->wali_id === null || ! DB::table('rombel')->where(['tahun_ajaran' => $tahun, 'wali_id' => $arsip->wali_id])->exists())) {
                    DB::table('rombel')->where('id', $rombel->id)->update(['wali_id' => $arsip->wali_id, 'versi' => $rombel->versi + 1]);
                }
                $this->pengguna->sinkronMapelRombel($rombel->id, $tujuan);
            }
            DB::table('pengaturan')->where('id', 1)->update(['tahun_ajaran' => $tahun, 'semester' => $sem]);
        });
    }

    private function arsipkanWali(object $rombel, string $sem): void
    {
        DB::table('rombel_wali_semester')->updateOrInsert(
            ['rombel_id' => $rombel->id, 'semester' => $sem],
            ['wali_id' => $rombel->wali_id, 'nama_wali' => $rombel->wali_id ? DB::table('pengguna')->where('id', $rombel->wali_id)->value('nama') : null]
        );
    }

    /**
     * Rombel tahun ajaran aktif, dikunci untuk transaksi ini. Rombel tahun lalu hanya untuk rapor arsip.
     *
     * @param  array{tahun: string, sem: string}  $set
     */
    private function rombelAktif(string $id, array $set): object
    {
        $rombel = DB::table('rombel')->where('id', $id)->lockForUpdate()->first() ?? $this->tolak(404, 'Kelas tidak ditemukan. Mungkin sudah dihapus admin lain.');
        if ($rombel->tahun_ajaran !== $set['tahun']) {
            $this->tolak(409, 'Kelas tahun ajaran lain hanya tersimpan untuk rapor arsip dan tidak bisa diubah.');
        }

        return $rombel;
    }

    private function kabari(string $penerima, string $pesan, ?string $tujuan, ?string $mapel = null): void
    {
        DB::table('notifikasi')->insert([
            'id' => bin2hex(random_bytes(16)), 'penerima_id' => $penerima, 'mapel_id' => $mapel, 'pesan' => $pesan, 'tujuan' => $tujuan,
        ]);
    }

    /**
     * @return array{tahun: string, sem: string}
     */
    private function semester(): array
    {
        return (new DataDasar)->semesterAktif() ?? $this->tolak(409, 'Semester aktif belum diatur. Jalankan php artisan db:seed.');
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
