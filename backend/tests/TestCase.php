<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Monolog\Handler\NullHandler;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        // jejak audit tidak ditulis ke storage/logs saat tes; CatatAktivitasTest memasang berkasnya sendiri
        config(['logging.channels.aktivitas' => ['driver' => 'monolog', 'handler' => NullHandler::class]]);
    }
}
