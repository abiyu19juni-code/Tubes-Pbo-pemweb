<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // ELMA tidak punya rute bernama "login"; halaman masuk ada di "/". Permintaan /api tetap dibalas JSON 401.
        $middleware->redirectGuestsTo('/');
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
        $exceptions->render(function (ValidationException $exception, Request $request) {
            if ($request->is('api/*')) {
                $kolom = array_key_first($exception->errors());

                return response()->json([
                    'galat' => $exception->errors()[$kolom][0] ?? 'Periksa data yang diisi.',
                    'kolom' => $kolom,
                ], 422);
            }
        });
        // abort(409, 'pesan') dan sejenisnya: pesan dikirim sebagai `galat` seperti galat validasi; tanpa pesan, frontend memakai teks bawaannya
        $exceptions->render(function (HttpExceptionInterface $exception, Request $request) {
            if ($request->is('api/*') && $exception->getMessage() !== '') {
                return response()->json(['galat' => $exception->getMessage()], $exception->getStatusCode(), $exception->getHeaders());
            }
        });
    })->create();
