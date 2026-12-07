<?php

namespace App\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Throwable;

final class ImporCadanganLengkap
{
    public function __construct(
        private readonly ImporCadanganTugas $dasar,
        private readonly PenyimpananLampiran $penyimpanan,
    ) {}

    /** $abaikanBerkasAsing: lewati berkas yang tidak lagi dirujuk data (Kelola Data mempertahankan lampiran tersimpan). */
    public function impor(array $data, array $berkas, bool $abaikanBerkasAsing = false): array
    {
        $this->validasi($data);
        $referensi = BerkasCadangan::referensi($data);
        $path = [];

        try {
            return DB::transaction(function () use ($data, $berkas, $referensi, $abaikanBerkasAsing, &$path): array {
                $hasil = $this->dasar->impor($data, true);
                foreach ($berkas as $entri) {
                    $id = $entri['id'] ?? null;
                    if ($abaikanBerkasAsing && is_string($id) && ! array_key_exists($id, $referensi)) {
                        continue;
                    }
                    if (! is_string($id) || ! array_key_exists($id, $referensi) || isset($path[$id])) {
                        $this->tolak('berkas', 'Daftar berkas memuat rujukan yang tidak dikenal atau ganda.');
                    }
                    $path[$id] = $this->penyimpanan->simpanIsi(BerkasCadangan::baca($entri, $referensi[$id]));
                }

                $peran = array_column($data['users'], 'r', 'id');
                $this->akunDanRombel($data, $path, $peran);
                $this->jadwalDanPresensi($data, $peran);
                $this->tulisanDanLampiran($data, $path, $peran);
                $this->kuis($data, $peran);

                return array_replace($hasil, [
                    'lewati' => [], 'berkas' => count($path),
                    'lampiranHilang' => count(array_filter(array_diff_key($referensi, $path), fn ($nama): bool => $nama !== null)),
                ]);
            });
        } catch (Throwable $exception) {
            foreach ($path as $file) {
                $this->penyimpanan->hapus($file);
            }

            throw $exception;
        }
    }

    private function validasi(array $data): void
    {
        $id = ['required', 'string', 'max:32', 'regex:/^[A-Za-z0-9_-]+$/D'];
        $idUnik = [...$id, 'distinct:ignore_case'];
        $idOpsional = ['nullable', 'string', 'max:32', 'regex:/^[A-Za-z0-9_-]+$/D'];
        $semester = ['required', 'in:Ganjil,Genap'];
        $tahun = ['required', 'regex:/^\d{4}\/\d{4}$/D'];
        $jam = ['required', 'date_format:H:i'];
        $waktu = ['required', 'date'];
        $judul = ['required', 'string', 'max:150'];
        $isi = ['required', 'string', 'max:5000'];

        $aturan = [
            'set' => ['required', 'array'],
            'set.tahun' => $tahun,
            'set.sem' => $semester,
            'users.*.id' => $idUnik,
            'users.*.nis' => ['nullable', 'string', 'max:30'],
            'users.*.jk' => ['nullable', 'in:L,P'],
            'users.*.tmp' => ['nullable', 'string', 'max:60'],
            'users.*.tgl' => ['nullable', 'date_format:Y-m-d'],
            'users.*.hp' => ['nullable', 'string', 'max:20'],
            'users.*.email' => ['nullable', 'email', 'max:120'],
            'users.*.alamat' => ['nullable', 'string', 'max:255'],
            'users.*.hub' => ['nullable', 'in:ayah,ibu,wali'],
            'users.*.nl' => ['nullable', 'integer', 'min:0'],
            'users.*.first' => ['nullable', 'date'],
            'users.*.last' => ['nullable', 'date'],
            'users.*.minta' => ['nullable', 'date'],
            'classes.*.rombel' => $idOpsional,
            'rombel.*.id' => $idUnik,
            'rombel.*.nama' => ['required', 'string', 'max:50'],
            'rombel.*.tingkat' => ['required', 'string', 'max:10'],
            'rombel.*.tahun' => $tahun,
            'rombel.*.wali' => $idOpsional,
            'rombel.*.members' => ['present', 'array', 'list'],
            'rombel.*.members.*' => $id,
            'rombel.*.anggotaSemester' => ['nullable', 'array:Ganjil,Genap'],
            'rombel.*.anggotaSemester.*' => ['array', 'list'],
            'rombel.*.anggotaSemester.*.*' => $id,
            'rombel.*.waliSemester' => ['nullable', 'array:Ganjil,Genap'],
            'rombel.*.waliSemester.*' => ['nullable', 'array:id,nama'],
            'rombel.*.waliSemester.*.id' => $idOpsional,
            'rombel.*.waliSemester.*.nama' => ['nullable', 'string', 'max:100'],
            'jadwal.*.id' => $idUnik,
            'jadwal.*.r' => $id,
            'jadwal.*.k' => $id,
            'jadwal.*.hari' => ['required', 'integer', 'between:1,6'],
            'jadwal.*.mulai' => $jam,
            'jadwal.*.selesai' => $jam,
            'presensi.*.id' => $idUnik,
            'presensi.*.k' => $id,
            'presensi.*.slot' => $idOpsional,
            'presensi.*.jadwal' => $idOpsional,
            'presensi.*.tgl' => ['required', 'date_format:Y-m-d'],
            'presensi.*.jam' => ['nullable', 'array:mulai,selesai'],
            'presensi.*.jam.mulai' => ['required_with:presensi.*.jam', 'date_format:H:i'],
            'presensi.*.jam.selesai' => ['required_with:presensi.*.jam', 'date_format:H:i'],
            'presensi.*.topik' => ['nullable', 'string', 'max:200'],
            'presensi.*.data' => ['present', 'array'],
            'presensi.*.data.*' => ['required', 'in:H,I,S,A'],
            'presensi.*.ket' => ['nullable', 'array'],
            'presensi.*.ket.*' => ['nullable', 'string', 'max:255'],
            'materi.*.id' => $idUnik,
            'materi.*.k' => $id,
            'materi.*.judul' => $judul,
            'materi.*.jenis' => ['required', 'in:berkas,tautan'],
            'materi.*.src' => ['required', 'string', 'max:500'],
            'materi.*.done' => ['present', 'array', 'list'],
            'materi.*.done.*' => $id,
            'materi.*.lihat' => ['nullable', 'array', 'list'],
            'materi.*.lihat.*' => $id,
            'materi.*.fileId' => $idOpsional,
            'tugas.*.fileId' => $idOpsional,
            'tugas.*.id' => $idUnik,
            'tugas.*.file' => ['nullable', 'string', 'max:255'],
            'kumpul.*.fileId' => $idOpsional,
            'kumpul.*.id' => $idUnik,
            'kumpul.*.file' => ['nullable', 'string', 'max:255'],
            'kumpul.*.kom' => ['nullable', 'array', 'list'],
            'kumpul.*.kom.*.dari' => $id,
            'kumpul.*.kom.*.isi' => $isi,
            'kumpul.*.kom.*.t' => $waktu,
            'forum.*.id' => $idUnik,
            'forum.*.k' => $id,
            'forum.*.dari' => $id,
            'forum.*.judul' => $judul,
            'forum.*.isi' => $isi,
            'forum.*.t' => $waktu,
            'forum.*.tipe' => ['nullable', 'in:diskusi,pengumuman'],
            'forum.*.balas' => ['nullable', 'array', 'list'],
            'forum.*.balas.*.dari' => $id,
            'forum.*.balas.*.isi' => $isi,
            'forum.*.balas.*.t' => $waktu,
            'pengumuman.*.id' => $idUnik,
            'pengumuman.*.dari' => $id,
            'pengumuman.*.judul' => $judul,
            'pengumuman.*.isi' => $isi,
            'pengumuman.*.t' => $waktu,
            'pengumuman.*.untuk' => ['required', 'in:semua,guru,siswa,ortu'],
            'notif.*.id' => $idUnik,
            'notif.*.to' => $id,
            'notif.*.pesan' => ['required', 'string', 'max:500'],
            'notif.*.t' => $waktu,
            'notif.*.ke' => ['nullable', 'string', 'max:20'],
            'notif.*.k' => $idOpsional,
            'notif.*.anak' => $idOpsional,
            'notif.*.pertemuan' => $idOpsional,
            'notif.*.baca' => ['nullable', 'boolean'],
            'notif.*.key' => ['nullable', 'string', 'max:100'],
            'catatan.*.s' => $id,
            'catatan.*.tahun' => $tahun,
            'catatan.*.sem' => $semester,
            'catatan.*.isi' => ['present', 'string', 'max:5000'],
            'catatan.*.oleh' => $idOpsional,
            'catatan.*.t' => ['nullable', 'date'],
            'kuis.*.id' => $idUnik,
            'kuis.*.k' => $id,
            'kuis.*.judul' => $judul,
            'kuis.*.buka' => $waktu,
            'kuis.*.tutup' => $waktu,
            'kuis.*.durasi' => ['required', 'integer', 'between:1,300'],
            'kuis.*.acak' => ['nullable', 'boolean'],
            'kuis.*.tampilkanNilai' => ['nullable', 'boolean'],
            'kuis.*.izinkanTinjauan' => ['nullable', 'boolean'],
            'kuis.*.soal' => ['required', 'array', 'list', 'max:100'],
            'kuis.*.soal.*.q' => $isi,
            'kuis.*.soal.*.o' => ['required', 'array', 'list', 'size:4'],
            'kuis.*.soal.*.o.*' => ['required', 'string', 'max:500'],
            'kuis.*.soal.*.a' => ['required', 'integer', 'between:0,3'],
            'kuisJ.*.id' => $idUnik,
            'kuisJ.*.q' => $id,
            'kuisJ.*.s' => $id,
            'kuisJ.*.mulai' => $waktu,
            'kuisJ.*.selesai' => ['nullable', 'date'],
            'kuisJ.*.jawab' => ['required', 'array', 'list'],
            'kuisJ.*.jawab.*' => ['nullable', 'integer', 'between:0,3'],
            'kuisJ.*.urut' => ['required', 'array', 'list'],
            'kuisJ.*.urut.*' => ['required', 'integer', 'min:0'],
            'kuisJ.*.skor' => ['nullable', 'integer', 'between:0,100'],
        ];
        $koleksi = ['users', 'classes', 'tugas', 'kumpul', 'rombel', 'jadwal', 'presensi', 'materi',
            'kuis', 'kuisJ', 'forum', 'pengumuman', 'notif', 'catatan'];
        foreach ($koleksi as $nama) {
            $aturan[$nama] = ['sometimes', 'array', 'list'];
            $aturan[$nama.'.*'] = ['required', 'array'];
        }
        $aturan['users'] = ['required', 'array', 'list'];
        $aturan['classes'] = ['present', 'array', 'list'];
        if (array_diff(array_keys($data), ['set', ...$koleksi])) {
            $this->tolak('cadangan', 'Ada koleksi cadangan yang belum dikenali.');
        }

        Validator::make($data, $aturan)->validate();
    }

    private function akunDanRombel(array $data, array $path, array $peran): void
    {
        foreach ($data['users'] as $x) {
            DB::table('pengguna')->where('id', $x['id'])->update([
                'nis_nip' => $this->kosong($x['nis'] ?? null), 'jenis_kelamin' => $this->kosong($x['jk'] ?? null),
                'tempat_lahir' => $this->kosong($x['tmp'] ?? $x['ttl'] ?? null),
                'tanggal_lahir' => $this->kosong($x['tgl'] ?? null), 'hp' => $this->kosong($x['hp'] ?? null),
                'email' => $this->kosong($x['email'] ?? null), 'alamat' => $this->kosong($x['alamat'] ?? null),
                'hubungan' => $x['r'] === 'ortu' ? $this->kosong($x['hub'] ?? null) : null,
                'minta_reset_at' => $this->waktu($x['minta'] ?? null), 'login_pertama' => $this->waktu($x['first'] ?? null),
                'login_terakhir' => $this->waktu($x['last'] ?? null), 'jumlah_login' => $x['nl'] ?? (int) isset($x['last']),
                'foto_path' => $path['av:'.$x['id']] ?? null,
            ]);
        }
        $snapshot = [];
        foreach ($data['rombel'] ?? [] as $r) {
            $wali = $this->kosong($r['wali'] ?? null);
            if ($wali !== null) {
                $this->peran($peran, $wali, 'guru', 'rombel');
            }
            DB::table('rombel')->insert([
                'id' => $r['id'], 'nama' => $r['nama'], 'tingkat' => $r['tingkat'], 'tahun_ajaran' => $r['tahun'], 'wali_id' => $wali,
            ]);
            $snapshot[$r['id']] = $r['anggotaSemester'] ?? [];
            foreach ($r['waliSemester'] ?? [] as $sem => $arsip) {
                $id = $arsip['id'] ?? null;
                if ($id !== null) {
                    $this->peran($peran, $id, 'guru', 'rombel');
                }
                DB::table('rombel_wali_semester')->insert([
                    'rombel_id' => $r['id'], 'semester' => $sem, 'wali_id' => $id, 'nama_wali' => $arsip['nama'] ?? null,
                ]);
            }
        }
        $fallback = [];
        foreach ($data['classes'] as $x) {
            $rombel = $this->kosong($x['rombel'] ?? null);
            if ($rombel !== null) {
                DB::table('mapel')->where('id', $x['id'])->update(['rombel_id' => $rombel]);
                $sem = ($x['sem'] ?? '') ?: $data['set']['sem'];
                $fallback[$rombel][$sem] = [...($fallback[$rombel][$sem] ?? []), ...$x['members']];
            }
        }
        foreach ($data['rombel'] ?? [] as $r) {
            foreach (['Ganjil', 'Genap'] as $sem) {
                $aktif = $r['tahun'] === $data['set']['tahun'] && $sem === $data['set']['sem'];
                $anggota = $aktif ? $r['members'] : ($snapshot[$r['id']][$sem] ?? $fallback[$r['id']][$sem] ?? null);
                if ($anggota === null) {
                    continue;
                }
                foreach (array_unique($anggota) as $siswa) {
                    $this->peran($peran, $siswa, 'siswa', 'rombel');
                    DB::table('rombel_anggota')->insert([
                        'rombel_id' => $r['id'], 'siswa_id' => $siswa, 'tahun_ajaran' => $r['tahun'], 'semester' => $sem,
                    ]);
                }
            }
        }
    }

    private function jadwalDanPresensi(array $data, array $peran): void
    {
        $jadwal = $data['jadwal'] ?? [];
        $mapel = DB::table('mapel')->get()->keyBy('id');
        $grup = [];
        foreach ($jadwal as $x) {
            $k = $mapel->get($x['k']);
            if (! $k || $x['mulai'] >= $x['selesai']) {
                $this->tolak('jadwal', 'Mapel atau jam jadwal tidak valid.');
            }
            if ($k->rombel_id && $k->rombel_id !== $x['r']) {
                $this->tolak('jadwal', 'Rombel jadwal tidak sama dengan rombel mapel.');
            }
            foreach (['guru:'.$k->guru_id, 'rombel:'.$x['r']] as $identitas) {
                $kunci = implode('|', [$k->tahun_ajaran, $k->semester, $identitas, $x['hari']]);
                foreach ($grup[$kunci] ?? [] as $sesi) {
                    if ($sesi['mulai'] < $x['selesai'] && $x['mulai'] < $sesi['selesai']) {
                        $this->tolak('jadwal', 'Cadangan memuat jadwal yang bentrok.');
                    }
                }
                $grup[$kunci][] = $x;
            }
            DB::table('jadwal')->insert([
                'id' => $x['id'], 'mapel_id' => $x['k'], 'rombel_id' => $x['r'], 'hari' => $x['hari'],
                'mulai' => $x['mulai'].':00', 'selesai' => $x['selesai'].':00',
            ]);
        }
        $jadwal = collect($jadwal)->sortBy('mulai')->keyBy('id');
        foreach ($data['presensi'] ?? [] as $x) {
            $hari = Carbon::parse($x['tgl'], 'Asia/Jakarta')->isoWeekday();
            $slot = array_key_exists('slot', $x) ? $this->kosong($x['slot'])
                : ($jadwal->first(fn (array $j): bool => $j['k'] === $x['k'] && (int) $j['hari'] === $hari)['id'] ?? null);
            $rujukan = array_key_exists('jadwal', $x) ? $this->kosong($x['jadwal']) : $slot;
            $asal = $jadwal->get($rujukan);
            $jadwalId = $asal && $asal['k'] === $x['k'] ? $rujukan : null;
            if (isset($x['jadwal']) && $rujukan !== null && $jadwalId === null) {
                $this->tolak('presensi', 'Jadwal yang dirujuk presensi tidak ditemukan pada mata pelajarannya.');
            }
            $jam = array_key_exists('jam', $x) ? $x['jam'] : ($jadwalId ? $asal : null);
            if ($jam && $jam['mulai'] >= $jam['selesai']) {
                $this->tolak('presensi', 'Jam pertemuan tidak valid.');
            }
            DB::table('presensi_pertemuan')->insert([
                'id' => $x['id'], 'mapel_id' => $x['k'], 'jadwal_id' => $jadwalId, 'slot_asal' => $slot,
                'tanggal' => $x['tgl'], 'topik' => $x['topik'] ?? null,
                'jam_mulai' => $jam ? $jam['mulai'].':00' : null, 'jam_selesai' => $jam ? $jam['selesai'].':00' : null,
            ]);
            foreach ($x['data'] as $siswa => $status) {
                $this->peran($peran, $siswa, 'siswa', 'presensi');
                DB::table('presensi_siswa')->insert([
                    'pertemuan_id' => $x['id'], 'siswa_id' => $siswa, 'status' => $status, 'keterangan' => $x['ket'][$siswa] ?? null,
                ]);
            }
        }
    }

    private function tulisanDanLampiran(array $data, array $path, array $peran): void
    {
        foreach ($data['materi'] ?? [] as $x) {
            $file = $x['jenis'] === 'berkas';
            if (! $file) {
                Validator::validate(['tautan' => $x['src']], ['tautan' => 'url:http,https']);
            }
            DB::table('materi')->insert([
                'id' => $x['id'], 'mapel_id' => $x['k'], 'judul' => $x['judul'], 'jenis' => $x['jenis'],
                'tautan' => $file ? null : $x['src'], 'berkas_nama' => $file ? $x['src'] : null,
                'berkas_path' => $file ? ($path[BerkasCadangan::kunci($x)] ?? null) : null,
            ]);
            foreach (array_unique([...($x['lihat'] ?? []), ...$x['done']]) as $siswa) {
                $this->peran($peran, $siswa, 'siswa', 'materi');
                DB::table('materi_progres')->insert([
                    'materi_id' => $x['id'], 'siswa_id' => $siswa, 'dilihat_at' => now()->utc(),
                    'selesai_at' => in_array($siswa, $x['done'], true) ? now()->utc() : null,
                ]);
            }
        }
        foreach ($data['tugas'] ?? [] as $x) {
            if (! empty($x['file'])) {
                DB::table('tugas')->where('id', $x['id'])->update(['lampiran_path' => $path[BerkasCadangan::kunci($x)] ?? null]);
            }
        }
        foreach ($data['kumpul'] ?? [] as $x) {
            if (! empty($x['file'])) {
                DB::table('jawaban')->where('id', $x['id'])->update(['berkas_path' => $path[BerkasCadangan::kunci($x)] ?? null]);
            }
            foreach ($x['kom'] ?? [] as $kom) {
                DB::table('komentar_jawaban')->insert($this->pesan($kom, $peran) + ['jawaban_id' => $x['id']]);
            }
        }
        foreach ($data['forum'] ?? [] as $x) {
            DB::table('forum_post')->insert($this->pesan($x, $peran) + [
                'id' => $x['id'], 'mapel_id' => $x['k'], 'judul' => $x['judul'], 'tipe' => $x['tipe'] ?? 'diskusi',
            ]);
            foreach ($x['balas'] ?? [] as $balas) {
                DB::table('forum_balasan')->insert($this->pesan($balas, $peran) + ['post_id' => $x['id']]);
            }
        }
        foreach ($data['pengumuman'] ?? [] as $x) {
            DB::table('pengumuman_sekolah')->insert($this->pesan($x, $peran) + [
                'id' => $x['id'], 'judul' => $x['judul'], 'untuk' => $x['untuk'],
            ]);
        }
        foreach ($data['notif'] ?? [] as $x) {
            DB::table('notifikasi')->insert([
                'id' => $x['id'], 'penerima_id' => $x['to'], 'pesan' => $x['pesan'], 'dibuat_at' => $this->waktu($x['t']),
                'tujuan' => $this->kosong($x['ke'] ?? null), 'mapel_id' => $this->kosong($x['k'] ?? null),
                'anak_id' => $this->kosong($x['anak'] ?? null), 'pertemuan_id' => $this->kosong($x['pertemuan'] ?? null),
                'dibaca' => $x['baca'] ?? false, 'kunci_pengingat' => $this->kosong($x['key'] ?? null),
            ]);
        }
        $catatan = collect($data['catatan'] ?? [])->sortBy(fn (array $x) => $this->waktu($x['t'] ?? null) ?? '')
            ->keyBy(fn (array $x): string => implode('|', [$x['s'], $x['tahun'], $x['sem']]));
        foreach ($catatan as $x) {
            $this->peran($peran, $x['s'], 'siswa', 'catatan');
            DB::table('catatan_wali')->insert([
                'siswa_id' => $x['s'], 'tahun_ajaran' => $x['tahun'], 'semester' => $x['sem'], 'isi' => $x['isi'],
                'penulis_id' => isset($peran[$x['oleh'] ?? '']) ? $x['oleh'] : null,
                'diperbarui_at' => $this->waktu($x['t'] ?? null) ?? now()->utc(),
            ]);
        }
    }

    private function kuis(array $data, array $peran): void
    {
        $soal = [];
        foreach ($data['kuis'] ?? [] as $x) {
            $buka = $this->waktu($x['buka']);
            $tutup = $this->waktu($x['tutup']);
            if ($buka >= $tutup) {
                $this->tolak('kuis', 'Waktu tutup kuis harus setelah waktu buka.');
            }
            DB::table('kuis')->insert([
                'id' => $x['id'], 'mapel_id' => $x['k'], 'judul' => $x['judul'], 'dibuka' => $buka, 'ditutup' => $tutup,
                'durasi_menit' => $x['durasi'], 'acak' => $x['acak'] ?? false,
                'tampilkan_nilai' => $x['tampilkanNilai'] ?? true, 'izinkan_tinjauan' => $x['izinkanTinjauan'] ?? true,
            ]);
            foreach ($x['soal'] as $i => $s) {
                $id = DB::table('kuis_soal')->insertGetId([
                    'kuis_id' => $x['id'], 'urutan' => $i, 'pertanyaan' => $s['q'], 'kunci' => $s['a'],
                    'opsi_a' => $s['o'][0], 'opsi_b' => $s['o'][1], 'opsi_c' => $s['o'][2], 'opsi_d' => $s['o'][3],
                ]);
                $soal[$x['id']][$i] = ['id' => $id, 'kunci' => (int) $s['a']];
            }
        }
        foreach ($data['kuisJ'] ?? [] as $x) {
            $this->peran($peran, $x['s'], 'siswa', 'kuisJ');
            $pertanyaan = $soal[$x['q']] ?? [];
            $urut = array_map('intval', $x['urut']);
            $urutDicek = $urut;
            sort($urutDicek);
            if (! $pertanyaan || $urutDicek !== array_keys($pertanyaan) || count($x['jawab']) !== count($pertanyaan)) {
                $this->tolak('kuisJ', 'Jawaban dan urutan harus cocok dengan soal kuis.');
            }
            $selesai = $this->waktu($x['selesai'] ?? null);
            $benar = 0;
            foreach ($pertanyaan as $i => $p) {
                $benar += (int) ($x['jawab'][$i] !== null && (int) $x['jawab'][$i] === $p['kunci']);
            }
            $skor = $selesai ? (int) round(100 * $benar / count($pertanyaan)) : null;
            if (isset($x['skor']) && (int) $x['skor'] !== $skor) {
                $this->tolak('kuisJ', 'Skor cadangan berbeda dari jawaban dan kunci kuis.');
            }
            DB::table('kuis_percobaan')->insert([
                'id' => $x['id'], 'kuis_id' => $x['q'], 'siswa_id' => $x['s'], 'mulai_at' => $this->waktu($x['mulai']),
                'selesai_at' => $selesai, 'urutan_tampil' => json_encode($urut, JSON_THROW_ON_ERROR), 'skor' => $skor,
            ]);
            foreach ($pertanyaan as $i => $p) {
                DB::table('kuis_jawaban')->insert(['percobaan_id' => $x['id'], 'soal_id' => $p['id'], 'pilihan' => $x['jawab'][$i]]);
            }
        }
    }

    private function pesan(array $data, array $peran): array
    {
        return ['penulis_id' => isset($peran[$data['dari']]) ? $data['dari'] : null,
            'isi' => $data['isi'], 'dibuat_at' => $this->waktu($data['t'])];
    }

    private function peran(array $peran, string|int $id, string $diharapkan, string $bagian): void
    {
        if (($peran[$id] ?? null) !== $diharapkan) {
            $this->tolak($bagian, "Akun {$id} tidak cocok dengan peran {$diharapkan}.");
        }
    }

    private function waktu(?string $waktu): ?string
    {
        return $waktu ? Carbon::parse($waktu, 'Asia/Jakarta')->utc()->toDateTimeString() : null;
    }

    private function kosong(?string $nilai): ?string
    {
        return $nilai === '' ? null : $nilai;
    }

    private function tolak(string $kolom, string $pesan): never
    {
        throw ValidationException::withMessages([$kolom => $pesan]);
    }
}
