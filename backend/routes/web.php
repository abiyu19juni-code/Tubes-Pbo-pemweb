<?php

use App\Http\Controllers\AlurTugasController;
use App\Http\Controllers\HalamanController;
use App\Http\Controllers\KuisController;
use App\Http\Controllers\MapelController;
use App\Http\Controllers\PenggunaController;
use App\Http\Controllers\PresensiController;
use App\Http\Controllers\ProfilController;
use App\Http\Controllers\RaporController;
use App\Http\Controllers\RombelController;
use App\Http\Controllers\SesiController;
use Illuminate\Support\Facades\Route;

Route::get('/', [HalamanController::class, 'halaman']);
Route::get('{nama}.html', [HalamanController::class, 'halaman'])->where('nama', '[a-z]+');
Route::get('assets/{path}', [HalamanController::class, 'aset'])->where('path', '.*');

Route::view('/integrasi', 'integrasi')->name('integrasi');

Route::prefix('api')->group(function (): void {
    Route::get('sesi', [SesiController::class, 'lihat']);
    Route::post('sesi', [SesiController::class, 'masuk'])->middleware('throttle:masuk');
    Route::post('lupa-password', [SesiController::class, 'lupaPassword'])->middleware('throttle:lupa-password');

    Route::middleware('auth:elma')->group(function (): void {
        Route::delete('sesi', [SesiController::class, 'keluar']);
        Route::get('profil', [ProfilController::class, 'lihat']);
        Route::put('profil/password', [ProfilController::class, 'gantiPassword'])->middleware('throttle:ganti-password');
        Route::put('profil/foto', [ProfilController::class, 'gantiFoto']);
        Route::delete('profil/foto', [ProfilController::class, 'hapusFoto']);
        Route::get('foto/{id}', [ProfilController::class, 'foto']);
        Route::get('pengguna', [PenggunaController::class, 'daftar']);
        Route::post('pengguna', [PenggunaController::class, 'buat']);
        Route::post('pengguna/impor', [PenggunaController::class, 'impor']);
        Route::put('pengguna/{id}', [PenggunaController::class, 'ubah']);
        Route::delete('pengguna/{id}', [PenggunaController::class, 'hapus']);
        Route::get('rombel', [PenggunaController::class, 'rombel']);
        Route::post('rombel', [RombelController::class, 'buat']);
        Route::put('rombel/{id}', [RombelController::class, 'ubah']);
        Route::delete('rombel/{id}', [RombelController::class, 'hapus']);
        Route::post('rombel/{id}/mapel', [RombelController::class, 'tambahMapel']);
        Route::get('pengaturan', [RombelController::class, 'pengaturan']);
        Route::put('pengaturan', [RombelController::class, 'gantiSemester']);
        Route::get('mapel', [AlurTugasController::class, 'mapel']);
        Route::post('mapel', [MapelController::class, 'buat']);
        Route::put('mapel/{id}', [MapelController::class, 'ubah']);
        Route::delete('mapel', [MapelController::class, 'hapus']);
        Route::post('mapel/{id}/anggota/{siswa}', [MapelController::class, 'daftarkan']);
        Route::delete('mapel/{id}/anggota/{siswa}', [MapelController::class, 'keluarkan']);
        Route::post('mapel/{id}/anggota/{siswa}/pindah', [MapelController::class, 'pindah']);
        Route::get('tugas', [AlurTugasController::class, 'tugas']);
        Route::post('tugas', [AlurTugasController::class, 'buat']);
        Route::put('tugas/{id}', [AlurTugasController::class, 'ubah']);
        Route::delete('tugas/{id}', [AlurTugasController::class, 'hapus']);
        Route::put('tugas/{id}/nilai', [AlurTugasController::class, 'nilaiBanyak']);
        Route::get('tugas/{id}/berkas.zip', [AlurTugasController::class, 'berkasZip']);
        Route::get('tugas/{id}/lampiran', [AlurTugasController::class, 'lampiran']);
        Route::get('tugas/{id}/jawaban', [AlurTugasController::class, 'jawaban']);
        Route::put('tugas/{id}/jawaban', [AlurTugasController::class, 'kumpul']);
        Route::put('jawaban/{id}/nilai', [AlurTugasController::class, 'nilai']);
        Route::get('jawaban/{id}/berkas', [AlurTugasController::class, 'berkasJawaban']);
        Route::get('jawaban/{id}/komentar', [AlurTugasController::class, 'komentarJawaban']);
        Route::post('jawaban/{id}/komentar', [AlurTugasController::class, 'tambahKomentar']);
        Route::get('riwayat', [AlurTugasController::class, 'riwayat']);
        Route::get('kuis', [KuisController::class, 'daftar']);
        Route::post('kuis', [KuisController::class, 'buat']);
        Route::put('kuis/{id}', [KuisController::class, 'ubah']);
        Route::delete('kuis/{id}', [KuisController::class, 'hapus']);
        Route::post('kuis/{id}/mulai', [KuisController::class, 'mulai']);
        Route::put('kuis/{id}/jawaban', [KuisController::class, 'jawab']);
        Route::post('kuis/{id}/kumpul', [KuisController::class, 'kumpul']);
        Route::get('kuis/{id}/hasil', [KuisController::class, 'hasil']);
        Route::get('kuis/{id}/rekap', [KuisController::class, 'rekap']);
        Route::get('presensi/agenda', [PresensiController::class, 'agenda']);
        Route::get('mapel/{id}/presensi', [PresensiController::class, 'mapel']);
        Route::put('presensi', [PresensiController::class, 'simpan']);
        Route::delete('presensi/{id}', [PresensiController::class, 'hapus']);
        Route::get('presensi/siswa/{id}', [PresensiController::class, 'siswa']);
        Route::get('rapor/pilihan', [RaporController::class, 'pilihan']);
        Route::get('rapor', [RaporController::class, 'lihat']);
        Route::put('rapor/catatan', [RaporController::class, 'catatan']);
    });
});
