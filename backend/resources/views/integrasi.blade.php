<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>ELMA · Ruang belajar</title>
    <link rel="stylesheet" href="{{ asset('elma-integrasi.css') }}">
    <script defer src="{{ asset('elma-akademik.js') }}"></script>
    <script defer src="{{ asset('elma-integrasi.js') }}"></script>
</head>
<body>
<header class="bar">
    <span class="merek">ELMA</span>
    <button id="keluar" class="sekunder" type="button" hidden>Keluar</button>
</header>
<main id="isi">
    <p id="aplikasi-status" class="pesan" role="status" tabindex="-1">Memuat sesi…</p>
    <section id="masuk-panel" class="kartu masuk" hidden aria-labelledby="masuk-judul">
        <h1 id="masuk-judul">Masuk ke ELMA</h1>
        <form id="masuk">
            <label>Nama pengguna<input name="username" required autocomplete="username" maxlength="50"></label>
            <label>Password<input type="password" name="password" required autocomplete="current-password"></label>
            <button type="submit">Masuk</button>
            <p class="pesan" role="status" tabindex="-1"></p>
        </form>
    </section>
    <section id="ruang" hidden>
        <header class="judul">
            <h1 id="halaman" tabindex="-1"></h1>
            <p id="profil"></p>
        </header>
        <nav id="menu-integrasi" aria-label="Menu ELMA"></nav>
        <div id="konten"></div>
        <div id="akademik" hidden></div>
    </section>
</main>
</body>
</html>
