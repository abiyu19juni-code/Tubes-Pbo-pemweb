<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Support\Facades\DB;

#[Hidden(['password_hash'])]
class Akun extends Authenticatable
{
    protected $table = 'pengguna';

    public $incrementing = false;

    protected $keyType = 'string';

    public $timestamps = false;

    protected function casts(): array
    {
        return ['login_pertama' => 'datetime', 'login_terakhir' => 'datetime'];
    }

    public function getAuthPasswordName(): string
    {
        return 'password_hash';
    }

    /**
     * Profil diri dengan nama field frontend (docs/api-endpoint.md); password_hash dan path berkas tidak pernah ikut.
     * `foto` berisi penanda versi foto agar browser tidak memakai foto lama dari cache.
     *
     * @return array<string, mixed>
     */
    public function profil(): array
    {
        $anak = $this->peran === 'ortu'
            ? DB::table('orang_tua_anak')->where('ortu_id', $this->id)->orderBy('siswa_id')->pluck('siswa_id')->all()
            : null;

        return array_filter([
            'id' => $this->id,
            'u' => $this->username,
            'n' => $this->nama,
            'r' => $this->peran,
            'nis' => $this->nis_nip,
            'jk' => $this->jenis_kelamin,
            'tmp' => $this->tempat_lahir,
            'tgl' => $this->tanggal_lahir ? substr((string) $this->tanggal_lahir, 0, 10) : null,
            'hp' => $this->hp,
            'email' => $this->email,
            'alamat' => $this->alamat,
            'hub' => $this->hubungan,
            'anak' => $anak,
            'first' => $this->login_pertama?->toIso8601ZuluString(),
            'last' => $this->login_terakhir?->toIso8601ZuluString(),
            'nl' => (int) $this->jumlah_login,
            'foto' => $this->foto_path ? substr(sha1($this->foto_path), 0, 12) : null,
        ], fn (mixed $nilai): bool => $nilai !== null);
    }
}
