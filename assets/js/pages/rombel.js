/* Halaman Kelas & Wali Kelas (admin): rombongan belajar, wali kelas, anggota siswa, dan pembuatan mata pelajaran sekaligus. Tampilannya ada di rombel.html */
// Mapel umum SMA (Kurikulum Merdeka); mapel lain bisa diketik di dua baris kosong pada form
const MAPEL = [
    'Pendidikan Agama',
    'PPKn',
    'Bahasa Indonesia',
    'Matematika',
    'Bahasa Inggris',
    'Sejarah',
    'PJOK',
    'Seni Budaya',
    'Informatika',
    'Fisika',
    'Kimia',
    'Biologi',
    'Ekonomi',
    'Geografi',
    'Sosiologi'
];
P.rombel = () => {
    tutupModal();
    const R = db.rombel.filter(r => r.tahun === db.set.tahun),
        G = db.users.filter(x => x.r === 'guru'),
        S = db.users.filter(x => x.r === 'siswa');
    const opsG = (pilih, kosong) => [
        new Option(kosong, ''),
        ...G.map(g => new Option(g.n, g.id, false, g.id === pilih))
    ];
    isi($('#c'), { tahun: db.set.tahun });
    daftar(
        '#rows',
        't-rombel',
        R.map(r => {
            const ks = db.classes.filter(k => k.rombel === r.id && aktif(k));
            return {
                id: r.id,
                nama: r.nama,
                info: `Tingkat ${r.tingkat} · ${r.tahun}`,
                wali: r.wali ? nm(r.wali) : '',
                tanpaWali: !r.wali,
                nSiswa: r.members.length + ' siswa',
                mapel: ks.length ? ks.map(k => mp(k.mapel)) : 'Belum ada',
                labelMapel: 'Tambah mata pelajaran untuk ' + r.nama
            };
        })
    );

    // ----- Form rombel -----
    const f = $('#f'),
        swl = $('#swl'),
        hitung = () => ($('#nsel').textContent = $$('input:checked', swl).length + ' dipilih');
    // satu siswa hanya di satu rombel per tahun ajaran; siswa rombel lain tetap bisa dipilih (dipindahkan saat disimpan)
    const isiSiswa = ids => {
        daftar(
            swl,
            't-cek',
            S.map(s => {
                const lain = R.find(r => r.id !== $('#id').value && r.members.includes(s.id));
                return {
                    id: s.id,
                    on: ids.includes(s.id),
                    teks: s.n + (s.nis ? ' · ' + s.nis : '') + (lain ? ` (sekarang di ${lain.nama})` : ''),
                    cari: (s.n + ' ' + (s.nis || '')).toLowerCase()
                };
            })
        );
        $('#cr').value = '';
        hitung();
    };
    swl.onchange = hitung;
    $('#cr').oninput = () => {
        const q = $('#cr').value.trim().toLowerCase();
        $$('label', swl).forEach(l => (l.hidden = !l.dataset.cari.includes(q)));
    };
    $('#tb').onclick = () => {
        bukaModal(f, 1);
        $('#wl').replaceChildren(...opsG('', 'Belum ditentukan'));
        isiSiswa([]);
    };
    $$('[data-e]').forEach(
        b =>
            (b.onclick = () => {
                const r = cariRombel(b.dataset.e);
                bukaModal(f, 1);
                $('#id').value = r.id;
                $('#nama').value = r.nama;
                $('#tk').value = r.tingkat;
                $('#wl').replaceChildren(...opsG(r.wali, 'Belum ditentukan'));
                isiSiswa(r.members);
            })
    );
    f.onsubmit = async e => {
        e.preventDefault();
        const id = $('#id').value,
            nama = $('#nama').value.trim(),
            mem = $$('input:checked', swl).map(i => i.value);
        if (R.some(r => r.id !== id && r.nama.toLowerCase() === nama.toLowerCase()))
            return sorotKolom($('#nama'), 'Nama kelas itu sudah dipakai di tahun ajaran ini.');
        const waliDipilih = $('#wl').value,
            waliLain = waliDipilih && R.find(r => r.id !== id && r.wali === waliDipilih);
        if (waliLain)
            return sorotKolom(
                $('#wl'),
                `${nm(waliDipilih)} sudah menjadi wali kelas ${waliLain.nama}. Satu guru hanya menjadi wali satu kelas per tahun ajaran.`
            );
        if (PAKAI_API) {
            const hasil = await api(id ? 'PUT' : 'POST', 'rombel' + (id ? '/' + id : ''), {
                nama,
                tingkat: $('#tk').value,
                wali: waliDipilih,
                members: mem,
                versi: id ? cariRombel(id).versi : undefined
            });
            if (hasil.status === 409) return segarkanHalaman(hasil.galat, 0);
            if (!hasil.ok) return tampilkanGalat(hasil, { nama: '#nama', tingkat: '#tk', wali: '#wl' });
            const pindah = hasil.data.dipindah;
            return segarkanHalaman(
                `Kelas ${nama} disimpan dengan ${mem.length} siswa.` +
                    (pindah.length ? ` Dipindahkan ke kelas ini: ${pindah.join(', ')}.` : '')
            );
        }
        const dipindah = []; // siswa yang keluar dari rombel lain tahun ini, agar admin tahu
        R.filter(r => r.id !== id).forEach(r => {
            const keluar = r.members.filter(m => mem.includes(m));
            if (!keluar.length) return;
            dipindah.push(...keluar.map(m => `${nm(m)} (dari ${r.nama})`));
            r.members = r.members.filter(m => !mem.includes(m));
            syncR(r);
        });
        const o = { nama, tingkat: $('#tk').value, wali: $('#wl').value, members: mem },
            rombelLama = id && cariRombel(id),
            lama = rombelLama?.wali,
            anggotaBerubah =
                !rombelLama ||
                rombelLama.members.length !== mem.length ||
                mem.some(m => !rombelLama.members.includes(m));
        let r;
        if (id) {
            r = rombelLama;
            // Cadangan lama yang sudah berada di Genap belum menyimpan wali Ganjil.
            if (
                o.wali !== lama &&
                db.set.sem === 'Genap' &&
                !Object.hasOwn(r.waliSemester || {}, 'Ganjil') &&
                db.classes.some(k => k.rombel === r.id && k.sem === 'Ganjil')
            )
                simpanWaliSemester(r, 'Ganjil');
            Object.assign(r, o);
        } else db.rombel.push((r = { id: uid('r'), tahun: db.set.tahun, ...o }));
        if (o.wali && o.wali !== lama) notify(o.wali, `Anda menjadi wali kelas ${nama}`, 'rapor');
        if (lama && o.wali !== lama) notify(lama, `Anda tidak lagi menjadi wali kelas ${nama}`, '');
        if (anggotaBerubah) syncR(r);
        if (!(await save())) return;
        P.rombel();
        flash(
            `Kelas ${nama} disimpan dengan ${mem.length} siswa.` +
                (dipindah.length ? ` Dipindahkan ke kelas ini: ${dipindah.join(', ')}.` : ''),
            1
        );
    };
    $$('[data-d]').forEach(
        b =>
            (b.onclick = async () => {
                const r = cariRombel(b.dataset.d),
                    n = db.classes.filter(k => k.rombel === r.id).length;
                if (
                    !(await tanya(
                        `Hapus kelas ${r.nama}?${n ? ` ${n} mata pelajarannya tetap ada beserta nilainya, tetapi tidak lagi terhubung ke kelas.` : ''} Jadwal pelajaran kelas ini ikut terhapus.`
                    ))
                )
                    return;
                if (PAKAI_API) {
                    const hasil = await api('DELETE', 'rombel/' + r.id);
                    return hasil.ok ? segarkanHalaman('Kelas dihapus.') : flash(hasil.galat);
                }
                pastikanTerbaru();
                tetapkanJadwalPresensi();
                db.rombel = db.rombel.filter(x => x.id !== r.id);
                db.classes.forEach(k => {
                    if (k.rombel === r.id) delete k.rombel;
                });
                db.jadwal = db.jadwal.filter(j => j.r !== r.id);
                if (!(await save())) return;
                P.rombel();
                flash('Kelas dihapus.', 1);
            })
    );

    // ----- Tambah banyak mapel sekaligus -----
    const fm = $('#fm');
    let rm;
    $$('[data-m]').forEach(
        b =>
            (b.onclick = () => {
                rm = cariRombel(b.dataset.m);
                bukaModal(fm, 1);
                $('#fmj').textContent = `Mata pelajaran ${rm.nama} · Semester ${db.set.sem} ${db.set.tahun}`;
                const ada = db.classes.filter(k => k.rombel === rm.id && aktif(k)).map(k => k.mapel.toLowerCase());
                daftar(
                    '#mpl',
                    't-mpl',
                    [...MAPEL, '', ''].map((m, i) => ({
                        i,
                        mapel: m,
                        lain: !m,
                        ada: !!m && ada.includes(m.toLowerCase()),
                        labelCek: 'Buat kelas ' + (m || 'mapel lain'),
                        labelGuru: 'Guru pengampu ' + (m || 'mapel lain'),
                        guru: opsG('', G.length ? 'Pilih guru' : 'Belum ada akun guru')
                    }))
                );
            })
    );
    // memilih guru atau mengetik nama mapel lain otomatis mencentang barisnya
    $('#mpl').oninput = $('#mpl').onchange = e => {
        const tr = e.target.closest('tr'),
            c = $('[data-i]', tr);
        if (!c.disabled && e.target !== c && e.target.value) c.checked = true;
    };
    fm.onsubmit = async e => {
        e.preventDefault();
        const L = $$('#mpl tr')
            .map(tr => {
                const c = $('[data-i]', tr),
                    l = $('[data-l]', tr);
                const guru = $('[data-g]', tr);
                return { c, guru, l, g: guru.value, nama: l ? l.value.trim() : MAPEL[c.dataset.i] };
            })
            .filter(x => x.c.checked && !x.c.disabled);
        if (!L.length) {
            const c = $('#mpl [data-i]:not(:disabled)');
            return c
                ? sorotKolom(c, 'Centang minimal satu mata pelajaran.')
                : flash('Tidak ada mata pelajaran yang bisa ditambahkan.');
        }
        const x = L.find(x => !x.nama || !x.g);
        if (x)
            return x.nama
                ? sorotKolom(x.guru, `Pilih guru pengampu untuk ${x.nama}.`)
                : sorotKolom(x.l, 'Isi nama mata pelajaran yang dicentang.');
        const dobel = L.find(
            (x, i) =>
                cariMapelGanda({ nama: rm.nama, mapel: x.nama }) ||
                L.findIndex(y => y.nama.toLowerCase() === x.nama.toLowerCase()) !== i
        );
        if (dobel) return sorotKolom(dobel.l || dobel.c, `${dobel.nama} sudah ada di ${rm.nama}.`);
        const nk = Math.min(100, Math.max(1, +$('#fmk').value || 75));
        if (PAKAI_API) {
            const hasil = await api('POST', `rombel/${rm.id}/mapel`, {
                kkm: nk,
                mapel: L.map(x => ({ nama: x.nama, guru: x.g }))
            });
            if (!hasil.ok) return flash(hasil.galat);
            return segarkanHalaman(`${hasil.data.dibuat} mata pelajaran dibuat untuk ${rm.nama}.`);
        }
        L.forEach(x => {
            db.classes.push({
                id: uid('k'),
                nama: rm.nama,
                mapel: x.nama,
                guru: x.g,
                tahun: db.set.tahun,
                sem: db.set.sem,
                kkm: nk,
                rombel: rm.id,
                members: [...rm.members]
            });
            notify(x.g, `Anda mengampu ${x.nama} di ${rm.nama}`, 'kelas');
        });
        if (!(await save())) return;
        P.rombel();
        flash(`${L.length} mata pelajaran dibuat untuk ${rm.nama}.`, 1);
    };
};
