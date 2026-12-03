/* Halaman Laporan: rekap nilai per kelas atau per siswa. Tampilannya ada di laporan.html */
/* 11 Laporan */
// Laporan per kelas & mapel atau per siswa, dengan filter periode tenggat (SRS fitur 11)
P.laporan = () => {
    const u = me(),
        S = sessionStorage,
        mode = S.getItem('lm') || 'kelas',
        dariTanggal = S.getItem('ld') || '',
        sampaiTanggal = S.getItem('ls') || '',
        dalamPeriode = t => {
            if (!dariTanggal && !sampaiTanggal) return true;
            const tanggal = new Date(t.tenggat).toLocaleDateString('sv');
            return (!dariTanggal || tanggal >= dariTanggal) && (!sampaiTanggal || tanggal <= sampaiTanggal);
        },
        rataTeks = v => (v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '-'),
        persenSelesai = (materiMapel, m) =>
            materiMapel.length
                ? Math.round((materiMapel.filter(x => x.done.includes(m)).length / materiMapel.length) * 100) + '%'
                : '-',
        pilihSiswa = $('#lsw');
    let head, rows, nama;
    $('#lm').value = mode;
    $('#ld').value = dariTanggal;
    $('#ls').value = sampaiTanggal;
    if (mode === 'kelas') {
        // per kelas: pemilih kelas tampil, pemilih siswa disembunyikan
        const s = selK(),
            k = db.classes.find(x => x.id === s.c),
            tugasMapel = db.tugas.filter(t => t.k === s.c && dalamPeriode(t)),
            materiMapel = db.materi.filter(m => m.k === s.c);
        pilihSiswa.hidden = true;
        $('#lswk').hidden = true;
        const siswaMapel = k ? k.members.filter(m => u.r !== 'ortu' || u.anak.includes(m)) : [];
        nama = k ? k.nama + '-' + k.mapel : 'kelas';
        head = ['Siswa', ...tugasMapel.map(t => t.judul), 'Rata-rata', 'Progres materi'];
        // nilai tiap tugas ditampilkan apa adanya; rata-rata memakai skala 0-100 (tugas bisa bermaks 50, dst.) lalu dibandingkan dengan KKM
        head.splice(-2, 1, 'Rata-rata (skala 100)', 'Tuntas KKM ' + kkm(k));
        rows = siswaMapel.map(m => {
            const X = tugasMapel
                    .map(t => db.kumpul.find(p => p.t === t.id && p.s === m))
                    .map(x => (x && x.nilai != null ? x : null)),
                r = rataTeks(X.filter(Boolean).map(n100));
            return [
                nm(m),
                ...X.map(x => (x ? x.nilai : '-')),
                r,
                r === '-' ? '-' : +r >= kkm(k) ? 'ya' : 'belum',
                persenSelesai(materiMapel, m)
            ];
        });
    } else {
        // per siswa: pemilih siswa tampil, pemilih kelas disembunyikan
        const mapelSaatIni = mapelSaya(),
            idMapelSaatIni = new Set(mapelSaatIni.map(k => k.id)),
            mapelLaporan = db.classes.filter(k => u.r !== 'guru' || k.guru === u.id),
            idMapelLaporan = new Set(mapelLaporan.map(k => k.id)),
            tugasLaporan = db.tugas.filter(t => idMapelLaporan.has(t.k)),
            idTugasLaporan = new Set(tugasLaporan.map(t => t.id)),
            jawabanLaporan = db.kumpul.filter(x => idTugasLaporan.has(x.t)),
            // Siswa yang pindah rombel tetap bisa dipilih lewat jawabannya di semester aktif; alumni tidak ikut terdaftar.
            idMapelAktif = new Set(mapelLaporan.filter(aktif).map(k => k.id)),
            idTugasAktif = new Set(tugasLaporan.filter(t => idMapelAktif.has(t.k)).map(t => t.id)),
            daftarSiswa = [
                ...new Set(
                    u.r === 'ortu'
                        ? u.anak || []
                        : [
                              ...mapelSaatIni.flatMap(k => k.members),
                              ...jawabanLaporan.filter(x => idTugasAktif.has(x.t)).map(x => x.s)
                          ]
                )
            ],
            // Mapel semester lain diberi label periode agar Ganjil dan Genap tidak tertukar.
            labelMapel = k => {
                const [tahun, sem] = periodeMapel(k);
                return k.nama + ' · ' + k.mapel + (aktif(k) ? '' : ` (${sem} ${tahun})`);
            };
        let sid = S.getItem('lsw');
        if (!daftarSiswa.includes(sid)) sid = daftarSiswa[0];
        const jawabanSiswa = new Map(jawabanLaporan.filter(x => x.s === sid).map(x => [x.t, x])),
            tugasPerMapel = new Map();
        for (const t of tugasLaporan) {
            if (!dalamPeriode(t)) continue;
            if (!tugasPerMapel.has(t.k)) tugasPerMapel.set(t.k, []);
            tugasPerMapel.get(t.k).push(t);
        }
        const mapelSiswa = mapelLaporan.flatMap(k => {
            const anggota = idMapelSaatIni.has(k.id) && k.members.includes(sid),
                semuaTugas = tugasPerMapel.get(k.id) || [],
                tugas = anggota ? semuaTugas : semuaTugas.filter(t => jawabanSiswa.has(t.id));
            return anggota || tugas.length ? [{ k, tugas, anggota }] : [];
        });
        $('#ks').hidden = true;
        $$('[data-kosong="ks"]').forEach(e => (e.hidden = true));
        pilihSiswa.replaceChildren(...daftarSiswa.map(i => new Option(nm(i), i, false, i === sid)));
        pilihSiswa.hidden = !daftarSiswa.length;
        $('#lswk').hidden = daftarSiswa.length > 0;
        nama = nm(sid);
        head = ['Kelas & mapel', 'Tugas', 'Tenggat', 'Status', 'Nilai', 'Umpan balik'];
        rows = mapelSiswa.flatMap(({ k, tugas }) =>
            tugas.map(t => {
                const x = jawabanSiswa.get(t.id);
                return [
                    labelMapel(k),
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
                ...mapelSiswa.map(({ k, tugas, anggota }) => {
                    const v = tugas
                        .map(t => jawabanSiswa.get(t.id))
                        .filter(x => x && x.nilai != null)
                        .map(n100);
                    return [
                        'Ringkasan ' + labelMapel(k),
                        'Rata-rata ' + rataTeks(v) + ' (skala 100, KKM ' + kkm(k) + ')',
                        '',
                        'Progres materi ' +
                            (anggota
                                ? persenSelesai(
                                      db.materi.filter(m => m.k === k.id),
                                      sid
                                  )
                                : '-'),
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
    const pasangPilihan = (id, key) => {
        const e = $('#' + id);
        e.onchange = () => {
            S.setItem(key, e.value);
            P.laporan();
        };
    };
    pasangPilihan('lm', 'lm');
    pasangPilihan('ld', 'ld');
    pasangPilihan('ls', 'ls');
    pasangPilihan('lsw', 'lsw');
    $('#pdf').onclick = () => print();
    $('#csv').onclick = () =>
        unduh(
            `laporan-${mode}-${nama}${dariTanggal || sampaiTanggal ? `-${dariTanggal || 'awal'}_${sampaiTanggal || 'akhir'}` : ''}.csv`.replace(
                /[^\w.-]+/g,
                '_'
            ),
            csv([head, ...rows])
        );
};
