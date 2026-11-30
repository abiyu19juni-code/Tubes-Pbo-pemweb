/* Halaman Data Pengguna (admin): tambah, ubah, hapus, cari, dan impor akun (CSV); hubungkan orang tua & rombel. Tampilannya ada di pengguna.html */
const ROLE = { siswa: 'siswa', guru: 'guru', ortu: 'orang tua', admin: 'admin' };
// CSV dari Excel: mendukung tanda kutip dan pemisah koma atau titik koma (Excel berbahasa Indonesia memakai titik koma)
const bacaCSV = t => {
    t = t.replace(/^﻿/, ''); const h = t.split(/\r?\n/)[0], sep = (h.match(/;/g) || []).length > (h.match(/,/g) || []).length ? ';' : ',', R = [[]]; let f = '', q = false;
    for (let i = 0; i < t.length; i++) {
        const c = t[i];
        if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++ } else if (c === '"') q = false; else f += c }
        else if (c === '"') q = true; else if (c === sep) { R[R.length - 1].push(f); f = '' }
        else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; R[R.length - 1].push(f); f = ''; R.push([]) } else f += c
    }
    R[R.length - 1].push(f); return R.filter(r => r.some(x => x.trim()))
};
// shortcut: password acak dibuat di browser; backend nanti wajib menyimpan hash-nya, bukan teks asli
const sandi = () => Math.random().toString(36).slice(2, 6) + (1000 + Math.floor(Math.random() * 9000));
const hapusAkun = x => {
    db.users = db.users.filter(y => y.id !== x.id); fdel('av:' + x.id); db.users.forEach(o => { if (o.anak) o.anak = o.anak.filter(a => a !== x.id) });
    db.rombel.forEach(r => { if (r.members.includes(x.id)) { r.members = r.members.filter(m => m !== x.id); syncR(r) } if (r.wali === x.id) r.wali = '' });
    db.classes.forEach(k => k.members = k.members.filter(m => m !== x.id)); db.materi.forEach(m => { m.done = m.done.filter(s => s !== x.id); if (m.lihat) m.lihat = m.lihat.filter(s => s !== x.id) });
    db.kumpul.filter(k => k.s === x.id).forEach(k => fdel(k.id)); db.kumpul = db.kumpul.filter(k => k.s !== x.id); db.kuisJ = db.kuisJ.filter(j => j.s !== x.id); db.catatan = db.catatan.filter(c => c.s !== x.id); db.notif = db.notif.filter(n => n.to !== x.id)
};
P.pengguna = () => {
    tutupModal(); const L = db.users, R = db.rombel.filter(r => r.tahun === db.set.tahun), lain = db.classes.filter(k => aktif(k) && !k.rombel), q = $('#cari').value.trim().toLowerCase(), fr = $('#fr').value;
    const rombelS = id => (R.find(r => r.members.includes(id)) || {}).nama;
    // Pilihan di form: anak (orang tua), rombel dan kelas di luar rombel (siswa)
    daftar('#anl', 't-cek', L.filter(x => x.r === 'siswa').sort((a, b) => a.n.localeCompare(b.n)).map(x => ({ id: x.id, teks: x.n + (x.nis ? ' · NIS ' + x.nis : '') + (rombelS(x.id) ? ' · ' + rombelS(x.id) : ''), cari: (x.n + ' ' + (x.nis || '') + ' ' + x.u).toLowerCase() })));
    // Cari siswa untuk dihubungkan ke orang tua (nama, NIS, atau username); centang yang tersembunyi tetap tersimpan
    $('#ca').oninput = () => { const v = $('#ca').value.trim().toLowerCase(), L2 = $$('#anl label'); L2.forEach(l => l.hidden = !!v && !l.dataset.cari.includes(v)); $('#ank').hidden = !v || L2.some(l => !l.hidden) };
    daftar('#kll', 't-cek', lain.map(k => ({ id: k.id, teks: k.nama + ' · ' + k.mapel })));
    $('#rbs').replaceChildren(new Option('Belum masuk kelas', ''), ...R.map(r => new Option(r.nama, r.id)));
    // Daftar akun, bisa dicari dan disaring per peran
    const V = L.filter(x => (!fr || x.r === fr) && (!q || (x.n + ' ' + x.u + ' ' + (x.nis || '')).toLowerCase().includes(q)));
    $('#jmlU').textContent = `${V.length} dari ${L.length} akun`;
    const nr = L.filter(x => x.minta).length; $('#rst').hidden = !nr; $('#rstj').textContent = nr + ' pengguna meminta reset password.';
    daftar('#rows', 't-user', V.map(x => ({
        id: x.id, nama: x.n, nis: x.nis ? (x.r === 'guru' ? 'NIP ' : x.r === 'siswa' ? 'NIS ' : '') + x.nis : '', minta: !!x.minta, username: x.u, role: ROLE[x.r], anak: (x.anak || []).map(nm).join(', ') || '-', hub: x.hub,
        kelas: x.r === 'siswa' ? [rombelS(x.id), ...lain.filter(k => k.members.includes(x.id)).map(k => k.mapel)].filter(Boolean).join(', ') || '-' : x.r === 'guru' ? (R.filter(r => r.wali === x.id).map(r => 'Wali ' + r.nama).join(', ') || '-') : '-',
        login: d(x.last), bisaUbah: x.r !== 'admin'
    })));
    $('#cari').oninput = $('#fr').onchange = () => P.pengguna();

    // Hapus akun. Guru yang masih mengampu kelas ditolak agar kelas tidak tanpa pemilik; data milik siswa ikut dibersihkan.
    $$('[data-d]').forEach(b => b.onclick = async () => {
        const x = L.find(y => y.id === b.dataset.d), nk = db.classes.filter(k => k.guru === x.id).length, yt = x.r === 'siswa' ? L.filter(o => o.r === 'ortu' && (o.anak || []).length === 1 && o.anak[0] === x.id) : [];
        if (nk) return flash(`${x.n} masih mengampu ${nk} kelas. Ganti guru pengampu atau hapus kelasnya dulu di menu Kelas.`);
        if (!await tanya(`Hapus akun ${x.n} (${ROLE[x.r]})?${x.r === 'siswa' ? ' Keanggotaan kelas dan mata pelajaran, progres materi, jawaban tugas, dan skor kuisnya ikut terhapus.' : ''}${yt.length ? ` Akun orang tua ${yt.map(o => o.n).join(', ')} tidak akan terhubung ke siswa mana pun.` : ''} Tindakan ini tidak bisa dibatalkan.`)) return;
        hapusAkun(x); save(); P.pengguna(); flash(`Akun ${x.n} dihapus.`, 1)
    });

    // Form tambah / ubah
    const f = $('#f');
    const tog = () => {
        const r = $('#r').value, show = (e, on) => { e.hidden = !on; if (!on) $$('input', e).forEach(i => i.checked = false) };
        show($('#an'), r === 'ortu' && $('#anl').children.length > 0); show($('#kl'), r === 'siswa' && $('#kll').children.length > 0);
        $('#hbw').hidden = r !== 'ortu'; if (r !== 'ortu') $('#hb').value = ''; $('#rbw').hidden = r !== 'siswa' || !R.length;
        $('#nil').textContent = r === 'guru' ? 'NIP' : r === 'siswa' ? 'NIS / NISN' : 'NIK (opsional)'
    };
    $('#tb').onclick = () => { bukaModal(f, 1); $('#pk').textContent = 'Wajib untuk akun baru, minimal 6 karakter.'; tog(); $('#ca').dispatchEvent(new Event('input')) };
    $$('[data-e]').forEach(b => b.onclick = () => {
        const x = L.find(y => y.id === b.dataset.e); bukaModal(f, 1);
        [['id', x.id], ['n', x.n], ['u', x.u], ['r', x.r], ['hb', x.hub || ''], ['ni', x.nis || ''], ['jk', x.jk || ''], ['tl', x.tmp ?? (x.ttl || '').split(',')[0]], ['tg', x.tgl || ''], ['ca', ''], ['hp', x.hp || ''], ['em', x.email || ''], ['al', x.alamat || ''], ['rbs', (R.find(r => r.members.includes(x.id)) || {}).id || '']].forEach(([k, v]) => $('#' + k).value = v);
        $('#pk').textContent = x.minta ? `Meminta reset sejak ${d(x.minta)}. Isi password baru (minimal 6 karakter).` : 'Minimal 6 karakter. Kosongkan jika tidak diubah.'; tog();
        $('#ca').dispatchEvent(new Event('input')); $$('#anl input').forEach(i => i.checked = (x.anak || []).includes(i.value)); $$('#kl input').forEach(i => i.checked = lain.find(k => k.id === i.value).members.includes(x.id))
    });
    $('#r').onchange = tog; f.onreset = () => setTimeout(tog);
    f.onsubmit = e => {
        e.preventDefault(); const id = $('#id').value, r = $('#r').value, p = $('#p').value, an = $$('#an input:checked').map(i => i.value), hub = $('#hb').value, un = $('#u').value.trim();
        if (r === 'ortu' && !an.length) return flash('Akun orang tua harus dihubungkan ke minimal satu siswa.');
        if (r === 'ortu' && !hub) return flash('Pilih hubungan orang tua: ayah, ibu, atau wali.');
        if (!un || /\s/.test(un)) return flash('Username wajib diisi dan tidak boleh mengandung spasi.');
        if (L.some(x => x.u.toLowerCase() === un.toLowerCase() && x.id !== id)) return flash('Username sudah dipakai.');
        if (!id && !p) return flash('Password wajib diisi untuk akun baru.');
        if (p && p.length < 6) return flash('Password minimal 6 karakter.');
        const o = { n: $('#n').value.trim(), u: un, r, nis: $('#ni').value.trim(), jk: $('#jk').value, tmp: $('#tl').value.trim(), tgl: $('#tg').value, hp: $('#hp').value.trim(), email: $('#em').value.trim(), alamat: $('#al').value.trim() };
        if (o.hp && !wa(o.hp, '')) return flash('Nomor HP tidak valid. Contoh: 081234567890.');
        if (o.tgl && o.tgl > new Date().toLocaleDateString('sv')) return flash('Tanggal lahir tidak boleh di masa depan.');
        o.ttl = undefined;// format lama (teks bebas) diganti tempat + tanggal terpisah
        if (o.nis && L.some(x => x.id !== id && x.r === r && x.nis === o.nis)) return flash(`${r === 'guru' ? 'NIP' : 'NIS'} ${o.nis} sudah dipakai akun lain.`);
        if (r === 'ortu') { o.anak = an; o.hub = hub }
        let x; if (id) { x = L.find(y => y.id === id); Object.assign(x, o); if (p) { x.p = p; delete x.minta } if (r !== 'ortu') { delete x.anak; delete x.hub } } else { x = { id: uid('u'), p, ...o }; L.push(x) }
        // rombel (siswa): satu rombel per tahun ajaran; kelas di luar rombel mengikuti centang
        const rs = r === 'siswa' ? $('#rbs').value : '';
        R.forEach(rb => { const ada = rb.members.includes(x.id); if (rb.id === rs && !ada) { rb.members.push(x.id); syncR(rb) } else if (rb.id !== rs && ada) { rb.members = rb.members.filter(m => m !== x.id); syncR(rb) } });
        const ck = $$('#kl input:checked').map(i => i.value); lain.forEach(k => { k.members = k.members.filter(m => m !== x.id); if (r === 'siswa' && ck.includes(k.id)) k.members.push(x.id) });
        save(); P.pengguna(); flash(id ? (p ? 'Data dan password baru disimpan. Sampaikan password baru ke pemilik akun.' : 'Data pengguna disimpan.') : `Akun dibuat. Login dengan username "${un}" dan password yang Anda isi.`, 1)
    };

    // ----- Impor CSV -----
    $('#contoh').onclick = e => { e.preventDefault(); unduh('contoh-impor-pengguna.csv', csv([['nama', 'username', 'password', 'peran', 'nis', 'rombel', 'anak', 'hubungan', 'hp', 'email'], ['Budi Hartono', 'budih', '', 'siswa', '2425001', R[0] ? R[0].nama : 'XI IPA 1', '', '', '', ''], ['Siti Aminah', 'sitia', '', 'ortu', '', '', 'budih', 'ibu', '081234567890', ''], ['Dra. Wati Lestari', 'wati', '', 'guru', '197501012000032001', '', '', '', '', 'wati@sekolah.sch.id']])) };
    $('#impc').onclick = () => $('#impf').click();
    $('#hix').onclick = () => $('#hi').hidden = true;
    $('#impf').onchange = async () => {
        const fl = $('#impf').files[0]; if (!fl) return; const rows = bacaCSV(await fl.text()); $('#impf').value = '';
        const h = (rows.shift() || []).map(x => x.trim().toLowerCase()), col = (r, k) => (r[h.indexOf(k)] || '').trim();
        if (!['nama', 'username', 'peran'].every(k => h.includes(k))) return flash('Kolom wajib: nama, username, peran. Unduh contoh CSV untuk format lengkapnya.');
        const ok = [], gagal = [];
        // siswa diproses lebih dulu agar kolom "anak" milik orang tua bisa merujuk siswa di berkas yang sama
        rows.map((r, i) => ({ r, no: i + 2 })).sort((a, b) => (col(a.r, 'peran').toLowerCase() === 'ortu') - (col(b.r, 'peran').toLowerCase() === 'ortu')).forEach(({ r, no }) => {
            const n = col(r, 'nama'), un = col(r, 'username'), pr = col(r, 'peran').toLowerCase().replace('orang tua', 'ortu'), tolak = a => gagal.push(`Baris ${no} (${un || n || 'kosong'}): ${a}`);
            if (!n || !un) return tolak('nama dan username wajib diisi');
            if (/\s/.test(un)) return tolak('username tidak boleh mengandung spasi');
            if (!ROLE[pr] || pr === 'admin') return tolak('peran harus siswa, guru, atau ortu');
            if (db.users.some(x => x.u.toLowerCase() === un.toLowerCase())) return tolak('username sudah dipakai');
            const pw = col(r, 'password') || sandi(); if (pw.length < 6) return tolak('password minimal 6 karakter (atau kosongkan agar dibuatkan otomatis)');
            const x = { id: uid('u'), n, u: un, p: pw, r: pr, nis: col(r, 'nis'), hp: col(r, 'hp'), email: col(r, 'email') };
            if (pr === 'ortu') {
                const anak = col(r, 'anak').split(/[|/]/).map(s => s.trim().toLowerCase()).filter(Boolean).map(a => (db.users.find(y => y.r === 'siswa' && y.u.toLowerCase() === a) || {}).id);
                if (!anak.length || anak.some(a => !a)) return tolak('kolom anak harus berisi username siswa yang sudah ada (pisahkan beberapa anak dengan |)');
                const hb = col(r, 'hubungan').toLowerCase(); x.anak = anak; x.hub = ['ayah', 'ibu', 'wali'].includes(hb) ? hb : 'wali'
            }
            db.users.push(x); ok.push([n, un, pw, ROLE[pr]]);
            const rn = col(r, 'rombel'); if (pr === 'siswa' && rn) { const rb = R.find(z => z.nama.toLowerCase() === rn.toLowerCase()); if (rb) { rb.members.push(x.id); syncR(rb) } else gagal.push(`Baris ${no} (${un}): akun dibuat, tetapi kelas "${rn}" tidak ditemukan`) }
        });
        save(); P.pengguna(); $('#hi').hidden = false;
        $('#hij').textContent = `${ok.length} akun dibuat${gagal.length ? `, ${gagal.length} catatan perlu diperiksa` : ''}.`;
        daftar('#hil', 't-li', gagal.map(t => ({ t })));
        $('#hiu').hidden = !ok.length; $('#hiu').onclick = () => unduh('akun-baru-' + new Date().toISOString().slice(0, 10) + '.csv', csv([['Nama', 'Username', 'Password', 'Peran'], ...ok]));
        flash(`${ok.length} akun berhasil diimpor.`, ok.length > 0)
    };
    tog()
};
