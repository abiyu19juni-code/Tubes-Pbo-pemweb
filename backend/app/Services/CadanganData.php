<?php

namespace App\Services;

use Closure;
use Illuminate\Support\Facades\DB;

/**
 * Kelola Data admin: ekspor seluruh basis data ke bentuk cadangan frontend (elma-cadangan versi 1),
 * lalu mengganti seluruh isi basis data dengan cadangan lewat ImporCadanganLengkap.
 * Cadangan dapat menyertakan hash password jika diminta secara eksplisit.
 */
final class CadanganData
{
    /** Tabel ELMA urut anak dulu, agar penghapusan tidak terbentur foreign key. */
    private const TABEL = [
        'catatan_wali', 'pengumuman_sekolah', 'forum_balasan', 'forum_post', 'notifikasi', 'presensi_siswa',
        'presensi_pertemuan', 'kuis_jawaban', 'kuis_percobaan', 'kuis_soal', 'kuis', 'komentar_jawaban',
        'materi_progres', 'materi', 'jadwal', 'jawaban', 'tugas', 'mapel_anggota', 'mapel',
        'rombel_wali_semester', 'rombel_anggota', 'rombel', 'orang_tua_anak', 'pengguna', 'pengaturan',
    ];

    /** Kolom catatan aktivitas: tidak ikut versiData, dan editor selalu memakai nilai terbaru dari database. */
    private const KOLOM_AKTIVITAS = [
        'pengguna' => ['jumlah_login', 'login_pertama', 'login_terakhir', 'minta_reset_at'],
        'notifikasi' => ['dibaca'],
    ];

    /** Penulis yang akunnya sudah dihapus: impor menyimpannya kembali sebagai penulis kosong. */
    private const TANPA_PENULIS = 'terhapus';

    public function __construct(
        private readonly ImporCadanganLengkap $impor,
        private readonly PenyimpananLampiran $penyimpanan,
    ) {}

    public function ekspor(bool $denganBerkas, bool $denganKredensial = false): array
    {
        return DB::transaction(function () use ($denganBerkas, $denganKredensial): array {
            $paket = $this->bacaCadangan($denganBerkas, $denganKredensial);

            return $denganBerkas || $denganKredensial ? $paket : $paket + ['versiData' => $this->versiData()];
        });
    }

    private function bacaCadangan(bool $denganBerkas, bool $denganKredensial): array
    {
        $periode = DB::table('pengaturan')->where('id', 1)->first() ?? abort(409, 'Semester aktif belum diatur.');
        $data = [
            'set' => ['tahun' => $periode->tahun_ajaran, 'sem' => $periode->semester],
            'users' => $this->akun($denganKredensial),
            'classes' => $this->mapel(),
            'rombel' => $this->rombel($periode),
            'jadwal' => DB::table('jadwal')->orderBy('id')->get()->map(fn (object $x): array => [
                'id' => $x->id, 'r' => $x->rombel_id, 'k' => $x->mapel_id, 'hari' => (int) $x->hari,
                'mulai' => substr($x->mulai, 0, 5), 'selesai' => substr($x->selesai, 0, 5),
            ])->all(),
            'presensi' => $this->presensi(),
            'materi' => $this->materi(),
            'tugas' => DB::table('tugas')->orderBy('id')->get()->map(fn (object $x): array => [
                'id' => $x->id, 'k' => $x->mapel_id, 'judul' => $x->judul, 'desk' => $x->deskripsi,
                'tenggat' => $this->waktu($x->tenggat), 'max' => (int) $x->nilai_maks, 'file' => $x->lampiran_nama,
            ])->all(),
            'kumpul' => $this->jawaban(),
            'kuis' => $this->kuis(),
            'kuisJ' => $this->percobaan(),
            'forum' => $this->forum(),
            'pengumuman' => DB::table('pengumuman_sekolah')->orderBy('dibuat_at')->get()->map(fn (object $x): array => [
                'id' => $x->id, 'judul' => $x->judul, 'untuk' => $x->untuk,
            ] + $this->pesan($x))->all(),
            'notif' => DB::table('notifikasi')->orderBy('dibuat_at')->get()->map(fn (object $x): array => [
                'id' => $x->id, 'to' => $x->penerima_id, 'pesan' => $x->pesan, 't' => $this->waktu($x->dibuat_at),
                'ke' => $x->tujuan, 'k' => $x->mapel_id, 'anak' => $x->anak_id, 'pertemuan' => $x->pertemuan_id,
                'baca' => (bool) $x->dibaca, 'key' => $x->kunci_pengingat,
            ])->all(),
            'catatan' => DB::table('catatan_wali')->get()->map(fn (object $x): array => [
                's' => $x->siswa_id, 'tahun' => $x->tahun_ajaran, 'sem' => $x->semester, 'isi' => $x->isi,
                'oleh' => $x->penulis_id, 't' => $this->waktu($x->diperbarui_at),
            ])->all(),
        ];

        return ['format' => 'elma-cadangan', 'versi' => 1, 'data' => $data, 'berkas' => $denganBerkas ? $this->berkas() : []];
    }

    /**
     * Mengganti seluruh data. $berkas null = pertahankan lampiran tersimpan untuk entri yang masih dirujuk.
     * shortcut: semua berkas dimuat ke memori sebagai base64; ganti ke salinan berkas langsung bila lampiran sekolah membesar.
     */
    public function ganti(array $data, ?array $berkas, ?string $versi = null): array
    {
        return $this->gantiData(function (string $versiSekarang) use ($data, $berkas, $versi): array {
            if ($berkas !== null) {
                return $data;
            }
            abort_unless($versi !== null && hash_equals($versiSekarang, $versi), 409,
                'Data telah berubah. Salin draf JSON Anda, lalu muat ulang halaman untuk meninjau data terbaru.');

            return $this->dataEditor($data);
        }, $berkas);
    }

    /** Kosongkan semua data kecuali akun admin dan semester aktif; foto profil ikut dihapus. */
    public function kosongkan(): array
    {
        return $this->gantiData(fn (): array => [
            'set' => (new DataDasar)->semesterAktif() ?? abort(409, 'Semester aktif belum diatur.'),
            'users' => array_values(array_filter($this->akun(true), fn (array $x): bool => $x['r'] === 'admin')),
            'classes' => [],
        ], []);
    }

    /** @param  Closure(string): array  $siapkan */
    private function gantiData(Closure $siapkan, ?array $berkas): array
    {
        [$hasil, $lama] = DB::transaction(function () use ($siapkan, $berkas): array {
            $versiSekarang = $this->versiData(kunci: true);
            $data = $siapkan($versiSekarang);
            $lama = $this->jalurBerkas();
            $pertahankan = $berkas === null;
            $berkas ??= $this->berkas();
            foreach (self::TABEL as $tabel) {
                DB::table($tabel)->delete();
            }

            return [$this->impor->impor($data, $berkas, $pertahankan), $lama];
        });
        foreach ($lama as $path) {
            $this->penyimpanan->hapus($path);
        }

        return $hasil;
    }

    /**
     * Editor memakai kredensial tersimpan jika admin tidak mengisi password baru,
     * dan selalu memakai catatan aktivitas terbaru (login, notifikasi dibaca) untuk baris yang sudah ada.
     */
    private function dataEditor(array $data): array
    {
        if (is_array($data['users'] ?? null)) {
            $sandi = DB::table('pengguna')->pluck('password_hash', 'id');
            $aktivitas = collect($this->akun(false))->keyBy('id');
            foreach ($data['users'] as $i => $akun) {
                if (! is_array($akun) || ! is_string($akun['id'] ?? null)) {
                    continue;
                }
                if (! isset($akun['p']) && ! isset($akun['ph'])) {
                    $data['users'][$i]['ph'] = $sandi->get($akun['id']);
                }
                if ($terbaru = $aktivitas->get($akun['id'])) {
                    foreach (['nl', 'first', 'last', 'minta'] as $kunci) {
                        unset($data['users'][$i][$kunci]);
                        if (isset($terbaru[$kunci])) {
                            $data['users'][$i][$kunci] = $terbaru[$kunci];
                        }
                    }
                }
            }
        }
        if (is_array($data['notif'] ?? null)) {
            $dibaca = DB::table('notifikasi')->pluck('dibaca', 'id');
            foreach ($data['notif'] as $i => $notif) {
                if (is_array($notif) && is_string($notif['id'] ?? null) && $dibaca->has($notif['id'])) {
                    $data['notif'][$i]['baca'] = (bool) $dibaca->get($notif['id']);
                }
            }
        }

        return $data;
    }

    /** Keadaan seluruh tabel ELMA, termasuk versi baris dan rujukan berkas yang tidak diekspor. */
    private function versiData(bool $kunci = false): string
    {
        $hash = hash_init('sha256', HASH_HMAC, (string) config('app.key'));
        foreach (array_reverse(self::TABEL) as $tabel) {
            $query = DB::table($tabel);
            if ($kunci) {
                $query->lockForUpdate();
            }
            $abaikan = array_flip(self::KOLOM_AKTIVITAS[$tabel] ?? []);
            $baris = [];
            foreach ($query->cursor() as $record) {
                $baris[] = hash('sha256', serialize(array_diff_key((array) $record, $abaikan)));
            }
            sort($baris, SORT_STRING);
            hash_update($hash, $tabel."\0".implode('', $baris)."\0");
        }

        return hash_final($hash);
    }

    private function akun(bool $denganKredensial): array
    {
        $anak = DB::table('orang_tua_anak')->get()->groupBy('ortu_id');

        return DB::table('pengguna')->orderBy('id')->get()->map(fn (object $x): array => array_filter([
            'id' => $x->id, 'u' => $x->username, 'n' => $x->nama, 'ph' => $denganKredensial ? $x->password_hash : null, 'r' => $x->peran,
            'anak' => $x->peran === 'ortu' ? $anak->get($x->id, collect())->pluck('siswa_id')->all() : null,
            'nis' => $x->nis_nip, 'jk' => $x->jenis_kelamin, 'tmp' => $x->tempat_lahir, 'tgl' => $x->tanggal_lahir,
            'hp' => $x->hp, 'email' => $x->email, 'alamat' => $x->alamat, 'hub' => $x->hubungan,
            'nl' => (int) $x->jumlah_login, 'first' => $this->waktu($x->login_pertama),
            'last' => $this->waktu($x->login_terakhir), 'minta' => $this->waktu($x->minta_reset_at),
        ], fn ($nilai): bool => $nilai !== null))->all();
    }

    private function mapel(): array
    {
        $anggota = DB::table('mapel_anggota')->get()->groupBy('mapel_id');

        return DB::table('mapel')->orderBy('id')->get()->map(fn (object $x): array => [
            'id' => $x->id, 'nama' => $x->nama_kelas, 'mapel' => $x->mapel, 'guru' => $x->guru_id,
            'members' => $anggota->get($x->id, collect())->pluck('siswa_id')->all(),
            'rombel' => $x->rombel_id, 'tahun' => $x->tahun_ajaran, 'sem' => $x->semester, 'kkm' => (int) $x->kkm,
        ])->all();
    }

    private function rombel(object $periode): array
    {
        $anggota = DB::table('rombel_anggota')->get()->groupBy('rombel_id');
        $wali = DB::table('rombel_wali_semester')->get()->groupBy('rombel_id');

        return DB::table('rombel')->orderBy('id')->get()->map(function (object $x) use ($anggota, $wali, $periode): array {
            $baris = $anggota->get($x->id, collect());
            // dua semester selalu diisi (boleh kosong) agar impor tidak menebak anggota dari mapel
            $perSemester = fn (string $sem): array => $baris->where('semester', $sem)->pluck('siswa_id')->values()->all();

            return [
                'id' => $x->id, 'nama' => $x->nama, 'tingkat' => $x->tingkat, 'tahun' => $x->tahun_ajaran, 'wali' => $x->wali_id,
                'members' => $x->tahun_ajaran === $periode->tahun_ajaran ? $perSemester($periode->semester) : [],
                'anggotaSemester' => ['Ganjil' => $perSemester('Ganjil'), 'Genap' => $perSemester('Genap')],
                'waliSemester' => $wali->get($x->id, collect())->mapWithKeys(fn (object $w): array => [
                    $w->semester => ['id' => $w->wali_id, 'nama' => $w->nama_wali],
                ])->all() ?: null,
            ];
        })->all();
    }

    private function presensi(): array
    {
        $siswa = DB::table('presensi_siswa')->get()->groupBy('pertemuan_id');

        return DB::table('presensi_pertemuan')->orderBy('tanggal')->get()->map(function (object $x) use ($siswa): array {
            $baris = $siswa->get($x->id, collect());

            return [
                'id' => $x->id, 'k' => $x->mapel_id, 'slot' => $x->slot_asal, 'jadwal' => $x->jadwal_id,
                'tgl' => $x->tanggal, 'topik' => $x->topik,
                'jam' => $x->jam_mulai ? ['mulai' => substr($x->jam_mulai, 0, 5), 'selesai' => substr($x->jam_selesai, 0, 5)] : null,
                'data' => $baris->pluck('status', 'siswa_id')->all(),
                'ket' => $baris->whereNotNull('keterangan')->pluck('keterangan', 'siswa_id')->all(),
            ];
        })->all();
    }

    private function materi(): array
    {
        $progres = DB::table('materi_progres')->get()->groupBy('materi_id');

        return DB::table('materi')->orderBy('dibuat_at')->get()->map(function (object $x) use ($progres): array {
            $baris = $progres->get($x->id, collect());

            return [
                'id' => $x->id, 'k' => $x->mapel_id, 'judul' => $x->judul, 'jenis' => $x->jenis,
                'src' => $x->jenis === 'berkas' ? $x->berkas_nama : $x->tautan,
                'done' => $baris->whereNotNull('selesai_at')->pluck('siswa_id')->values()->all(),
                'lihat' => $baris->pluck('siswa_id')->all(),
            ];
        })->all();
    }

    private function jawaban(): array
    {
        $komentar = DB::table('komentar_jawaban')->orderBy('id')->get()->groupBy('jawaban_id');

        return DB::table('jawaban')->orderBy('id')->get()->map(fn (object $x): array => [
            'id' => $x->id, 't' => $x->tugas_id, 's' => $x->siswa_id, 'teks' => $x->teks, 'link' => $x->tautan,
            'file' => $x->berkas_nama, 'waktu' => $this->waktu($x->dikumpulkan_at),
            'dinilaiPada' => $this->waktu($x->dinilai_at), 'st' => $x->status, 'terlambat' => (bool) $x->terlambat,
            'nilai' => $x->nilai === null ? null : (int) $x->nilai, 'fb' => $x->umpan_balik,
            'kom' => $komentar->get($x->id, collect())->map(fn (object $k): array => $this->pesan($k))->values()->all(),
        ])->all();
    }

    private function kuis(): array
    {
        $soal = DB::table('kuis_soal')->orderBy('urutan')->get()->groupBy('kuis_id');

        return DB::table('kuis')->orderBy('id')->get()->map(fn (object $x): array => [
            'id' => $x->id, 'k' => $x->mapel_id, 'judul' => $x->judul, 'buka' => $this->waktu($x->dibuka),
            'tutup' => $this->waktu($x->ditutup), 'durasi' => (int) $x->durasi_menit, 'acak' => (bool) $x->acak,
            'tampilkanNilai' => (bool) $x->tampilkan_nilai, 'izinkanTinjauan' => (bool) $x->izinkan_tinjauan,
            'soal' => $soal->get($x->id, collect())->map(fn (object $s): array => [
                'q' => $s->pertanyaan, 'o' => [$s->opsi_a, $s->opsi_b, $s->opsi_c, $s->opsi_d], 'a' => (int) $s->kunci,
            ])->values()->all(),
        ])->all();
    }

    private function percobaan(): array
    {
        $soal = DB::table('kuis_soal')->orderBy('urutan')->get()->groupBy('kuis_id');
        $jawaban = DB::table('kuis_jawaban')->get()->groupBy('percobaan_id');

        // skor tidak ikut: impor menghitung ulang dari jawaban dan kunci
        return DB::table('kuis_percobaan')->orderBy('id')->get()->map(function (object $x) use ($soal, $jawaban): array {
            $pilihan = $jawaban->get($x->id, collect())->pluck('pilihan', 'soal_id');

            return [
                'id' => $x->id, 'q' => $x->kuis_id, 's' => $x->siswa_id, 'mulai' => $this->waktu($x->mulai_at),
                'selesai' => $this->waktu($x->selesai_at), 'urut' => json_decode($x->urutan_tampil, true),
                'jawab' => $soal->get($x->kuis_id, collect())
                    ->map(fn (object $s): ?int => isset($pilihan[$s->id]) ? (int) $pilihan[$s->id] : null)->values()->all(),
            ];
        })->all();
    }

    private function forum(): array
    {
        $balasan = DB::table('forum_balasan')->orderBy('id')->get()->groupBy('post_id');

        return DB::table('forum_post')->orderBy('dibuat_at')->get()->map(fn (object $x): array => [
            'id' => $x->id, 'k' => $x->mapel_id, 'judul' => $x->judul, 'tipe' => $x->tipe,
            'balas' => $balasan->get($x->id, collect())->map(fn (object $b): array => $this->pesan($b))->values()->all(),
        ] + $this->pesan($x))->all();
    }

    private function pesan(object $x): array
    {
        return ['dari' => $x->penulis_id ?? self::TANPA_PENULIS, 'isi' => $x->isi, 't' => $this->waktu($x->dibuat_at)];
    }

    /** @return array<string, string> kunci berkas cadangan => path penyimpanan */
    private function jalurBerkas(): array
    {
        $foto = DB::table('pengguna')->whereNotNull('foto_path')->pluck('foto_path', 'id')
            ->mapWithKeys(fn ($path, $id): array => ['av:'.$id => $path])->all();

        return $foto
            + DB::table('materi')->whereNotNull('berkas_path')->pluck('berkas_path', 'id')->all()
            + DB::table('tugas')->whereNotNull('lampiran_path')->pluck('lampiran_path', 'id')->all()
            + DB::table('jawaban')->whereNotNull('berkas_path')->pluck('berkas_path', 'id')->all();
    }

    private function berkas(): array
    {
        $hasil = [];
        foreach ($this->jalurBerkas() as $id => $path) {
            $lokal = $this->penyimpanan->jalurLokal($path);
            if ($lokal !== null) {
                $isi = (string) file_get_contents($lokal);
                $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($isi) ?: 'application/octet-stream';
                $hasil[] = ['id' => (string) $id, 'mime' => $mime, 'isi' => base64_encode($isi)];
            }
        }

        return $hasil;
    }

    private function waktu(?string $nilai): ?string
    {
        return KelolaForum::waktu($nilai);
    }
}
