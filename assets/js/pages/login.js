/* Halaman Masuk. Tampilannya ada di index.html */
/* 12 Login */
const wait = ms => new Promise(r => setTimeout(r, ms));
// Alur login sesuai diagram: input -> validasi -> (gagal: pesan error) / (valid: buat sesi sesuai role -> arahkan ke dashboard)
P.login = () => {
    const f = $('#f'),
        u = $('#u'),
        p = $('#p'),
        ingat = $('#ingat'),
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
            [u, p].forEach(bersihkanSorot);
        };
    if (mm) say(mm, 1);
    else if (MENU[nx]) say(`Silakan masuk untuk membuka halaman ${MENU[nx][0]}.`, 1);
    u.value = p.value = ''; // kosong: user bebas mengetik akun buatan admin
    ingat.checked = false;
    ingat.closest('label').hidden = !PAKAI_API;
    // petunjuk akun awal hanya selama password admin bawaan belum diganti
    $('#awal').hidden = PAKAI_API || !db.users.some(x => x.r === 'admin' && x.u === 'admin' && x.p === 'admin123');
    // Lupa password: permintaan dicatat dan tampil di halaman Data Pengguna milik admin.
    // Pesan sama untuk username ada/tidak ada agar daftar username tidak bisa ditebak dari sini.
    $('#lp').onclick = async e => {
        e.preventDefault();
        const un = u.value.trim();
        clr();
        if (!un) {
            sorotKolom(u);
            return say('Isi username Anda dulu, lalu klik Lupa password.');
        }
        if (PAKAI_API) {
            const r = await api('POST', 'lupa-password', { username: un });
            if (!r.ok) return say(r.galat);
        } else {
            const x = db.users.find(y => y.u.toLowerCase() === un.toLowerCase() && y.r !== 'admin');
            if (x) {
                x.minta = new Date().toISOString();
                if (!(await save())) return;
            }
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
            sorotKolom(miss[0]);
            return say('Isi username dan password terlebih dahulu.');
        }
        go.classList.add('busy');
        go.disabled = true;
        gl.textContent = 'Memeriksa...';
        let x, galat;
        if (PAKAI_API) {
            const r = await api('POST', 'sesi', { username: u.value.trim(), password: p.value, ingat: ingat.checked });
            if (r.ok && r.data.pengguna) {
                pakaiSesi(r.data);
                x = r.data.pengguna;
            } else if (r.status !== 422) galat = r.galat; // 422 = akun tidak cocok: pesan umum di bawah [U7]
        } else {
            await wait(450);
            x = db.users.find(y => y.u.toLowerCase() === u.value.trim().toLowerCase() && y.p === p.value);
        }
        if (!x) {
            go.classList.remove('busy');
            go.disabled = false;
            gl.textContent = 'Masuk';
            f.classList.remove('shake');
            void f.offsetWidth;
            f.classList.add('shake');
            p.value = '';
            sorotKolom(p);
            return say(galat || 'Login gagal. Username atau password tidak cocok. Periksa lagi, lalu coba masuk.');
        }
        if (!PAKAI_API) {
            // waktu login terakhir (rancangan data SRS); di mode API dicatat server
            x.last = new Date().toISOString();
            x.first = x.first || x.last;
            x.nl = (x.nl || 0) + 1;
            if (!(await save())) return;
        }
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
