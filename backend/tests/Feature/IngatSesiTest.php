<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

final class IngatSesiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        DB::table('pengguna')->insert([
            'id' => 's1', 'username' => 'dina', 'nama' => 'Dina', 'peran' => 'siswa',
            'password_hash' => Hash::make('Sandi-Uji-2026'),
        ]);
        $this->withCredentials();
    }

    public function test_login_biasa_tanpa_cookie_ingat_dan_menolak_isian_tidak_valid(): void
    {
        $this->masuk(['ingat' => '1'])->assertUnprocessable()->assertJsonPath('kolom', 'ingat');
        $this->masuk(['ingat' => false])->assertOk()->assertCookieMissing($this->namaCookie());
        $this->assertDatabaseHas('pengguna', ['id' => 's1', 'remember_token' => null]);
        $this->tanpaSesi();
        $this->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna', null);
    }

    public function test_sesi_biasa_berakhir_setelah_tiga_puluh_hari_tanpa_aktivitas(): void
    {
        config(['session.driver' => 'database', 'session.lottery' => [0, 1]]);
        $this->freezeSecond();
        $nama = config('session.cookie');
        $cookie = $this->masuk(['ingat' => false])->assertOk()->getCookie($nama, false);
        $this->assertNotNull($cookie);
        $this->assertSame(now()->addDays(30)->getTimestamp(), $cookie->getExpiresTime());

        $this->travel(29)->days();
        $this->app['session.store']->flush();
        Auth::forgetGuards();
        $baru = $this->withUnencryptedCookie($nama, $cookie->getValue())
            ->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna.u', 'dina')->getCookie($nama, false);
        $this->assertNotNull($baru);
        $this->assertSame(now()->addDays(30)->getTimestamp(), $baru->getExpiresTime());

        $this->travel(30)->days();
        $this->travel(1)->minutes();
        $this->app['session.store']->flush();
        Auth::forgetGuards();
        $this->withUnencryptedCookie($nama, $baru->getValue())
            ->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna', null);
    }

    public function test_cookie_ingat_berlaku_tiga_puluh_hari_sejak_aktivitas_terakhir(): void
    {
        $this->freezeSecond();
        $respons = $this->masuk(['ingat' => true])->assertOk()->assertJsonMissingPath('pengguna.remember_token');
        $cookie = $respons->getCookie($this->namaCookie(), false);
        $this->assertNotNull($cookie);
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertSame(now()->addDays(30)->getTimestamp(), $cookie->getExpiresTime());

        $this->tanpaSesi();
        $this->travel(29)->days();
        $baru = $this->withUnencryptedCookie($cookie->getName(), $cookie->getValue())
            ->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna.u', 'dina')
            ->getCookie($cookie->getName(), false);
        $this->assertNotNull($baru);
        $this->assertSame(now()->addDays(30)->getTimestamp(), $baru->getExpiresTime());

        $this->tanpaSesi();
        $this->travel(1)->days();
        $this->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna', null)->assertCookieExpired($cookie->getName());

        $this->tanpaSesi();
        $this->withUnencryptedCookie($baru->getName(), $baru->getValue())
            ->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna.u', 'dina');

        $this->tanpaSesi();
        $this->travel(29)->days();
        $this->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna', null)->assertCookieExpired($baru->getName());
    }

    public function test_keluar_mencabut_token_ingat(): void
    {
        $cookie = $this->masuk(['ingat' => true])->assertOk()->getCookie($this->namaCookie(), false);
        $this->assertNotNull($cookie);

        $this->withUnencryptedCookie($cookie->getName(), $cookie->getValue())
            ->deleteJson('/api/sesi')->assertOk()->assertCookieExpired($cookie->getName());
        $this->tanpaSesi();
        $this->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna', null);
    }

    public function test_password_baru_mengakhiri_sesi_pemulihan_dan_cookie_lama(): void
    {
        $cookie = $this->masuk(['ingat' => true])->assertOk()->getCookie($this->namaCookie(), false);
        $this->assertNotNull($cookie);
        $this->tanpaSesi();
        $this->withUnencryptedCookie($cookie->getName(), $cookie->getValue())
            ->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna.id', 's1');

        DB::table('pengguna')->where('id', 's1')->update(['password_hash' => Hash::make('Sandi-Baru-2026')]);
        Auth::forgetGuards();
        $this->getJson('/api/profil')->assertUnauthorized();
        $this->tanpaSesi();
        $this->getJson('/api/sesi')->assertOk()->assertJsonPath('pengguna', null);
    }

    /** @param array{ingat?: bool|string} $pilihan */
    private function masuk(array $pilihan): TestResponse
    {
        return $this->postJson('/api/sesi', ['username' => 'dina', 'password' => 'Sandi-Uji-2026'] + $pilihan);
    }

    private function tanpaSesi(): void
    {
        Cookie::unqueue($this->namaCookie());
        $this->app['session.store']->invalidate();
        Auth::forgetGuards();
    }

    private function namaCookie(): string
    {
        return Auth::guard('elma')->getRecallerName();
    }
}
