<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Foundation\Auth\User as Authenticatable;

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
}
