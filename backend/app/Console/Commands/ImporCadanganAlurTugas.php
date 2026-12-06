<?php

namespace App\Console\Commands;

use App\Services\ImporCadanganLengkap;
use App\Services\ImporCadanganTugas;
use Illuminate\Console\Command;
use Illuminate\Database\QueryException;
use Illuminate\Validation\ValidationException;
use JsonException;

final class ImporCadanganAlurTugas extends Command
{
    protected $signature = 'elma:impor-cadangan {path : Berkas JSON dari ELMA} {--lengkap : Pulihkan semua modul dari JSON lama} {--alur-tugas : Izinkan melewati modul di luar alur tugas}';

    protected $description = 'Pulihkan cadangan ELMA ke database kosong';

    public function handle(ImporCadanganTugas $importir, ImporCadanganLengkap $lengkap): int
    {
        $path = $this->argument('path');
        if (! is_file($path) || filesize($path) > 64 * 1024 * 1024) {
            $this->error('Pilih berkas JSON yang dapat dibaca dan berukuran maksimal 64 MB.');

            return self::FAILURE;
        }

        try {
            $teks = file_get_contents($path);
            if ($teks === false) {
                $this->error('Cadangan gagal dibaca.');

                return self::FAILURE;
            }
            $data = json_decode($teks, true, 512, JSON_THROW_ON_ERROR);
            unset($teks);
            if (! is_array($data) || array_is_list($data)) {
                $this->error('Gunakan berkas cadangan dari ELMA.');

                return self::FAILURE;
            }
            $paket = array_key_exists('format', $data);
            if ($paket && (($data['format'] ?? null) !== 'elma-cadangan' || ($data['versi'] ?? null) !== 1
                || ! is_array($data['data'] ?? null) || ! is_array($data['berkas'] ?? null) || ! array_is_list($data['berkas']))) {
                $this->error('Format atau versi paket cadangan ELMA tidak didukung.');

                return self::FAILURE;
            }
            $pulihkanLengkap = $paket || $this->option('lengkap');
            if ($pulihkanLengkap && $this->option('alur-tugas')) {
                $this->error('Pilihan alur tugas hanya berlaku untuk cadangan JSON lama.');

                return self::FAILURE;
            }
            $hasil = $pulihkanLengkap
                ? $lengkap->impor($paket ? $data['data'] : $data, $paket ? $data['berkas'] : [])
                : $importir->impor($data, (bool) $this->option('alur-tugas'));
        } catch (JsonException) {
            $this->error('Isi cadangan tidak dapat dibaca sebagai JSON.');

            return self::FAILURE;
        } catch (ValidationException $exception) {
            foreach ($exception->errors() as $pesan) {
                $this->error($pesan[0]);
            }

            return self::FAILURE;
        } catch (QueryException) {
            $this->error('Relasi atau keunikan data melanggar skema. Impor tidak disimpan.');

            return self::FAILURE;
        }

        $this->info("Dipulihkan {$hasil['akun']} akun, {$hasil['mapel']} mapel, {$hasil['tugas']} tugas, dan {$hasil['jawaban']} jawaban.");
        if (isset($hasil['berkas'])) {
            $this->info("Dipulihkan {$hasil['berkas']} berkas.");
        }
        if ($hasil['lampiranHilang']) {
            $this->warn("Ada {$hasil['lampiranHilang']} lampiran tanpa isi dalam cadangan.");
        }
        if ($hasil['lewati']) {
            $this->warn('Bagian yang dilewati: '.implode(', ', $hasil['lewati']).'.');
        }

        return self::SUCCESS;
    }
}
