<?php

namespace App\Services;

use App\Models\Akun;
use App\Models\NilaiJawaban;
use App\Models\Pengguna;
use Closure;
use DomainException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

final class AlurTugas
{
    public function __construct(private readonly PenyimpananLampiran $lampiran) {}

    public function aktif(object $mapel): bool
    {
        $periode = DB::table('pengaturan')->where('id', 1)->first();

        return $periode && $mapel->tahun_ajaran === $periode->tahun_ajaran && $mapel->semester === $periode->semester;
    }

    public function anggota(string $mapelId, string $siswaId): bool
    {
        return DB::table('mapel_anggota')->where(['mapel_id' => $mapelId, 'siswa_id' => $siswaId])->exists();
    }

    public function tugas(string $id, bool $kunci = false): object
    {
        $query = DB::table('tugas')->join('mapel', 'mapel.id', '=', 'tugas.mapel_id')
            ->select('tugas.*', 'mapel.guru_id', 'mapel.mapel', 'mapel.nama_kelas', 'mapel.tahun_ajaran', 'mapel.semester')
            ->where('tugas.id', $id);
        if ($kunci) {
            $query->lockForUpdate();
        }

        return $query->first() ?? abort(404, 'Tugas tidak ditemukan.');
    }

    public function jawaban(string $id): object
    {
        return DB::table('jawaban')->where('id', $id)->first() ?? abort(404, 'Jawaban tidak ditemukan.');
    }

    public function buat(Akun $akun, array $isian, ?UploadedFile $file): object
    {
        $mapel = DB::table('mapel')->where('id', $isian['k'])->first() ?? abort(404, 'Mata pelajaran tidak ditemukan.');
        abort_unless(Pengguna::dari($akun)->bolehKelolaTugas($mapel->guru_id) && $this->aktif($mapel), 403);

        $id = $this->denganLampiran($file, function (?string $path) use ($akun, $isian, $file): string {
            $mapel = DB::table('mapel')->where('id', $isian['k'])->lockForUpdate()->first()
                ?? abort(404, 'Mata pelajaran tidak ditemukan.');
            abort_unless(Pengguna::dari($akun)->bolehKelolaTugas($mapel->guru_id) && $this->aktif($mapel), 403);

            $tenggat = Carbon::parse($isian['tenggat'])->utc();
            if ($tenggat->lessThanOrEqualTo(now())) {
                throw ValidationException::withMessages(['tenggat' => 'Tenggat harus setelah waktu sekarang.']);
            }

            $id = bin2hex(random_bytes(16));
            DB::table('tugas')->insert([
                'id' => $id,
                'mapel_id' => $mapel->id,
                'judul' => $isian['judul'],
                'deskripsi' => $isian['desk'],
                'tenggat' => $tenggat->toDateTimeString(),
                'nilai_maks' => $isian['max'],
                'lampiran_nama' => $file?->getClientOriginalName(),
                'lampiran_path' => $path,
            ]);
            $anggota = DB::table('mapel_anggota')->where('mapel_id', $mapel->id)->pluck('siswa_id')->all();
            $this->notifikasi($anggota, $mapel->id, 'Tugas baru: '.$isian['judul'], 'tugas');

            return $id;
        });

        return $this->tugas($id);
    }

    public function kumpul(Akun $akun, string $tugasId, array $isian, ?UploadedFile $file): array
    {
        $tugas = $this->tugas($tugasId);
        $this->pastikanBolehKumpul($akun, $tugas);

        $hasil = $this->denganLampiran($file, function (?string $path) use ($akun, $tugasId, $isian, $file): array {
            $tugas = $this->tugas($tugasId, true);
            $this->pastikanBolehKumpul($akun, $tugas);
            $jawaban = DB::table('jawaban')->where(['tugas_id' => $tugasId, 'siswa_id' => $akun->id])->lockForUpdate()->first();

            $versi = $isian['versi'] ?? null;
            if (($jawaban && ($versi === null || (int) $versi !== (int) $jawaban->versi)) || (! $jawaban && $versi !== null)) {
                abort(409, 'Jawaban sudah berubah. Tinjau versi terakhir sebelum mencoba lagi.');
            }

            $sekarang = now()->utc();
            $sesudahTenggat = $sekarang->greaterThan(Carbon::parse($tugas->tenggat, 'UTC'));
            if ($jawaban && ($sesudahTenggat || $jawaban->nilai !== null)) {
                throw ValidationException::withMessages([
                    'teks' => $sesudahTenggat ? 'Jawaban sudah melewati tenggat dan tidak dapat diganti.' : 'Jawaban sudah dinilai.',
                ]);
            }

            $nama = $file?->getClientOriginalName() ?? $jawaban?->berkas_nama;
            $referensi = $path ?? $jawaban?->berkas_path;
            $teks = $isian['teks'] ?? null;
            $tautan = $isian['tautan'] ?? null;
            if ($teks === null && $tautan === null && $referensi === null) {
                throw ValidationException::withMessages(['teks' => 'Isi jawaban, masukkan tautan, atau pilih berkas.']);
            }

            $terlambat = $jawaban ? (bool) $jawaban->terlambat : $sesudahTenggat;
            $data = [
                'teks' => $teks,
                'tautan' => $tautan,
                'berkas_nama' => $nama,
                'berkas_path' => $referensi,
                'dikumpulkan_at' => $sekarang->toDateTimeString(),
                'terlambat' => $terlambat,
                'status' => $terlambat ? 'terlambat' : 'terkumpul',
                'versi' => $jawaban ? $jawaban->versi + 1 : 0,
                'nilai' => null,
                'umpan_balik' => null,
                'dinilai_at' => null,
            ];
            $id = $jawaban?->id ?? bin2hex(random_bytes(16));
            if ($jawaban) {
                DB::table('jawaban')->where('id', $id)->update($data);
            } else {
                DB::table('jawaban')->insert($data + ['id' => $id, 'tugas_id' => $tugasId, 'siswa_id' => $akun->id]);
            }

            return ['id' => $id, 'dibuat' => $jawaban === null, 'berkasLama' => $file ? $jawaban?->berkas_path : null];
        });

        if ($hasil['berkasLama']) {
            $this->lampiran->hapus($hasil['berkasLama']);
        }

        return ['jawaban' => $this->jawaban($hasil['id']), 'dibuat' => $hasil['dibuat']];
    }

    public function beriNilai(Akun $akun, string $id, array $isian): object
    {
        $tugasId = $this->jawaban($id)->tugas_id;

        return DB::transaction(function () use ($akun, $id, $isian, $tugasId): object {
            $tugas = $this->tugas($tugasId, true);
            abort_unless(Pengguna::dari($akun)->bolehKelolaTugas($tugas->guru_id) && $this->aktif($tugas), 403);
            $jawaban = DB::table('jawaban')->where('id', $id)->lockForUpdate()->first() ?? abort(404);

            if ((int) $isian['versi'] !== (int) $jawaban->versi) {
                abort(409, 'Penilaian sudah berubah. Tinjau versi terakhir sebelum mencoba lagi.');
            }

            try {
                $nilai = (new NilaiJawaban((int) $isian['nilai'], (int) $tugas->nilai_maks))->angka();
            } catch (DomainException $exception) {
                throw ValidationException::withMessages(['nilai' => $exception->getMessage()]);
            }

            $umpanBalik = $isian['fb'] ?? null;
            $nilaiBerubah = $jawaban->nilai === null || (int) $jawaban->nilai !== $nilai;

            if (! $nilaiBerubah && $jawaban->umpan_balik === $umpanBalik) {
                return $jawaban;
            }

            DB::table('jawaban')->where('id', $id)->update([
                'nilai' => $nilai,
                'umpan_balik' => $umpanBalik,
                'status' => 'sudah dinilai',
                'dinilai_at' => now()->utc()->toDateTimeString(),
                'versi' => $jawaban->versi + 1,
            ]);
            $ortu = $nilaiBerubah
                ? DB::table('orang_tua_anak')->where('siswa_id', $jawaban->siswa_id)->pluck('ortu_id')->all()
                : [];
            $pesan = $nilaiBerubah ? "Nilai {$tugas->judul}: {$nilai}/{$tugas->nilai_maks}" : "Umpan balik baru untuk {$tugas->judul}";
            $this->notifikasi([$jawaban->siswa_id, ...$ortu], $tugas->mapel_id, $pesan, 'riwayat');

            return $this->jawaban($id);
        });
    }

    private function pastikanBolehKumpul(Akun $akun, object $tugas): void
    {
        abort_unless(
            Pengguna::dari($akun)->bolehKumpul($this->anggota($tugas->mapel_id, $akun->id)) && $this->aktif($tugas),
            403,
        );
    }

    private function denganLampiran(?UploadedFile $file, Closure $simpan): mixed
    {
        $path = $file ? $this->lampiran->simpan($file) : null;

        try {
            return DB::transaction(fn () => $simpan($path));
        } catch (Throwable $exception) {
            if ($path !== null) {
                $this->lampiran->hapus($path);
            }

            throw $exception;
        }
    }

    /** @param list<string> $penerima */
    private function notifikasi(array $penerima, string $mapelId, string $pesan, string $tujuan): void
    {
        foreach (array_chunk($penerima, 100) as $kelompok) {
            DB::table('notifikasi')->insert(array_map(fn (string $id): array => [
                'id' => bin2hex(random_bytes(16)),
                'penerima_id' => $id,
                'mapel_id' => $mapelId,
                'pesan' => $pesan,
                'tujuan' => $tujuan,
            ], $kelompok));
        }
    }
}
