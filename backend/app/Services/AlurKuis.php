<?php

namespace App\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class AlurKuis
{
    public function batas(object $kuis, object $percobaan): Carbon
    {
        return Carbon::parse($percobaan->mulai_at, 'UTC')->addMinutes((int) $kuis->durasi_menit)
            ->min(Carbon::parse($kuis->ditutup, 'UTC'));
    }

    public function soal(string $kuisId): Collection
    {
        return DB::table('kuis_soal')->where('kuis_id', $kuisId)->orderBy('urutan')->get()->keyBy('urutan');
    }

    public function akhiri(object $kuis, object $percobaan): object
    {
        if ($percobaan->selesai_at !== null) {
            return $percobaan;
        }
        $soal = $this->soal($kuis->id);
        $jawaban = DB::table('kuis_jawaban')->where('percobaan_id', $percobaan->id)->pluck('pilihan', 'soal_id');
        $benar = $soal->filter(fn (object $s): bool => $jawaban->get($s->id) !== null && (int) $jawaban->get($s->id) === (int) $s->kunci)->count();
        $percobaan->selesai_at = now()->utc()->min($this->batas($kuis, $percobaan))->toDateTimeString();
        $percobaan->skor = $soal->isEmpty() ? 0 : (int) round(100 * $benar / $soal->count());
        $percobaan->versi++;
        DB::table('kuis_percobaan')->where('id', $percobaan->id)->update([
            'selesai_at' => $percobaan->selesai_at, 'skor' => $percobaan->skor, 'versi' => $percobaan->versi,
        ]);

        return $percobaan;
    }

    public function finalisasiLewatWaktu(string $siswa): void
    {
        $daftar = DB::table('kuis_percobaan')->where('siswa_id', $siswa)->whereNull('selesai_at')->get();
        foreach ($daftar as $awal) {
            $kuis = DB::table('kuis')->where('id', $awal->kuis_id)->first();
            if (! $kuis || now()->lt($this->batas($kuis, $awal))) {
                continue;
            }
            DB::transaction(function () use ($awal): void {
                $kuis = DB::table('kuis')->where('id', $awal->kuis_id)->lockForUpdate()->first();
                $percobaan = DB::table('kuis_percobaan')->where('id', $awal->id)->lockForUpdate()->first();
                if ($kuis && $percobaan && now()->gte($this->batas($kuis, $percobaan))) {
                    $this->akhiri($kuis, $percobaan);
                }
            });
        }
    }
}
