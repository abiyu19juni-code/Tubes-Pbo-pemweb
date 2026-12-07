<?php

namespace App\Services;

use App\Models\Sandi;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class ImporCadanganTugas
{
    private const BAGIAN = [
        'set' => ['tahun', 'sem'],
        'users' => ['id', 'u', 'n', 'p', 'ph', 'r', 'anak'],
        'classes' => ['id', 'nama', 'mapel', 'guru', 'members', 'tahun', 'sem', 'kkm'],
        'tugas' => ['id', 'k', 'judul', 'desk', 'tenggat', 'max', 'file'],
        'kumpul' => ['id', 't', 's', 'teks', 'link', 'file', 'waktu', 'dinilaiPada', 'st', 'terlambat', 'nilai', 'fb'],
    ];

    public function impor(array $data, bool $izinkanSebagian): array
    {
        $lewati = array_keys(array_filter(array_diff_key($data, self::BAGIAN), fn ($baris): bool => ! empty($baris)));
        foreach (self::BAGIAN as $bagian => $kolom) {
            $entri = $bagian === 'set' ? [$data[$bagian] ?? []] : ($data[$bagian] ?? []);
            foreach (is_array($entri) ? $entri : [] as $baris) {
                if (is_array($baris)) {
                    foreach (array_diff_key($baris, array_flip($kolom)) as $nama => $nilai) {
                        if ($nilai !== null && $nilai !== [] && $nilai !== '') {
                            $lewati[] = $bagian.'.'.$nama;
                        }
                    }
                }
            }
        }
        $lewati = array_values(array_unique($lewati));
        if ($lewati && ! $izinkanSebagian) {
            $this->tolak('cadangan', 'Cadangan memuat bagian di luar alur tugas: '.implode(', ', $lewati).'.');
        }

        $id = ['required', 'string', 'max:32', 'regex:/^[A-Za-z0-9_-]+$/D'];
        $waktu = ['required', 'date'];
        $semester = Rule::in(['Ganjil', 'Genap']);
        $tahun = 'regex:/^\d{4}\/\d{4}$/D';
        $isian = Validator::make($data, [
            'set' => ['required', 'array'],
            'set.tahun' => ['required', $tahun],
            'set.sem' => ['required', $semester],
            'users' => ['required', 'array', 'list'],
            'users.*.id' => [...$id, 'distinct:ignore_case'],
            'users.*.u' => ['required', 'string', 'max:50', 'distinct:ignore_case', 'regex:/^[^\s]+$/uD'],
            'users.*.n' => ['required', 'string', 'max:100'],
            // ph: hash sandi dari ekspor Kelola Data; p: sandi teks dari cadangan browser lama
            'users.*.p' => ['required_without:users.*.ph', 'nullable', 'string'],
            'users.*.ph' => ['nullable', 'string', 'max:255'],
            'users.*.r' => ['required', Rule::in(['admin', 'guru', 'siswa', 'ortu'])],
            'users.*.anak' => ['nullable', 'array', 'list'],
            'users.*.anak.*' => $id,
            'classes' => ['present', 'array', 'list'],
            'classes.*.id' => [...$id, 'distinct:ignore_case'],
            'classes.*.nama' => ['required', 'string', 'max:50'],
            'classes.*.mapel' => ['required', 'string', 'max:80'],
            'classes.*.guru' => $id,
            'classes.*.members' => ['present', 'array', 'list'],
            'classes.*.members.*' => $id,
            'classes.*.tahun' => ['nullable', $tahun],
            'classes.*.sem' => ['nullable', $semester],
            'classes.*.kkm' => ['nullable', 'integer', 'between:1,100'],
            'tugas' => ['sometimes', 'array', 'list'],
            'tugas.*.id' => [...$id, 'distinct:ignore_case'],
            'tugas.*.k' => $id,
            'tugas.*.judul' => ['required', 'string', 'max:150'],
            'tugas.*.desk' => ['nullable', 'string'],
            'tugas.*.tenggat' => $waktu,
            'tugas.*.max' => ['required', 'integer', 'between:1,100'],
            'tugas.*.file' => ['nullable', 'string', 'max:255'],
            'kumpul' => ['sometimes', 'array', 'list'],
            'kumpul.*.id' => [...$id, 'distinct:ignore_case'],
            'kumpul.*.t' => $id,
            'kumpul.*.s' => $id,
            'kumpul.*.teks' => ['nullable', 'string'],
            'kumpul.*.link' => ['nullable', 'url:http,https', 'max:500'],
            'kumpul.*.file' => ['nullable', 'string', 'max:255'],
            'kumpul.*.waktu' => $waktu,
            'kumpul.*.dinilaiPada' => ['nullable', 'date'],
            'kumpul.*.st' => ['required', Rule::in(['terkumpul', 'terlambat', 'sudah dinilai'])],
            'kumpul.*.terlambat' => ['nullable', 'boolean'],
            'kumpul.*.nilai' => ['nullable', 'integer', 'between:0,100'],
            'kumpul.*.fb' => ['nullable', 'string'],
        ])->validate();

        $akun = collect($isian['users'])->keyBy('id');
        if (! $akun->contains('r', 'admin')) {
            $this->tolak('users', 'Cadangan perlu memiliki akun admin.');
        }
        $mapel = collect($isian['classes'])->keyBy('id');
        $tugas = collect($isian['tugas'] ?? [])->keyBy('id');
        $jawaban = $isian['kumpul'] ?? [];
        $lampiranHilang = 0;

        DB::transaction(function () use ($isian, $akun, $mapel, $tugas, $jawaban, &$lampiranHilang): void {
            if (DB::table('pengaturan')->exists() || DB::table('pengguna')->exists()) {
                $this->tolak('cadangan', 'Impor alur tugas hanya tersedia pada basis data ELMA kosong.');
            }
            $periode = $isian['set'];
            DB::table('pengaturan')->insert(['id' => 1, 'tahun_ajaran' => $periode['tahun'], 'semester' => $periode['sem']]);

            foreach ($akun as $sumber) {
                if (isset($sumber['p'])) {
                    Sandi::validasiBaru($sumber['p'], 'users', 6);
                }
                $hash = isset($sumber['p']) ? Hash::make($sumber['p']) : $sumber['ph'];
                if (Hash::info($hash)['algoName'] === 'unknown') {
                    $this->tolak('users', "Sandi akun {$sumber['u']} dalam cadangan tidak valid.");
                }
                DB::table('pengguna')->insert([
                    'id' => $sumber['id'],
                    'username' => strtolower($sumber['u']),
                    'nama' => $sumber['n'],
                    'peran' => $sumber['r'],
                    'password_hash' => $hash,
                ]);
            }
            foreach ($akun as $sumber) {
                foreach (array_unique($sumber['anak'] ?? []) as $siswa) {
                    if ($sumber['r'] !== 'ortu' || ($akun->get($siswa)['r'] ?? null) !== 'siswa') {
                        $this->tolak('users', 'Salah satu hubungan orang tua dan siswa tidak valid.');
                    }
                    DB::table('orang_tua_anak')->insert(['ortu_id' => $sumber['id'], 'siswa_id' => $siswa]);
                }
            }
            foreach ($mapel as $sumber) {
                if (($akun->get($sumber['guru'])['r'] ?? null) !== 'guru') {
                    $this->tolak('classes', 'Salah satu pengampu mata pelajaran tidak valid.');
                }
                DB::table('mapel')->insert([
                    'id' => $sumber['id'],
                    'nama_kelas' => $sumber['nama'],
                    'mapel' => $sumber['mapel'],
                    'guru_id' => $sumber['guru'],
                    'tahun_ajaran' => ($sumber['tahun'] ?? '') ?: $periode['tahun'],
                    'semester' => ($sumber['sem'] ?? '') ?: $periode['sem'],
                    'kkm' => $sumber['kkm'] ?? 75,
                ]);
                foreach (array_unique($sumber['members']) as $siswa) {
                    if (($akun->get($siswa)['r'] ?? null) !== 'siswa') {
                        $this->tolak('classes', 'Salah satu anggota mata pelajaran bukan akun siswa.');
                    }
                    DB::table('mapel_anggota')->insert(['mapel_id' => $sumber['id'], 'siswa_id' => $siswa]);
                }
            }

            foreach ($tugas as $sumber) {
                if (! $mapel->has($sumber['k'])) {
                    $this->tolak('tugas', 'Salah satu tugas tidak memiliki mata pelajaran yang valid.');
                }
                $file = ($sumber['file'] ?? '') ?: null;
                $lampiranHilang += (int) ($file !== null);
                DB::table('tugas')->insert([
                    'id' => $sumber['id'], 'mapel_id' => $sumber['k'], 'judul' => $sumber['judul'],
                    'deskripsi' => $sumber['desk'] ?? '', 'tenggat' => $this->waktu($sumber['tenggat']),
                    'nilai_maks' => $sumber['max'], 'lampiran_nama' => $file,
                ]);
            }
            $pasangan = [];
            foreach ($jawaban as $sumber) {
                $asal = $tugas->get($sumber['t']);
                if (! $asal || ($akun->get($sumber['s'])['r'] ?? null) !== 'siswa') {
                    $this->tolak('kumpul', 'Salah satu jawaban tidak memiliki tugas atau siswa yang valid.');
                }
                $kunci = $sumber['t'].'|'.$sumber['s'];
                if (isset($pasangan[$kunci])) {
                    $this->tolak('kumpul', 'Cadangan memuat dua jawaban untuk siswa dan tugas yang sama.');
                }
                $pasangan[$kunci] = true;
                $nilai = $sumber['nilai'] ?? null;
                if (($sumber['st'] === 'sudah dinilai') !== ($nilai !== null) || ($nilai !== null && $nilai > $asal['max'])) {
                    $this->tolak('kumpul', 'Salah satu nilai tidak sesuai dengan status atau batas nilai tugas.');
                }
                $waktu = $this->waktu($sumber['waktu']);
                $terlambat = (bool) ($sumber['terlambat'] ?? ($sumber['st'] === 'terlambat' || $waktu > $this->waktu($asal['tenggat'])));
                $file = ($sumber['file'] ?? '') ?: null;
                $lampiranHilang += (int) ($file !== null);
                DB::table('jawaban')->insert([
                    'id' => $sumber['id'], 'tugas_id' => $sumber['t'], 'siswa_id' => $sumber['s'],
                    'teks' => $sumber['teks'] ?? null, 'tautan' => $sumber['link'] ?? null, 'berkas_nama' => $file,
                    'dikumpulkan_at' => $waktu, 'terlambat' => $terlambat,
                    'status' => $nilai !== null ? 'sudah dinilai' : ($terlambat ? 'terlambat' : 'terkumpul'),
                    'nilai' => $nilai, 'umpan_balik' => $sumber['fb'] ?? null,
                    'dinilai_at' => isset($sumber['dinilaiPada']) ? $this->waktu($sumber['dinilaiPada']) : null,
                ]);
            }
        });

        return [
            'akun' => $akun->count(), 'mapel' => $mapel->count(), 'tugas' => $tugas->count(), 'jawaban' => count($jawaban),
            'lampiranHilang' => $lampiranHilang, 'lewati' => $lewati,
        ];
    }

    private function waktu(string $waktu): string
    {
        return Carbon::parse($waktu, 'Asia/Jakarta')->utc()->toDateTimeString();
    }

    private function tolak(string $kolom, string $pesan): never
    {
        throw ValidationException::withMessages([$kolom => $pesan]);
    }
}
