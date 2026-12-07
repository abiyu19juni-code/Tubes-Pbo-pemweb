<?php

namespace App\Models;

use Illuminate\Support\Facades\DB;

final class OrangTua extends Pengguna
{
    /** @var list<string>|null */
    private ?array $anak = null;

    public function siswaDipantau(): array
    {
        return $this->anak ??= DB::table('orang_tua_anak')->where('ortu_id', $this->id)->orderBy('siswa_id')->pluck('siswa_id')->all();
    }
}
