<?php

namespace App\Models;

final class OrangTua extends Pengguna
{
    /** @var list<string>|null */
    private ?array $anak = null;

    public function __construct(private readonly Akun $akun)
    {
        parent::__construct($akun->id);
    }

    public function siswaDipantau(): array
    {
        return $this->anak ??= $this->akun->idAnak();
    }
}
