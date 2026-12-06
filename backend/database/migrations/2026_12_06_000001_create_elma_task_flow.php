<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sessions', function (Blueprint $table): void {
            $table->string('user_id', 32)->nullable()->change();
        });

        Schema::create('pengaturan', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
            $table->char('tahun_ajaran', 9);
            $table->enum('semester', ['Ganjil', 'Genap']);
        });

        Schema::create('pengguna', function (Blueprint $table): void {
            $table->string('id', 32)->primary();
            $table->string('username', 50)->unique();
            $table->string('password_hash');
            $table->string('nama', 100);
            $table->enum('peran', ['admin', 'guru', 'siswa', 'ortu']);
            $table->dateTime('login_pertama')->nullable();
            $table->dateTime('login_terakhir')->nullable();
            $table->dateTime('dibuat_at')->useCurrent();
        });

        Schema::create('orang_tua_anak', function (Blueprint $table): void {
            $table->string('ortu_id', 32);
            $table->string('siswa_id', 32);
            $table->primary(['ortu_id', 'siswa_id']);
            $table->foreign('ortu_id')->references('id')->on('pengguna')->cascadeOnDelete();
            $table->foreign('siswa_id')->references('id')->on('pengguna')->cascadeOnDelete();
        });

        Schema::create('mapel', function (Blueprint $table): void {
            $table->string('id', 32)->primary();
            $table->string('nama_kelas', 50);
            $table->string('mapel', 80);
            $table->string('guru_id', 32);
            $table->char('tahun_ajaran', 9);
            $table->enum('semester', ['Ganjil', 'Genap']);
            $table->unsignedTinyInteger('kkm')->default(75);
            $table->foreign('guru_id')->references('id')->on('pengguna')->restrictOnDelete();
            $table->unique(['nama_kelas', 'mapel', 'tahun_ajaran', 'semester'], 'mapel_unik_per_periode');
            $table->index(['tahun_ajaran', 'semester']);
        });

        Schema::create('mapel_anggota', function (Blueprint $table): void {
            $table->string('mapel_id', 32);
            $table->string('siswa_id', 32);
            $table->primary(['mapel_id', 'siswa_id']);
            $table->foreign('mapel_id')->references('id')->on('mapel')->cascadeOnDelete();
            $table->foreign('siswa_id')->references('id')->on('pengguna')->cascadeOnDelete();
        });

        Schema::create('tugas', function (Blueprint $table): void {
            $table->string('id', 32)->primary();
            $table->string('mapel_id', 32);
            $table->string('judul', 150);
            $table->text('deskripsi');
            $table->dateTime('tenggat');
            $table->unsignedTinyInteger('nilai_maks')->default(100);
            $table->string('lampiran_nama')->nullable();
            $table->string('lampiran_path')->nullable();
            $table->unsignedInteger('versi')->default(0);
            $table->foreign('mapel_id')->references('id')->on('mapel')->cascadeOnDelete();
        });

        Schema::create('jawaban', function (Blueprint $table): void {
            $table->string('id', 32)->primary();
            $table->string('tugas_id', 32);
            $table->string('siswa_id', 32);
            $table->text('teks')->nullable();
            $table->string('tautan', 500)->nullable();
            $table->string('berkas_nama')->nullable();
            $table->string('berkas_path')->nullable();
            $table->dateTime('dikumpulkan_at');
            $table->boolean('terlambat');
            $table->enum('status', ['terkumpul', 'terlambat', 'sudah dinilai']);
            $table->unsignedTinyInteger('nilai')->nullable();
            $table->text('umpan_balik')->nullable();
            $table->dateTime('dinilai_at')->nullable();
            $table->unsignedInteger('versi')->default(0);
            $table->unique(['tugas_id', 'siswa_id']);
            $table->foreign('tugas_id')->references('id')->on('tugas')->cascadeOnDelete();
            $table->foreign('siswa_id')->references('id')->on('pengguna')->cascadeOnDelete();
        });

        Schema::create('notifikasi', function (Blueprint $table): void {
            $table->string('id', 32)->primary();
            $table->string('penerima_id', 32);
            $table->string('mapel_id', 32);
            $table->string('pesan', 500);
            $table->string('tujuan', 20);
            $table->boolean('dibaca')->default(false);
            $table->dateTime('dibuat_at')->useCurrent();
            $table->foreign('penerima_id')->references('id')->on('pengguna')->cascadeOnDelete();
            $table->foreign('mapel_id')->references('id')->on('mapel')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        foreach (['notifikasi', 'jawaban', 'tugas', 'mapel_anggota', 'mapel', 'orang_tua_anak', 'pengguna', 'pengaturan'] as $table) {
            Schema::dropIfExists($table);
        }

        DB::table('sessions')->whereNotNull('user_id')->select('id', 'user_id')->chunkById(200, function ($sessions): void {
            $akunElma = $sessions->reject(function (object $session): bool {
                $id = ltrim((string) $session->user_id, '0');

                return $id === '' || (ctype_digit($id) && (strlen($id) < 20 || (strlen($id) === 20 && strcmp($id, '18446744073709551615') <= 0)));
            });
            DB::table('sessions')->whereIn('id', $akunElma->pluck('id'))->update(['user_id' => null]);
        });
        Schema::table('sessions', function (Blueprint $table): void {
            $table->unsignedBigInteger('user_id')->nullable()->change();
        });
    }
};
