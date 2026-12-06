<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Data awal ELMA: semester aktif menurut kalender sekolah dan satu akun admin (admin / admin123), sama seperti
 * prototipe. Tidak mengubah apa pun bila admin atau pengaturan sudah ada. Ganti password admin setelah masuk pertama.
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        if (! DB::table('pengaturan')->exists()) {
            $sekarang = Carbon::now('Asia/Jakarta');
            $ganjil = $sekarang->month >= 7;
            $tahun = $ganjil ? $sekarang->year : $sekarang->year - 1;
            DB::table('pengaturan')->insert([
                'id' => 1, 'tahun_ajaran' => $tahun.'/'.($tahun + 1), 'semester' => $ganjil ? 'Ganjil' : 'Genap',
            ]);
        }
        if (! DB::table('pengguna')->where('peran', 'admin')->exists()) {
            DB::table('pengguna')->insert([
                'id' => 'a1', 'username' => 'admin', 'password_hash' => Hash::make('admin123'),
                'nama' => 'Admin Sekolah', 'peran' => 'admin',
            ]);
        }
    }
}
