/* Halaman Profil: foto profil, data pengguna, kelas, dan aktivitas login. Tampilannya ada di profil.html */
P.profil = () => {
    const u = me(),
        x = db.users.find(y => y.id === u.id) || u,
        daftarMapel = mapelSaya(),
        peran = u.r === 'ortu' ? 'Orang tua' : u.r[0].toUpperCase() + u.r.slice(1),
        mine = db.kumpul.filter(k => k.s === u.id),
        nl = mine.filter(k => k.nilai != null),
        pos =
            db.forum.filter(p => p.dari === u.id).length +
            db.forum.reduce((a, p) => a + (p.balas || []).filter(b => b.dari === u.id).length, 0),
        lalu = t => {
            if (!t) return '';
            const h = Math.floor((Date.now() - new Date(t)) / 864e5);
            return h < 1 ? 'hari ini' : h + ' hari lalu';
        },
        // angka ringkas per peran
        st =
            u.r === 'siswa'
                ? [
                      ['Kelas', daftarMapel.length],
                      ['Tugas dikumpulkan', mine.length],
                      ['Postingan forum', pos],
                      ['Rata-rata nilai', rata(nl.map(n100)) ?? '-']
                  ]
                : u.r === 'guru'
                  ? [
                        ['Kelas diampu', daftarMapel.length],
                        ['Tugas dibuat', db.tugas.filter(t => daftarMapel.some(k => k.id === t.k)).length],
                        ['Postingan forum', pos]
                    ]
                  : u.r === 'ortu'
                    ? [
                          ['Anak terhubung', (x.anak || []).length],
                          ['Kelas anak', daftarMapel.length]
                      ]
                    : [
                          ['Pengguna', db.users.length],
                          ['Kelas', db.classes.length]
                      ];
    // Teks tunggal di halaman (nama, peran, data pribadi dari admin, aktivitas login); data kosong ditampilkan "-"
    const lahir = x.tgl
            ? new Date(x.tgl + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
            : '',
        pr = {
            nis: x.nis,
            email: x.email,
            jk: x.jk,
            ttl: [x.tmp, lahir].filter(Boolean).join(', ') || x.ttl,
            hp: x.hp,
            alamat: x.alamat
        };
    isi($('#c'), {
        ...Object.fromEntries(Object.entries(pr).map(([k, v]) => [k, v || '-'])),
        kurang: Object.values(pr).some(v => !v),
        id: u.id,
        inisial: x.n
            .split(' ')
            .slice(0, 2)
            .map(w => w[0])
            .join(''),
        nama: x.n,
        username: x.u,
        peran,
        terakhir: d(x.last),
        labelId: u.r === 'siswa' ? 'NIS / NISN' : u.r === 'guru' ? 'NIP' : 'Nomor identitas',
        judulKelas:
            u.r === 'guru'
                ? 'Kelas yang diampu'
                : u.r === 'ortu'
                  ? 'Kelas anak'
                  : u.r === 'admin'
                    ? 'Kelas terdaftar'
                    : 'Kelas yang diambil',
        jumlahKelas: daftarMapel.length + ' kelas',
        pertama: d(x.first || x.last),
        pertamaLalu: lalu(x.first || x.last),
        terakhirLalu: lalu(x.last),
        jumlahLogin: (x.nl || (x.last ? 1 : 0)) + ' kali'
    });
    // Angka ringkas -> pola #t-pfs; daftar kelas -> pola #t-pkelas
    daftar(
        '#pfs',
        't-pfs',
        st.map(([label, n]) => ({ label, n }))
    );
    daftar(
        '#pk',
        't-pkelas',
        daftarMapel.map(k => ({
            link: 'kelas.html' + (u.r === 'admin' ? '' : '?k=' + encodeURIComponent(k.id)),
            mapel: k.mapel,
            info: `${k.nama} · ${nm(k.guru)} · ${k.tahun}`
        }))
    );
    fotoAv();
    if (PAKAI_API) $('#pfx').hidden = !x.foto;
    else
        fget('av:' + u.id)
            .then(b => {
                $('#pfx').hidden = !b;
            })
            .catch(() => {});
    const segar = () => {
        shell();
        P.profil();
    };
    $('#pfg').onclick = () => $('#pf').click();
    $('#pf').onchange = async e => {
        const f = e.target.files[0];
        if (!f) return;
        if (!/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 2 * 1048576)
            return flash('Foto harus berupa gambar jpg, png, atau webp dengan ukuran maksimal 2 MB.');
        if (PAKAI_API) {
            const fd = new FormData();
            fd.append('_method', 'PUT'); // PHP hanya membaca berkas multipart pada POST
            fd.append('foto', f);
            const r = await api('POST', 'profil/foto', fd);
            if (!r.ok) return flash(r.galat);
            pakaiSesi({ pengguna: r.data });
            segar();
            return flash('Foto profil diperbarui.', 1);
        }
        try {
            await fput('av:' + u.id, f);
            segar();
            flash('Foto profil diperbarui.', 1);
        } catch (er) {
            flash('Foto gagal disimpan. Coba lagi.');
        }
    };
    // Ganti password sendiri: wajib tahu password sekarang
    $('#gp').onsubmit = async e => {
        e.preventDefault();
        const [a, b, c] = ['#p0', '#p1', '#p2'].map(s => $(s).value);
        if (!PAKAI_API && a !== x.p) return sorotKolom($('#p0'), 'Password sekarang tidak cocok.');
        if (b.length < 8) return sorotKolom($('#p1'), 'Password baru minimal 8 karakter.');
        if (b === a) return sorotKolom($('#p1'), 'Password baru harus berbeda dari password sekarang.');
        if (b !== c) return sorotKolom($('#p2'), 'Ulangi password baru dengan isi yang sama.');
        if (PAKAI_API) {
            const r = await api('PUT', 'profil/password', { lama: a, baru: b, ulang: c });
            if (!r.ok) {
                const kolom = { lama: '#p0', baru: '#p1', ulang: '#p2' }[r.kolom];
                return kolom ? sorotKolom($(kolom), r.galat) : flash(r.galat);
            }
        } else {
            x.p = b;
            delete x.minta;
            if (!(await save())) return;
        }
        $('#gp').reset();
        flash('Password diganti. Gunakan password baru saat masuk berikutnya.', 1);
    };
    $('#pfx').onclick = async () => {
        if (!(await tanya('Hapus foto profil? Inisial nama akan ditampilkan kembali.'))) return;
        if (PAKAI_API) {
            const r = await api('DELETE', 'profil/foto');
            if (!r.ok) return flash(r.galat);
            delete x.foto;
        } else await fdel('av:' + u.id);
        segar();
        flash('Foto profil dihapus.', 1);
    };
};
