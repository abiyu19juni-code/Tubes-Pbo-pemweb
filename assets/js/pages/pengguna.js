/* Halaman Data Pengguna (admin): tambah, ubah, hapus akun dan hubungkan orang tua. Tampilannya ada di pengguna.html */
/* 13 Kelola pengguna */
P.pengguna = () => {
    tutupModal(); const L = db.users;
    // Pilihan centang di form: anak (untuk orang tua) dan kelas (untuk siswa) -> pola #t-cek
    daftar('#anl', 't-cek', L.filter(x => x.r === 'siswa').map(x => ({ id: x.id, teks: x.n })));
    daftar('#kll', 't-cek', db.classes.map(k => ({ id: k.id, teks: k.nama + ' · ' + k.mapel })));
    // Data tiap akun -> pola #t-user
    daftar('#rows', 't-user', L.map(x => ({ id: x.id, nama: x.n, username: x.u, role: x.r, anak: (x.anak || []).map(nm).join(', ') || '-', hub: x.hub, kelas: x.r === 'siswa' ? db.classes.filter(k => k.members.includes(x.id)).map(k => k.nama + ' · ' + k.mapel).join(', ') || '-' : '-', login: d(x.last), bisaUbah: x.r !== 'admin' })));
    // Hapus akun. Guru yang masih mengampu kelas ditolak agar kelas tidak tanpa pemilik; data milik siswa ikut dibersihkan.
    $$('[data-d]').forEach(b => b.onclick = async () => {
        const x = L.find(y => y.id === b.dataset.d), nk = db.classes.filter(k => k.guru === x.id).length, yt = x.r === 'siswa' ? L.filter(o => o.r === 'ortu' && (o.anak || []).length === 1 && o.anak[0] === x.id) : [];
        if (nk) return flash(`${x.n} masih mengampu ${nk} kelas. Ganti guru pengampu atau hapus kelasnya dulu di menu Kelas.`);
        if (!await tanya(`Hapus akun ${x.n} (${x.r === 'ortu' ? 'orang tua' : x.r})?${x.r === 'siswa' ? ' Keanggotaan kelas, progres materi, dan jawaban tugasnya ikut terhapus.' : ''}${yt.length ? ` Akun orang tua ${yt.map(o => o.n).join(', ')} tidak akan terhubung ke siswa mana pun.` : ''} Tindakan ini tidak bisa dibatalkan.`)) return;
        db.users = L.filter(y => y.id !== x.id); fdel('av:' + x.id); db.users.forEach(o => { if (o.anak) o.anak = o.anak.filter(a => a !== x.id) });
        db.classes.forEach(k => k.members = k.members.filter(m => m !== x.id)); db.materi.forEach(m => m.done = m.done.filter(s => s !== x.id));
        db.kumpul.filter(k => k.s === x.id).forEach(k => fdel(k.id)); db.kumpul = db.kumpul.filter(k => k.s !== x.id); db.notif = db.notif.filter(n => n.to !== x.id);
        save(); P.pengguna(); flash(`Akun ${x.n} dihapus.`, 1)
    });
    $('#f').onsubmit = e => {
        e.preventDefault(); const id = $('#id').value, r = $('#r').value, p = $('#p').value;
        const an = $$('#an input:checked').map(i => i.value), hub = $('#hb').value;
        if (r === 'ortu' && !an.length) return flash('Akun orang tua harus dihubungkan ke minimal satu siswa.');
        if (r === 'ortu' && !hub) return flash('Pilih hubungan orang tua: ayah, ibu, atau wali.');
        const un = $('#u').value.trim(); if (!un || /\s/.test(un)) return flash('Username wajib diisi dan tidak boleh mengandung spasi.');
        if (L.some(x => x.u.toLowerCase() === un.toLowerCase() && x.id !== id)) return flash('Username sudah dipakai.');
        const o = { n: $('#n').value.trim(), u: un, r }; if (r === 'ortu') { o.anak = an; o.hub = hub }
        let x; if (id) { x = L.find(y => y.id === id); Object.assign(x, o); if (p) x.p = p; if (r !== 'ortu') { delete x.anak; delete x.hub } } else { if (!p) return flash('Password wajib diisi untuk akun baru.'); x = { id: uid('u'), p, ...o }; L.push(x) }
        // Keanggotaan kelas mengikuti centang; bukan siswa = keluar dari semua kelas
        const ck = $$('#kl input:checked').map(i => i.value); db.classes.forEach(k => { k.members = k.members.filter(m => m !== x.id); if (r === 'siswa' && ck.includes(k.id)) k.members.push(x.id) });
        save(); P.pengguna(); flash(id ? 'Data pengguna disimpan.' : `Akun dibuat. Login dengan username "${un}" dan password yang Anda isi.`, 1)
    };
    // Isian orang tua hanya muncul untuk role ortu, isian kelas hanya untuk siswa, agar tidak salah isi
    const tog = () => {
        const r = $('#r').value, show = (e, on) => { e.hidden = !on; if (!on) $$('input', e).forEach(i => i.checked = false) };
        show($('#an'), r === 'ortu' && $('#anl').children.length > 0); show($('#kl'), r === 'siswa' && $('#kll').children.length > 0); $('#hbw').hidden = r !== 'ortu'; if (r !== 'ortu') $('#hb').value = ''
    };
    $$('[data-e]').forEach(b => b.onclick = () => { const x = L.find(y => y.id === b.dataset.e); bukaModal($('#f'), 1); $('#id').value = x.id; $('#n').value = x.n; $('#u').value = x.u; $('#r').value = x.r; $('#hb').value = x.hub || ''; tog(); $$('#an input').forEach(i => i.checked = (x.anak || []).includes(i.value)); $$('#kl input').forEach(i => i.checked = db.classes.find(k => k.id === i.value).members.includes(x.id)) });
    $('#r').onchange = tog; $('#f').onreset = () => setTimeout(tog); tog()
};
