<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pengguna', function (Blueprint $table): void {
            $table->string('nis_nip', 30)->nullable()->unique();
            $table->enum('jenis_kelamin', ['L', 'P'])->nullable();
            $table->string('tempat_lahir', 60)->nullable();
            $table->date('tanggal_lahir')->nullable();
            $table->string('hp', 20)->nullable();
            $table->string('email', 120)->nullable();
            $table->string('alamat')->nullable();
            $table->enum('hubungan', ['ayah', 'ibu', 'wali'])->nullable();
            $table->dateTime('minta_reset_at')->nullable();
            $table->string('foto_path')->nullable();
            $table->unsignedInteger('jumlah_login')->default(0);
            $table->unsignedInteger('versi')->default(0);
        });
        Schema::create('rombel', function (Blueprint $table): void {
            $this->id($table);
            $table->string('nama', 50);
            $table->string('tingkat', 10);
            $table->char('tahun_ajaran', 9);
            $this->relasi($table, 'wali_id', 'pengguna', 'set null');
            $table->unsignedInteger('versi')->default(0);
            $table->unique(['nama', 'tahun_ajaran']);
            $table->unique(['wali_id', 'tahun_ajaran']);
        });
        Schema::create('rombel_anggota', function (Blueprint $table): void {
            $this->relasi($table, 'rombel_id', 'rombel');
            $this->relasi($table, 'siswa_id', 'pengguna');
            $this->periode($table);
            $table->primary(['rombel_id', 'siswa_id', 'semester']);
            $table->unique(['siswa_id', 'tahun_ajaran', 'semester'], 'satu_rombel_per_semester');
        });
        Schema::create('rombel_wali_semester', function (Blueprint $table): void {
            $this->relasi($table, 'rombel_id', 'rombel');
            $table->enum('semester', ['Ganjil', 'Genap']);
            $this->relasi($table, 'wali_id', 'pengguna', 'restrict', true);
            $table->string('nama_wali', 100)->nullable();
            $table->primary(['rombel_id', 'semester']);
        });
        Schema::table('mapel', function (Blueprint $table): void {
            $this->relasi($table, 'rombel_id', 'rombel', 'set null');
            $table->unsignedInteger('versi')->default(0);
        });
        Schema::create('jadwal', function (Blueprint $table): void {
            $this->id($table);
            $this->relasi($table, 'mapel_id', 'mapel');
            $this->relasi($table, 'rombel_id', 'rombel');
            $table->unsignedTinyInteger('hari');
            $table->time('mulai');
            $table->time('selesai');
            $table->index(['hari', 'rombel_id']);
        });
        Schema::create('materi', function (Blueprint $table): void {
            $this->id($table);
            $this->relasi($table, 'mapel_id', 'mapel');
            $table->string('judul', 150);
            $table->enum('jenis', ['berkas', 'tautan']);
            $table->string('tautan', 500)->nullable();
            $table->string('berkas_nama')->nullable();
            $table->string('berkas_path')->nullable();
            $table->dateTime('dibuat_at')->useCurrent();
        });
        Schema::create('materi_progres', function (Blueprint $table): void {
            $this->relasi($table, 'materi_id', 'materi');
            $this->relasi($table, 'siswa_id', 'pengguna');
            $table->dateTime('dilihat_at');
            $table->dateTime('selesai_at')->nullable();
            $table->primary(['materi_id', 'siswa_id']);
        });
        Schema::table('tugas', function (Blueprint $table): void {
            $table->boolean('tenggat_diingatkan')->default(false);
        });
        Schema::create('komentar_jawaban', function (Blueprint $table): void {
            $table->id();
            $this->relasi($table, 'jawaban_id', 'jawaban');
            $this->pesan($table);
        });
        Schema::create('kuis', function (Blueprint $table): void {
            $this->id($table);
            $this->relasi($table, 'mapel_id', 'mapel');
            $table->string('judul', 150);
            $table->dateTime('dibuka');
            $table->dateTime('ditutup');
            $table->unsignedSmallInteger('durasi_menit');
            $table->boolean('acak')->default(false);
            $table->boolean('tampilkan_nilai')->default(true);
            $table->boolean('izinkan_tinjauan')->default(true);
            $table->unsignedInteger('versi')->default(0);
        });
        Schema::create('kuis_soal', function (Blueprint $table): void {
            $table->id();
            $this->relasi($table, 'kuis_id', 'kuis');
            $table->unsignedSmallInteger('urutan');
            $table->text('pertanyaan');
            foreach (['a', 'b', 'c', 'd'] as $opsi) {
                $table->string('opsi_'.$opsi, 500);
            }
            $table->unsignedTinyInteger('kunci');
            $table->unique(['kuis_id', 'urutan']);
        });
        Schema::create('kuis_percobaan', function (Blueprint $table): void {
            $this->id($table);
            $this->relasi($table, 'kuis_id', 'kuis');
            $this->relasi($table, 'siswa_id', 'pengguna');
            $table->dateTime('mulai_at');
            $table->dateTime('selesai_at')->nullable();
            $table->json('urutan_tampil');
            $table->unsignedTinyInteger('skor')->nullable();
            $table->unsignedInteger('versi')->default(0);
            $table->unique(['kuis_id', 'siswa_id']);
        });
        Schema::create('kuis_jawaban', function (Blueprint $table): void {
            $this->relasi($table, 'percobaan_id', 'kuis_percobaan');
            $table->foreignId('soal_id')->constrained('kuis_soal')->cascadeOnDelete();
            $table->unsignedTinyInteger('pilihan')->nullable();
            $table->primary(['percobaan_id', 'soal_id']);
        });
        Schema::create('presensi_pertemuan', function (Blueprint $table): void {
            $this->id($table);
            $this->relasi($table, 'mapel_id', 'mapel');
            $this->relasi($table, 'jadwal_id', 'jadwal', 'set null');
            $table->string('slot_asal', 32)->nullable();
            $table->string('kunci_slot', 32)->storedAs("COALESCE(slot_asal, '')");
            $table->date('tanggal');
            $table->time('jam_mulai')->nullable();
            $table->time('jam_selesai')->nullable();
            $table->string('topik', 200)->nullable();
            $table->unsignedInteger('versi')->default(0);
            $table->unique(['mapel_id', 'tanggal', 'kunci_slot'], 'satu_pertemuan_per_slot_asal');
            $table->unique(['mapel_id', 'tanggal', 'jadwal_id'], 'satu_pertemuan_per_jadwal');
            $table->index(['mapel_id', 'tanggal', 'jam_mulai', 'jam_selesai'], 'presensi_pencarian_jam');
        });
        Schema::create('presensi_siswa', function (Blueprint $table): void {
            $this->relasi($table, 'pertemuan_id', 'presensi_pertemuan');
            $this->relasi($table, 'siswa_id', 'pengguna');
            $table->enum('status', ['H', 'S', 'I', 'A'])->default('H');
            $table->string('keterangan')->nullable();
            $table->primary(['pertemuan_id', 'siswa_id']);
        });
        Schema::create('forum_post', function (Blueprint $table): void {
            $this->id($table);
            $this->relasi($table, 'mapel_id', 'mapel');
            $table->enum('tipe', ['diskusi', 'pengumuman'])->default('diskusi');
            $table->string('judul', 150);
            $this->pesan($table);
        });
        Schema::create('forum_balasan', function (Blueprint $table): void {
            $table->id();
            $this->relasi($table, 'post_id', 'forum_post');
            $this->pesan($table);
        });
        Schema::create('pengumuman_sekolah', function (Blueprint $table): void {
            $this->id($table);
            $table->string('judul', 150);
            $table->enum('untuk', ['semua', 'guru', 'siswa', 'ortu'])->default('semua');
            $this->pesan($table);
        });
        Schema::table('notifikasi', function (Blueprint $table): void {
            $table->string('mapel_id', 32)->nullable()->change();
            $table->string('tujuan', 20)->nullable()->change();
            $table->string('kunci_pengingat', 100)->nullable();
            $this->relasi($table, 'anak_id', 'pengguna', 'cascade', true);
            $this->relasi($table, 'pertemuan_id', 'presensi_pertemuan', 'set null');
            $table->index(['penerima_id', 'dibaca', 'dibuat_at']);
        });
        Schema::create('catatan_wali', function (Blueprint $table): void {
            $this->relasi($table, 'siswa_id', 'pengguna');
            $this->periode($table);
            $table->text('isi');
            $this->relasi($table, 'penulis_id', 'pengguna', 'set null');
            $table->dateTime('diperbarui_at')->useCurrent();
            $table->unsignedInteger('versi')->default(0);
            $table->primary(['siswa_id', 'tahun_ajaran', 'semester']);
        });
        if (in_array(DB::getDriverName(), ['mariadb', 'mysql'], true)) {
            DB::unprepared('CREATE TRIGGER presensi_slot_asal_baru BEFORE INSERT ON presensi_pertemuan FOR EACH ROW
                SET NEW.slot_asal = COALESCE(NEW.slot_asal, NEW.jadwal_id)');
            DB::unprepared('CREATE TRIGGER presensi_slot_asal_ubah BEFORE UPDATE ON presensi_pertemuan FOR EACH ROW
                SET NEW.slot_asal = COALESCE(OLD.slot_asal, NEW.slot_asal, NEW.jadwal_id)');
        }
    }

    public function down(): void
    {
        Schema::table('notifikasi', function (Blueprint $table): void {
            $table->dropForeign(['penerima_id']);
            $table->dropIndex(['penerima_id', 'dibaca', 'dibuat_at']);
            $table->dropForeign(['anak_id']);
            $table->dropForeign(['pertemuan_id']);
            $table->dropColumn(['anak_id', 'pertemuan_id', 'kunci_pengingat']);
        });
        Schema::table('notifikasi', function (Blueprint $table): void {
            $table->foreign('penerima_id')->references('id')->on('pengguna')->cascadeOnDelete();
        });
        Schema::table('mapel', function (Blueprint $table): void {
            $table->dropForeign(['rombel_id']);
            $table->dropColumn(['rombel_id', 'versi']);
        });
        Schema::table('pengguna', function (Blueprint $table): void {
            $table->dropUnique(['nis_nip']);
            $table->dropColumn(['nis_nip', 'jenis_kelamin', 'tempat_lahir', 'tanggal_lahir', 'hp', 'email',
                'alamat', 'hubungan', 'minta_reset_at', 'foto_path', 'jumlah_login', 'versi']);
        });
        Schema::table('tugas', fn (Blueprint $table) => $table->dropColumn('tenggat_diingatkan'));
        foreach ([
            'catatan_wali', 'pengumuman_sekolah', 'forum_balasan', 'forum_post', 'presensi_siswa',
            'presensi_pertemuan', 'kuis_jawaban', 'kuis_percobaan', 'kuis_soal', 'kuis',
            'komentar_jawaban', 'materi_progres', 'materi', 'jadwal', 'rombel_wali_semester', 'rombel_anggota', 'rombel',
        ] as $nama) {
            Schema::dropIfExists($nama);
        }
    }

    private function id(Blueprint $table): void
    {
        $table->string('id', 32)->primary();
    }

    private function relasi(Blueprint $table, string $kolom, string $tujuan, string $hapus = 'cascade', bool $bolehKosong = false): void
    {
        $table->string($kolom, 32)->nullable($bolehKosong || $hapus === 'set null');
        $table->foreign($kolom)->references('id')->on($tujuan)->onDelete($hapus);
    }

    private function periode(Blueprint $table): void
    {
        $table->char('tahun_ajaran', 9);
        $table->enum('semester', ['Ganjil', 'Genap']);
    }

    private function pesan(Blueprint $table): void
    {
        $this->relasi($table, 'penulis_id', 'pengguna', 'set null');
        $table->text('isi');
        $table->dateTime('dibuat_at')->useCurrent();
    }
};
