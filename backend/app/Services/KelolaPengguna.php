<?php

namespace App\Services;

use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * Kelola akun oleh admin (docs/aturan-bisnis.md bagian 2). Nama kolom galat mengikuti field frontend
 * (n, u, p, r, nis, tgl, hp, email, hub, anak, rombel, kelas) agar formulir menyorot isian yang tepat.
 */
final class KelolaPengguna
{
    public const PERAN = ['siswa', 'guru', 'ortu'];

    public function __construct(private readonly PenyimpananLampiran $penyimpanan) {}

    /**
     * @param  array<string, mixed>  $isian
     */
    public function simpan(array $isian, ?string $id): string
    {
        $set = $this->semester();

        return DB::transaction(function () use ($isian, $id, $set): string {
            $lama = $id ? DB::table('pengguna')->where('id', $id)->lockForUpdate()->first() : null;
            if ($id && ! $lama) {
                $this->tolak(404, 'Akun ini sudah tidak ada. Muat ulang halaman.');
            }
            if ($lama?->peran === 'admin') {
                $this->tolak(403, 'Akun admin tidak diubah dari halaman ini.');
            }
            if ($lama && array_key_exists('versi', $isian) && (int) $isian['versi'] !== (int) $lama->versi) {
                $this->tolak(409, 'Akun ini baru saja diubah admin lain. Muat ulang halaman, lalu ulangi.');
            }
            $data = $this->periksa($isian, $id, $lama, $set);
            $id ??= 'u'.bin2hex(random_bytes(8));
            if ($lama) {
                DB::table('pengguna')->where('id', $id)->update($data + ['versi' => $lama->versi + 1]);
            } else {
                DB::table('pengguna')->insert($data + ['id' => $id]);
            }
            DB::table('orang_tua_anak')->where('ortu_id', $id)->delete();
            foreach ($data['peran'] === 'ortu' ? array_unique(array_map('strval', (array) $isian['anak'])) : [] as $anak) {
                DB::table('orang_tua_anak')->insert(['ortu_id' => $id, 'siswa_id' => $anak]);
            }
            $this->aturKelas($id, $data['peran'] === 'siswa' ? (string) ($isian['rombel'] ?? '') : '',
                $data['peran'] === 'siswa' ? (array) ($isian['kelas'] ?? []) : [], $set);

            return $id;
        });
    }

    /**
     * [U12] guru yang mengampu atau pernah menjadi wali ditolak. [U13] data siswa ikut terhapus lewat kunci asing;
     * [U14] tulisan tetap tersimpan (penulis_id menjadi NULL). Berkas dihapus setelah transaksi berhasil.
     */
    public function hapus(string $id): void
    {
        $berkas = DB::transaction(function () use ($id): array {
            $akun = DB::table('pengguna')->where('id', $id)->lockForUpdate()->first();
            if (! $akun) {
                $this->tolak(404, 'Akun ini sudah tidak ada. Muat ulang halaman.');
            }
            if ($akun->peran === 'admin') {
                $this->tolak(403, 'Akun admin tidak dihapus dari halaman ini.');
            }
            $mapel = DB::table('mapel')->where('guru_id', $id)->count();
            if ($mapel > 0) {
                $this->gagal('id', "{$akun->nama} masih mengampu {$mapel} mata pelajaran. Ganti guru pengampu atau hapus mata pelajarannya dulu di menu Mata Pelajaran.");
            }
            $wali = $this->rombelWali($id)->all();
            if ($wali !== []) {
                $this->gagal('id', "{$akun->nama} masih tercatat sebagai wali kelas ".implode(', ', $wali).'. Akun ini diperlukan untuk rapor kelas tersebut.');
            }
            $berkas = DB::table('jawaban')->where('siswa_id', $id)->whereNotNull('berkas_path')->pluck('berkas_path')->all();
            if ($akun->foto_path) {
                $berkas[] = $akun->foto_path;
            }
            DB::table('pengguna')->where('id', $id)->delete();

            return $berkas;
        });
        foreach ($berkas as $path) {
            $this->penyimpanan->hapus($path);
        }
    }

    /**
     * [U16]–[U18] Baris CSV yang sudah dipisah di browser. Siswa diproses lebih dulu agar kolom anak milik orang tua
     * bisa merujuk siswa di berkas yang sama. Password kosong dibuatkan acak dan dikembalikan sekali di respons.
     *
     * @param  list<array<string, string>>  $baris
     * @return array{dibuat: list<array{n: string, u: string, p: string, r: string}>, gagal: list<array{no: int, akun: string, pesan: string}>, peringatan: list<array{no: int, akun: string, pesan: string}>}
     */
    public function impor(array $baris): array
    {
        $set = $this->semester();
        usort($baris, fn (array $a, array $b): int => ($this->peranCsv($a) === 'ortu') <=> ($this->peranCsv($b) === 'ortu'));
        $hasil = ['dibuat' => [], 'gagal' => [], 'peringatan' => []];

        DB::transaction(function () use ($baris, $set, &$hasil): void {
            foreach ($baris as $b) {
                $no = (int) ($b['no'] ?? 0);
                $nama = trim((string) ($b['nama'] ?? ''));
                $username = trim((string) ($b['username'] ?? ''));
                $peran = $this->peranCsv($b);
                $password = trim((string) ($b['password'] ?? '')) ?: $this->sandiAcak();
                $isian = [
                    'n' => $nama, 'u' => $username, 'r' => $peran, 'p' => $password,
                    'nis' => trim((string) ($b['nis'] ?? '')), 'hp' => trim((string) ($b['hp'] ?? '')),
                    'email' => trim((string) ($b['email'] ?? '')), 'hub' => strtolower(trim((string) ($b['hubungan'] ?? ''))),
                    'anak' => [],
                ];
                try {
                    if ($nama === '' || $username === '') {
                        $this->gagal('u', 'nama dan username wajib diisi');
                    }
                    if (! in_array($peran, self::PERAN, true)) {
                        $this->gagal('r', 'peran harus siswa, guru, atau ortu');
                    }
                    if ($peran === 'ortu') {
                        foreach (preg_split('/[|\/]/', (string) ($b['anak'] ?? '')) as $anak) {
                            $anak = trim($anak);
                            if ($anak === '') {
                                continue;
                            }
                            $siswa = DB::table('pengguna')->where('peran', 'siswa')->whereRaw('LOWER(username) = ?', [mb_strtolower($anak)])->value('id');
                            $isian['anak'][] = $siswa ?? $this->gagal('anak', 'kolom anak harus berisi username siswa yang sudah ada (pisahkan beberapa anak dengan |)');
                        }
                    }
                    $data = $this->periksa($isian, null, null, $set, true);
                } catch (ValidationException $galat) {
                    $hasil['gagal'][] = ['no' => $no, 'akun' => $username ?: $nama, 'pesan' => $galat->validator->errors()->first()];

                    continue;
                }
                $id = 'u'.bin2hex(random_bytes(8));
                DB::table('pengguna')->insert($data + ['id' => $id]);
                foreach ($isian['anak'] as $anak) {
                    DB::table('orang_tua_anak')->insert(['ortu_id' => $id, 'siswa_id' => $anak]);
                }
                $hasil['dibuat'][] = ['n' => $nama, 'u' => $username, 'p' => $password, 'r' => $peran];
                $namaRombel = trim((string) ($b['rombel'] ?? ''));
                if ($peran === 'siswa' && $namaRombel !== '') {
                    $rombel = DB::table('rombel')->where('tahun_ajaran', $set['tahun'])->whereRaw('LOWER(nama) = ?', [mb_strtolower($namaRombel)])->value('id');
                    if ($rombel) {
                        $this->aturKelas($id, $rombel, [], $set);
                    } else {
                        $hasil['peringatan'][] = ['no' => $no, 'akun' => $username, 'pesan' => "Kelas “{$namaRombel}” tidak ditemukan. Atur kelas melalui Ubah pengguna."];
                    }
                }
            }
        });

        return $hasil;
    }

    /**
     * Validasi [U1]–[U6] dan kunci peran guru [U11]. Kembalikan kolom tabel pengguna yang siap disimpan.
     *
     * @param  array<string, mixed>  $isian
     * @param  array{tahun: string, sem: string}  $set
     * @return array<string, mixed>
     */
    private function periksa(array $isian, ?string $id, ?object $lama, array $set, bool $impor = false): array
    {
        $teks = fn (string $kunci, int $maks): ?string => ($nilai = trim((string) ($isian[$kunci] ?? ''))) === '' ? null : mb_substr($nilai, 0, $maks);
        $peran = (string) ($isian['r'] ?? '');
        $nama = $teks('n', 100);
        $username = trim((string) ($isian['u'] ?? ''));
        $password = (string) ($isian['p'] ?? '');
        $sebut = fn (string $kalimat): string => $impor ? lcfirst(rtrim($kalimat, '.')) : $kalimat;

        if (! in_array($peran, self::PERAN, true)) {
            $this->gagal('r', $sebut('Peran harus siswa, guru, atau orang tua.'));
        }
        if ($lama?->peran === 'guru' && $peran !== 'guru' && ($alasan = $this->alasanKunciGuru($lama->id, $set)) !== '') {
            $this->gagal('r', $alasan);
        }
        if ($nama === null) {
            $this->gagal('n', 'Isi nama lengkap.');
        }
        if ($username === '' || preg_match('/\s/u', $username) || mb_strlen($username) > 50) {
            $this->gagal('u', $sebut($impor ? 'Username tidak boleh mengandung spasi.' : 'Isi username tanpa spasi.'));
        }
        if (DB::table('pengguna')->whereRaw('LOWER(username) = ?', [mb_strtolower($username)])->when($id, fn ($q) => $q->where('id', '<>', $id))->exists()) {
            $this->gagal('u', $sebut('Username sudah dipakai.'));
        }
        if (! $id && $password === '') {
            $this->gagal('p', 'Isi password untuk akun baru.');
        }
        if ($password !== '' && (mb_strlen($password) < 6 || mb_strlen($password) > 4096)) {
            $this->gagal('p', $sebut($impor ? 'Password minimal 6 karakter (atau kosongkan agar dibuatkan otomatis).' : 'Password minimal 6 karakter.'));
        }
        $nis = $teks('nis', 30);
        if ($nis !== null && DB::table('pengguna')->where('nis_nip', $nis)->when($id, fn ($q) => $q->where('id', '<>', $id))->exists()) {
            $this->gagal('nis', $sebut(($peran === 'guru' ? 'NIP' : 'NIS')." {$nis} sudah dipakai akun lain."));
        }
        $hp = $teks('hp', 20);
        if ($hp !== null && strlen(preg_replace('/^0/', '62', preg_replace('/\D/', '', $hp))) < 10) {
            $this->gagal('hp', $sebut('Nomor HP tidak valid. Contoh: 081234567890.'));
        }
        $email = $teks('email', 120);
        if ($email !== null && filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            $this->gagal('email', $sebut('Email tidak valid. Contoh: nama@sekolah.sch.id.'));
        }
        $tanggal = $teks('tgl', 10);
        if ($tanggal !== null) {
            $lahir = \DateTimeImmutable::createFromFormat('!Y-m-d', $tanggal);
            if ($lahir === false || $lahir->format('Y-m-d') !== $tanggal) {
                $this->gagal('tgl', 'Tanggal lahir tidak valid.');
            }
            if ($tanggal > Carbon::now('Asia/Jakarta')->toDateString()) {
                $this->gagal('tgl', 'Tanggal lahir tidak boleh di masa depan.');
            }
        }
        $jk = in_array($isian['jk'] ?? null, ['L', 'P'], true) ? $isian['jk'] : null;
        $hubungan = null;
        if ($peran === 'ortu') {
            $anak = array_values(array_unique(array_map('strval', (array) ($isian['anak'] ?? []))));
            if ($anak === [] || DB::table('pengguna')->where('peran', 'siswa')->whereIn('id', $anak)->count() !== count($anak)) {
                $this->gagal('anak', $sebut($impor ? 'Kolom anak harus berisi username siswa yang sudah ada (pisahkan beberapa anak dengan |).' : 'Hubungkan akun orang tua ke minimal satu siswa.'));
            }
            $hubungan = (string) ($isian['hub'] ?? '');
            if (! in_array($hubungan, ['ayah', 'ibu', 'wali'], true)) {
                $this->gagal('hub', $sebut($impor ? 'Kolom hubungan harus ayah, ibu, atau wali.' : 'Pilih ayah, ibu, atau wali.'));
            }
        }

        $data = [
            'nama' => $nama, 'username' => $username, 'peran' => $peran, 'nis_nip' => $nis, 'jenis_kelamin' => $jk,
            'tempat_lahir' => $teks('tmp', 60), 'tanggal_lahir' => $tanggal, 'hp' => $hp, 'email' => $email,
            'alamat' => $teks('alamat', 255), 'hubungan' => $hubungan,
        ];
        if ($password !== '') {
            $data += ['password_hash' => Hash::make($password), 'minta_reset_at' => null];
        }

        return $data;
    }

    /**
     * [K2] satu rombel per semester untuk semester aktif; [K3] mapel rombel semester aktif mengikuti anggotanya;
     * mapel di luar rombel mengikuti centang.
     *
     * @param  list<string>  $kelas
     * @param  array{tahun: string, sem: string}  $set
     */
    private function aturKelas(string $siswa, string $rombel, array $kelas, array $set): void
    {
        if ($rombel !== '' && ! DB::table('rombel')->where('id', $rombel)->where('tahun_ajaran', $set['tahun'])->exists()) {
            $this->gagal('rombel', 'Pilih kelas pada tahun ajaran aktif.');
        }
        $mapelLain = DB::table('mapel')->whereNull('rombel_id')->where('tahun_ajaran', $set['tahun'])->where('semester', $set['sem'])->pluck('id');
        $kelas = array_values(array_unique(array_map('strval', $kelas)));
        if (array_diff($kelas, $mapelLain->all()) !== []) {
            $this->gagal('kelas', 'Pilih mata pelajaran di luar kelas pada semester aktif.');
        }

        $berubah = DB::table('rombel_anggota')->where('siswa_id', $siswa)->where('tahun_ajaran', $set['tahun'])->where('semester', $set['sem'])->pluck('rombel_id')->all();
        if ($berubah !== [$rombel]) {
            DB::table('rombel_anggota')->where('siswa_id', $siswa)->where('tahun_ajaran', $set['tahun'])->where('semester', $set['sem'])->delete();
            if ($rombel !== '') {
                DB::table('rombel_anggota')->insert(['rombel_id' => $rombel, 'siswa_id' => $siswa, 'tahun_ajaran' => $set['tahun'], 'semester' => $set['sem']]);
                $berubah[] = $rombel;
            }
            foreach (array_unique($berubah) as $r) {
                $this->sinkronMapelRombel($r, $set);
            }
        }
        DB::table('mapel_anggota')->where('siswa_id', $siswa)->whereIn('mapel_id', $mapelLain)->delete();
        foreach ($kelas as $k) {
            DB::table('mapel_anggota')->insert(['mapel_id' => $k, 'siswa_id' => $siswa]);
        }
    }

    /**
     * @param  array{tahun: string, sem: string}  $set
     */
    public function sinkronMapelRombel(string $rombel, array $set): void
    {
        $anggota = DB::table('rombel_anggota')->where('rombel_id', $rombel)->where('tahun_ajaran', $set['tahun'])->where('semester', $set['sem'])->pluck('siswa_id');
        foreach (DB::table('mapel')->where('rombel_id', $rombel)->where('tahun_ajaran', $set['tahun'])->where('semester', $set['sem'])->pluck('id') as $mapel) {
            DB::table('mapel_anggota')->where('mapel_id', $mapel)->whereNotIn('siswa_id', $anggota)->delete();
            $ada = DB::table('mapel_anggota')->where('mapel_id', $mapel)->pluck('siswa_id');
            foreach ($anggota->diff($ada) as $siswa) {
                DB::table('mapel_anggota')->insert(['mapel_id' => $mapel, 'siswa_id' => $siswa]);
            }
        }
    }

    /**
     * @param  array{tahun: string, sem: string}  $set
     */
    private function alasanKunciGuru(string $id, array $set): string
    {
        $langkah = [];
        if (DB::table('mapel')->where('guru_id', $id)->where('tahun_ajaran', $set['tahun'])->where('semester', $set['sem'])->exists()) {
            $langkah[] = 'Alihkan guru pengampu di menu Mata Pelajaran.';
        }
        if (DB::table('rombel')->where('wali_id', $id)->where('tahun_ajaran', $set['tahun'])->exists()) {
            $langkah[] = 'Alihkan wali kelas di menu Kelas & Wali Kelas.';
        }
        if ($langkah !== []) {
            return 'Peran masih terkunci karena guru ini punya penugasan aktif. '.implode(' ', $langkah);
        }
        $wali = $this->rombelWali($id);

        return $wali->isEmpty() ? '' : 'Peran terkunci karena guru ini tercatat sebagai wali kelas '.$wali->implode(', ')
            .' di rapor arsip. Buat akun baru bila peran akun ini memang salah.';
    }

    /**
     * @return Collection<int, string> rombel yang pernah diwalikan, "Nama (tahun)"
     */
    private function rombelWali(string $id): Collection
    {
        return DB::table('rombel')->where('wali_id', $id)
            ->orWhereIn('id', DB::table('rombel_wali_semester')->where('wali_id', $id)->select('rombel_id'))
            ->orderBy('tahun_ajaran')->orderBy('nama')->get()
            ->map(fn (object $r): string => "{$r->nama} ({$r->tahun_ajaran})");
    }

    /**
     * @return array{tahun: string, sem: string}
     */
    private function semester(): array
    {
        return (new DataDasar)->semesterAktif() ?? $this->tolak(409, 'Semester aktif belum diatur. Jalankan php artisan db:seed.');
    }

    /**
     * @param  array<string, string>  $baris
     */
    private function peranCsv(array $baris): string
    {
        return str_replace('orang tua', 'ortu', mb_strtolower(trim((string) ($baris['peran'] ?? ''))));
    }

    private function sandiAcak(): string
    {
        return substr(bin2hex(random_bytes(3)), 0, 4).random_int(1000, 9999);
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
