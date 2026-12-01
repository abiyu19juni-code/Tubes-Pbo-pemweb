/* Halaman Laporan: rekap nilai per kelas atau per siswa. Tampilannya ada di laporan.html */
/* 11 Laporan */
// Laporan per kelas & mapel atau per siswa, dengan filter periode tenggat (SRS fitur 11)
P.laporan = () => {
    const u = me(),
        S = sessionStorage,
        mode = S.getItem('lm') || 'kelas',
        dr = S.getItem('ld') || '',
        sp = S.getItem('ls') || '',
        inP = t => (!dr || t.tenggat.slice(0, 10) >= dr) && (!sp || t.tenggat.slice(0, 10) <= sp),
        avg = v => (v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '-'),
        pct = (ms, m) =>
            ms.length ? Math.round((ms.filter(x => x.done.includes(m)).length / ms.length) * 100) + '%' : '-',
        lsw = $('#lsw');
    let head, rows, nama;
    $('#lm').value = mode;
    $('#ld').value = dr;
    $('#ls').value = sp;
    if (mode === 'kelas') {
        // per kelas: pemilih kelas tampil, pemilih siswa disembunyikan
        const s = selK(),
            k = db.classes.find(x => x.id === s.c),
            ts = db.tugas.filter(t => t.k === s.c && inP(t)),
            ms = db.materi.filter(m => m.k === s.c);
        lsw.hidden = true;
        $('#lswk').hidden = true;
        const ss = k ? k.members.filter(m => u.r !== 'ortu' || u.anak.includes(m)) : [];
        nama = k ? k.nama + '-' + k.mapel : 'kelas';
        head = ['Siswa', ...ts.map(t => t.judul), 'Rata-rata', 'Progres materi'];
        // nilai tiap tugas ditampilkan apa adanya; rata-rata memakai skala 0-100 (tugas bisa bermaks 50, dst.) lalu dibandingkan dengan KKM
        head.splice(-2, 1, 'Rata-rata (skala 100)', 'Tuntas KKM ' + kkm(k));
        rows = ss.map(m => {
            const X = ts
                    .map(t => db.kumpul.find(p => p.t === t.id && p.s === m))
                    .map(x => (x && x.nilai != null ? x : null)),
                r = avg(X.filter(Boolean).map(n100));
            return [
                nm(m),
                ...X.map(x => (x ? x.nilai : '-')),
                r,
                r === '-' ? '-' : +r >= kkm(k) ? 'ya' : 'belum',
                pct(ms, m)
            ];
        });
    } else {
        // per siswa: pemilih siswa tampil, pemilih kelas disembunyikan
        const sw = [...new Set(u.r === 'ortu' ? u.anak : mapelSaya().flatMap(k => k.members))];
        let sid = S.getItem('lsw');
        if (!sw.includes(sid)) sid = sw[0];
        const ks = mapelSaya().filter(k => k.members.includes(sid));
        $('#ks').hidden = true;
        $$('[data-kosong="ks"]').forEach(e => (e.hidden = true));
        lsw.replaceChildren(...sw.map(i => new Option(nm(i), i, false, i === sid)));
        lsw.hidden = !sw.length;
        $('#lswk').hidden = sw.length > 0;
        nama = nm(sid);
        head = ['Kelas & mapel', 'Tugas', 'Tenggat', 'Status', 'Nilai', 'Umpan balik'];
        rows = ks.flatMap(k =>
            db.tugas
                .filter(t => t.k === k.id && inP(t))
                .map(t => {
                    const x = db.kumpul.find(p => p.t === t.id && p.s === sid);
                    return [
                        k.nama + ' · ' + k.mapel,
                        t.judul,
                        d(t.tenggat),
                        x
                            ? x.st + (x.st === 'sudah dinilai' && telat(x) ? ' (terlambat)' : '')
                            : new Date(t.tenggat) < new Date()
                              ? 'terlewat'
                              : 'belum dikumpulkan',
                        x && x.nilai != null ? x.nilai : '-',
                        (x && x.fb) || '-'
                    ];
                })
        );
        if (sid)
            rows.push(
                ...ks.map(k => {
                    const v = db.tugas
                        .filter(t => t.k === k.id && inP(t))
                        .map(t => db.kumpul.find(p => p.t === t.id && p.s === sid))
                        .filter(x => x && x.nilai != null)
                        .map(n100);
                    return [
                        'Ringkasan ' + k.mapel,
                        'Rata-rata ' + avg(v) + ' (skala 100, KKM ' + kkm(k) + ')',
                        '',
                        'Progres materi ' +
                            pct(
                                db.materi.filter(m => m.k === k.id),
                                sid
                            ),
                        '',
                        ''
                    ];
                })
            );
    }
    // Kepala tabel -> pola #t-th; tiap baris -> pola #t-tr yang berisi sel-sel dari pola #t-td
    daftar(
        '#lh',
        't-th',
        head.map(t => ({ t }))
    );
    daftar(
        '#rows',
        't-tr',
        rows.map(r => ({ sel: r.map(v => pola('t-td', { t: v })) }))
    );
    $('#lkos').colSpan = head.length;
    const set = (id, key) => {
        const e = $('#' + id);
        e.onchange = () => {
            S.setItem(key, e.value);
            P.laporan();
        };
    };
    set('lm', 'lm');
    set('ld', 'ld');
    set('ls', 'ls');
    set('lsw', 'lsw');
    $('#pdf').onclick = () => print();
    $('#csv').onclick = () => {
        const t = [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'),
            a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv' }));
        a.download = `laporan-${mode}-${nama}${dr || sp ? `-${dr || 'awal'}_${sp || 'akhir'}` : ''}.csv`.replace(
            /[^\w.-]+/g,
            '_'
        );
        a.click();
    };
};
