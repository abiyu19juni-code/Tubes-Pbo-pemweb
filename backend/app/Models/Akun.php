<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Support\Carbon;

#[Hidden(['password_hash', 'remember_token'])]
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

    /** @return list<string> */
    public function idAnak(): array
    {
        return $this->getConnection()->table('orang_tua_anak')
            ->where('ortu_id', $this->id)->orderBy('siswa_id')->pluck('siswa_id')->all();
    }

    /**
     * Profil diri dengan nama field frontend (docs/api-endpoint.md); password_hash dan path berkas tidak pernah ikut.
     * `foto` berisi penanda versi foto agar browser tidak memakai foto lama dari cache.
     *
     * @return array<string, mixed>
     */
    public function profil(): array
    {
        $anak = $this->peran === 'ortu' ? $this->idAnak() : [];

        return self::bentuk((object) $this->getRawOriginal(), $anak);
    }

    /**
     * Satu baris tabel pengguna dalam bentuk frontend. Dipakai profil diri dan daftar akun admin.
     *
     * @param  list<string>  $anak  siswa yang terhubung (hanya dipakai untuk akun orang tua)
     * @return array<string, mixed>
     */
    public static function bentuk(object $baris, array $anak = []): array
    {
        $waktu = fn (?string $nilai): ?string => $nilai ? Carbon::parse($nilai, 'UTC')->toIso8601ZuluString() : null;

        return array_filter([
            'id' => $baris->id,
            'u' => $baris->username,
            'n' => $baris->nama,
            'r' => $baris->peran,
            'nis' => $baris->nis_nip,
            'jk' => $baris->jenis_kelamin,
            'tmp' => $baris->tempat_lahir,
            'tgl' => $baris->tanggal_lahir ? substr((string) $baris->tanggal_lahir, 0, 10) : null,
            'hp' => $baris->hp,
            'email' => $baris->email,
            'alamat' => $baris->alamat,
            'hub' => $baris->hubungan,
            'anak' => $baris->peran === 'ortu' ? $anak : null,
            'minta' => $waktu($baris->minta_reset_at),
            'first' => $waktu($baris->login_pertama),
            'last' => $waktu($baris->login_terakhir),
            'nl' => (int) $baris->jumlah_login,
            'foto' => $baris->foto_path ? substr(sha1($baris->foto_path), 0, 12) : null,
            'versi' => (int) $baris->versi,
        ], fn (mixed $nilai): bool => $nilai !== null);
    }
}
