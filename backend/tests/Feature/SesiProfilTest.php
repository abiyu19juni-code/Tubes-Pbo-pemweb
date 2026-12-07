<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class SesiProfilTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        DB::table('pengaturan')->insert(['id' => 1, 'tahun_ajaran' => '2026/2027', 'semester' => 'Ganjil']);
        $akun = fn (string $id, string $peran, array $lain = []) => DB::table('pengguna')->insert([
            'id' => $id, 'username' => $id, 'password_hash' => Hash::make('Sandi-Lama-1'), 'nama' => ucfirst($id), 'peran' => $peran,
        ] + $lain);
        $akun('admin', 'admin');
        $akun('dina', 'siswa', ['nis_nip' => '1001', 'tanggal_lahir' => '2010-05-02']);
        $akun('ortudina', 'ortu', ['hubungan' => 'ibu']);
        DB::table('orang_tua_anak')->insert(['ortu_id' => 'ortudina', 'siswa_id' => 'dina']);
    }

    public function test_sesi_mengirim_profil_dengan_nama_field_frontend_tanpa_rahasia(): void
    {
        $this->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna', null)->assertJsonPath('set.tahun', '2026/2027');
        $this->masuk('ortudina');
        $sesi = $this->getJson('/api/sesi')->assertOk()
            ->assertJsonPath('pengguna.u', 'ortudina')->assertJsonPath('pengguna.r', 'ortu')
            ->assertJsonPath('pengguna.hub', 'ibu')->assertJsonPath('pengguna.anak', ['dina'])
            ->assertJsonPath('pengguna.nl', 1)->assertJsonPath('set.sem', 'Ganjil')->json();
        $this->assertArrayNotHasKey('p', $sesi['pengguna']);
        $this->assertStringNotContainsString('password', json_encode($sesi, JSON_THROW_ON_ERROR));
        $this->assertStringEndsWith('Z', $sesi['pengguna']['last']);

        $this->masuk('dina');
        $this->getJson('/api/profil')->assertOk()->assertJsonPath('nis', '1001')->assertJsonPath('tgl', '2010-05-02')
            ->assertJsonMissingPath('anak');
    }

    public function test_lupa_password_selalu_sama_dan_tidak_berlaku_untuk_admin(): void
    {
        $jawaban = fn (string $username) => $this->postJson('/api/lupa-password', ['username' => $username])->assertOk()->json();
        $this->assertSame($jawaban('tidak-ada'), $jawaban('dina'));
        $jawaban('admin');
        $this->assertNotNull(DB::table('pengguna')->where('id', 'dina')->value('minta_reset_at'));
        $this->assertNull(DB::table('pengguna')->where('id', 'admin')->value('minta_reset_at'));
        $this->assertSame(0, (int) DB::table('pengguna')->where('id', 'dina')->value('versi'));
        $this->postJson('/api/lupa-password', [])->assertUnprocessable()->assertJsonPath('kolom', 'username');
    }

    public function test_username_bukan_teks_ditolak_sebagai_galat_validasi(): void
    {
        foreach (['/api/sesi', '/api/lupa-password'] as $url) {
            foreach ([['dina'], 123, true] as $username) {
                $this->postJson($url, ['username' => $username, 'password' => 'Sandi-Lama-1'])
                    ->assertUnprocessable()
                    ->assertJsonPath('kolom', 'username');
            }
        }
        $this->assertGuest('elma');
        $this->assertDatabaseHas('pengguna', ['id' => 'dina', 'minta_reset_at' => null]);
    }

    public function test_batas_percobaan_dihitung_per_username_dan_tidak_saling_memblokir(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/lupa-password', ['username' => 'dina'])->assertOk();
        }
        $this->postJson('/api/lupa-password', ['username' => 'DINA'])->assertTooManyRequests();
        $this->postJson('/api/lupa-password', ['username' => 'ortudina'])->assertOk();
        $this->masuk('dina');
    }

    public function test_login_juga_dibatasi_per_ip_untuk_banyak_username(): void
    {
        for ($i = 0; $i < 30; $i++) {
            $this->postJson('/api/sesi', ['username' => "tebak{$i}", 'password' => 'Sandi-Lama-1'])->assertUnprocessable();
        }
        $this->postJson('/api/sesi', ['username' => 'dina', 'password' => 'Sandi-Lama-1'])->assertTooManyRequests();
    }

    public function test_batas_ip_reset_password_terpisah_dari_login(): void
    {
        for ($i = 0; $i < 30; $i++) {
            $this->postJson('/api/lupa-password', ['username' => "akun-uji-{$i}"])->assertOk();
        }
        $this->postJson('/api/lupa-password', ['username' => 'dina'])->assertTooManyRequests();
        $this->assertDatabaseHas('pengguna', ['id' => 'dina', 'minta_reset_at' => null]);
        $this->postJson('/api/sesi', ['username' => 'dina', 'password' => 'Sandi-Lama-1'])->assertOk();
    }

    public function test_password_yang_diganti_mengakhiri_sesi_lain_tetapi_tidak_sesi_pengganti(): void
    {
        $this->masuk('dina');
        $this->getJson('/api/profil')->assertOk();
        // admin atau perangkat lain mengganti password dina
        DB::table('pengguna')->where('id', 'dina')->update(['password_hash' => Hash::make('Sandi-Baru-22')]);
        Auth::forgetGuards();
        $this->getJson('/api/profil')->assertUnauthorized();
        Auth::forgetGuards();
        $this->getJson('/api/sesi')->assertJsonPath('pengguna', null);

        $this->masuk('ortudina');
        $this->putJson('/api/profil/password', ['lama' => 'Sandi-Lama-1', 'baru' => 'Sandi-Baru-22', 'ulang' => 'Sandi-Baru-22'])->assertOk();
        Auth::forgetGuards();
        $this->getJson('/api/profil')->assertOk()->assertJsonPath('u', 'ortudina');
    }

    public function test_ganti_password_mengikuti_aturan_dan_menghapus_permintaan_reset(): void
    {
        DB::table('pengguna')->where('id', 'dina')->update(['minta_reset_at' => '2026-12-01 00:00:00']);
        $this->putJson('/api/profil/password', ['lama' => 'x', 'baru' => 'Sandi-Baru-2', 'ulang' => 'Sandi-Baru-2'])->assertUnauthorized();
        $this->masuk('dina');
        $ganti = fn (array $isian, string $kolom) => $this->putJson('/api/profil/password', $isian)
            ->assertUnprocessable()->assertJsonPath('kolom', $kolom);
        $ganti(['lama' => 'salah', 'baru' => 'Sandi-Baru-2', 'ulang' => 'Sandi-Baru-2'], 'lama');
        $ganti(['lama' => 'Sandi-Lama-1', 'baru' => '1234567', 'ulang' => '1234567'], 'baru');
        $ganti(['lama' => 'Sandi-Lama-1', 'baru' => 'Sandi-Lama-1', 'ulang' => 'Sandi-Lama-1'], 'baru');
        $ganti(['lama' => 'Sandi-Lama-1', 'baru' => 'Sandi-Baru-2', 'ulang' => 'Sandi-Lain-3'], 'ulang');

        $this->putJson('/api/profil/password', ['lama' => 'Sandi-Lama-1', 'baru' => 'Sandi-Baru-2', 'ulang' => 'Sandi-Baru-2'])->assertOk();
        $akun = DB::table('pengguna')->where('id', 'dina')->first();
        $this->assertTrue(Hash::check('Sandi-Baru-2', $akun->password_hash));
        $this->assertNull($akun->minta_reset_at);
        $this->assertSame(1, (int) $akun->versi);
    }

    public function test_foto_profil_divalidasi_diganti_dan_dihapus_bersama_berkasnya(): void
    {
        $this->masuk('dina');
        $unggah = fn (UploadedFile $berkas) => $this->post('/api/profil/foto', ['_method' => 'PUT', 'foto' => $berkas], ['Accept' => 'application/json']);
        // PNG 1x1 asli: validasi memeriksa isi berkas, dan ekstensi GD untuk fake()->image() tidak selalu terpasang
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
        $gambar = fn (string $nama, string $isi = '') => UploadedFile::fake()->createWithContent($nama, $png.$isi);
        $unggah(UploadedFile::fake()->createWithContent('foto.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>'))
            ->assertUnprocessable()->assertJsonPath('kolom', 'foto');
        $unggah($gambar('besar.png', str_repeat("\0", 2049 * 1024)))->assertUnprocessable();

        $pertama = $unggah($gambar('a.png'))->assertOk()->json('foto');
        $pathPertama = DB::table('pengguna')->where('id', 'dina')->value('foto_path');
        $kedua = $unggah($gambar('b.png'))->assertOk()->json('foto');
        $pathKedua = DB::table('pengguna')->where('id', 'dina')->value('foto_path');
        $this->assertNotSame($pertama, $kedua);
        Storage::disk('local')->assertMissing($pathPertama);
        Storage::disk('local')->assertExists($pathKedua);

        $this->masuk('ortudina');
        $this->get('/api/foto/dina')->assertOk();
        $this->get('/api/foto/ortudina')->assertNotFound();
        $this->masuk('dina');
        $this->deleteJson('/api/profil/foto')->assertNoContent();
        Storage::disk('local')->assertMissing($pathKedua);
        $this->getJson('/api/profil')->assertJsonMissingPath('foto');
        Auth::guard('elma')->logout();
        $this->getJson('/api/foto/dina')->assertUnauthorized();
    }

    public function test_batas_bcrypt_dihitung_dalam_byte_pada_ganti_password_dan_login(): void
    {
        $this->masuk('dina');
        $batas = str_repeat('é', 36);
        $panjang = $batas.'x';
        $this->putJson('/api/profil/password', ['lama' => 'Sandi-Lama-1', 'baru' => $panjang, 'ulang' => $panjang])
            ->assertUnprocessable()->assertJsonPath('kolom', 'baru');
        $this->putJson('/api/profil/password', ['lama' => 'Sandi-Lama-1', 'baru' => $batas, 'ulang' => $batas])->assertOk();
        $this->deleteJson('/api/sesi')->assertOk();
        $this->postJson('/api/sesi', ['username' => 'dina', 'password' => $panjang])->assertUnprocessable();
        $this->getJson('/api/sesi')->assertJsonPath('pengguna', null);
        $this->postJson('/api/sesi', ['username' => 'dina', 'password' => $batas])->assertOk();
    }

    public function test_laravel_menyajikan_halaman_frontend_dalam_mode_api_tanpa_membuka_berkas_lain(): void
    {
        $this->get('/')->assertOk()->assertSee('<meta name="elma-api" content="1">', false)->assertSee('Masuk | ELMA', false);
        $this->get('/profil.html')->assertOk()->assertSee('elma-api', false)
            ->assertHeader('X-Frame-Options', 'DENY')->assertHeader('Content-Security-Policy', "frame-ancestors 'none'");
        $this->get('/tidakada.html')->assertNotFound();
        $this->get('/assets/js/main.js')->assertOk()->assertHeader('Content-Type', 'text/javascript; charset=utf-8');
        $this->get('/assets/../backend/.env.example')->assertNotFound();
        $this->get('/assets/..%2Fbackend%2F.env.example')->assertNotFound();
    }

    public function test_seeder_membuat_admin_dan_semester_sekali_saja(): void
    {
        DB::table('pengguna')->where('peran', 'admin')->delete();
        DB::table('pengaturan')->delete();
        $this->seed();
        $this->seed();
        $admin = DB::table('pengguna')->where('peran', 'admin')->get();
        $this->assertCount(1, $admin);
        $this->assertTrue(Hash::check('admin123', $admin[0]->password_hash));
        $this->assertDatabaseCount('pengaturan', 1);
    }

    private function masuk(string $username): void
    {
        Auth::forgetGuards();
        $this->postJson('/api/sesi', ['username' => $username, 'password' => 'Sandi-Lama-1'])->assertOk();
    }
}
