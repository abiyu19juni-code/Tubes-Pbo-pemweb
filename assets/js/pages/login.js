/* Halaman Masuk. Tampilannya ada di index.html */
/* 12 Login */
const wait = ms => new Promise(r => setTimeout(r, ms));
// Alur login sesuai diagram: input -> validasi -> (gagal: pesan error) / (valid: buat sesi sesuai role -> arahkan ke dashboard)
P.login = () => {
    const f = $('#f'),
        u = $('#u'),
        p = $('#p'),
        go = $('#go'),
        gl = $('#gl'),
        eye = $('#eye'),
        nx = sessionStorage.getItem('next'),
        mm = sessionStorage.getItem('msg');
    sessionStorage.removeItem('msg');
    const say = (t, ok) => {
            const e = $('#mt');
            e.hidden = !t;
            e.textContent = t || '';
            e.className = ok ? 'ok' : 'bad';
        },
        clr = () => {
            say('');
            [u, p].forEach(x => x.removeAttribute('aria-invalid'));
        };
    if (mm) say(mm, 1);
    else if (MENU[nx]) say(`Silakan masuk untuk membuka halaman ${MENU[nx][0]}.`, 1);
    u.value = p.value = ''; // kosong: user bebas mengetik akun buatan admin
    // petunjuk akun awal hanya selama password admin bawaan belum diganti
    $('#awal').hidden = !db.users.some(x => x.r === 'admin' && x.u === 'admin' && x.p === 'admin123');
    // Lupa password: permintaan dicatat dan tampil di halaman Data Pengguna milik admin.
    // Pesan sama untuk username ada/tidak ada agar daftar username tidak bisa ditebak dari sini.
    $('#lp').onclick = e => {
        e.preventDefault();
        const un = u.value.trim();
        clr();
        if (!un) {
            u.setAttribute('aria-invalid', 'true');
            u.focus();
            return say('Isi username Anda dulu, lalu klik Lupa password.');
        }
        const x = db.users.find(y => y.u.toLowerCase() === un.toLowerCase() && y.r !== 'admin');
        if (x) {
            x.minta = new Date().toISOString();
            save();
        }
        say(
            `Permintaan reset password untuk "${un}" sudah dikirim ke admin sekolah. Admin akan memberikan password baru kepada Anda.`,
            1
        );
    };
    eye.innerHTML = ic('mata');
    eye.onclick = () => {
        const s = p.type === 'password',
            t = s ? 'Sembunyikan password' : 'Tampilkan password';
        p.type = s ? 'text' : 'password';
        eye.innerHTML = ic(s ? 'mataTutup' : 'mata');
        eye.setAttribute('aria-label', t);
        eye.title = t;
        p.focus();
    };
    p.onkeydown = p.onkeyup = e => {
        $('#caps').hidden = !(e.getModifierState && e.getModifierState('CapsLock'));
    };
    u.oninput = p.oninput = clr;
    f.onsubmit = async e => {
        e.preventDefault();
        clr();
        const miss = [u, p].filter(x => !x.value.trim());
        if (miss.length) {
            miss.forEach(x => x.setAttribute('aria-invalid', 'true'));
            miss[0].focus();
            return say('Isi username dan password terlebih dahulu.');
        }
        go.classList.add('busy');
        go.disabled = true;
        gl.textContent = 'Memeriksa...';
        await wait(450);
        const x = db.users.find(y => y.u.toLowerCase() === u.value.trim().toLowerCase() && y.p === p.value);
        if (!x) {
            go.classList.remove('busy');
            go.disabled = false;
            gl.textContent = 'Masuk';
            f.classList.remove('shake');
            void f.offsetWidth;
            f.classList.add('shake');
            p.value = '';
            p.setAttribute('aria-invalid', 'true');
            p.focus();
            return say('Login gagal. Username atau password tidak cocok. Periksa lagi, lalu coba masuk.');
        }
        x.last = new Date().toISOString();
        x.first = x.first || x.last;
        x.nl = (x.nl || 0) + 1;
        save(); // waktu login terakhir (rancangan data SRS)
        const { p: _, ...ss } = x;
        sessionStorage.setItem('me', JSON.stringify(ss));
        sessionStorage.removeItem('next');
        go.classList.replace('busy', 'done');
        gl.textContent = 'Berhasil';
        const back = MENU[nx] && MENU[nx][1].includes(x.r),
            to = back ? nx + '.html' : home(x.r),
            g = document.createElement('div');
        g.className = 'gw';
        g.setAttribute('role', 'status');
        g.append(
            pola('t-gw', {
                inisial: x.n[0],
                salam: 'Selamat datang, ' + x.n,
                peran: 'Masuk sebagai ' + (x.r === 'ortu' ? 'orang tua' : x.r),
                buka: 'Membuka ' + (back ? MENU[nx][0] : 'dashboard')
            })
        );
        document.body.append(g);
        for (const l of $$('li', g)) {
            l.className = 'on';
            await wait(300);
            l.className = 'ok';
        }
        await wait(150);
        location.replace(to);
    };
};
