/* Halaman Laporan: rekap nilai per kelas atau per siswa. Tampilannya ada di laporan.html */
/* 11 Laporan */
const tabelLaporan = $('#ltabel');
const segarkanGeserLaporan = () => {
    const bisaGeser = tabelLaporan.scrollWidth > tabelLaporan.clientWidth;
    $('#lgeser').hidden = !bisaGeser;
    tabelLaporan.tabIndex = bisaGeser ? 0 : -1;
};
new ResizeObserver(segarkanGeserLaporan).observe(tabelLaporan);

// Laporan per kelas & mapel atau per siswa, dengan filter periode tenggat (SRS fitur 11)
P.laporan = () => {
    const u = me(),
        S = sessionStorage,
        mode = S.getItem('lm') || 'kelas',
        laporan = PAKAI_API ? db.laporan : null,
        pilihanPeriode = $('#lperiode'),
        periode = laporan?.periode,
        kunciPeriode = p => p.tahun + '|' + p.sem,
        mapelTerpilih = laporan ? db.classes.filter(k => u.r !== 'ortu' || k.members.length) : mapelSaya(),
        dariTanggal = S.getItem('ld') || '',
        sampaiTanggal = S.getItem('ls') || '',
        dalamPeriode = t => {
            if (!dariTanggal && !sampaiTanggal) return true;
            const tanggal = new Date(t.tenggat).toLocaleDateString('sv');
            return (!dariTanggal || tanggal >= dariTanggal) && (!sampaiTanggal || tanggal <= sampaiTanggal);
        },
        // kuis memakai waktu tutup sebagai tenggatnya
        diPeriode = x => dalamPeriode({ tenggat: x.tenggat || x.tutup }),
        // nilai kuis yang disembunyikan guru tidak ditampilkan ke orang tua (aturan A3)
        nilaiDi = (k, s) => nilaiMapel(k, s, u.r !== 'ortu', diPeriode),
        teksNilai = n => (n == null ? '-' : n),
        judulTugas = t => t.judul + (t.max && t.max !== 100 ? ` (maks ${t.max})` : ''),
        persenSelesai = (materiMapel, m) =>
            materiMapel.length
                ? Math.round((materiMapel.filter(x => x.done.includes(m)).length / materiMapel.length) * 100) + '%'
                : '-',
        pilihSiswa = $('#lsw');
    let head, rows, nama;
    $('#lm').value = mode;
    $('#ld').value = dariTanggal;
    $('#ls').value = sampaiTanggal;
    if (periode) {
        $('#lperiode-wrap').hidden = false;
        pilihanPeriode.replaceChildren(
            ...laporan.pilihan.map(p => {
                const nama =
                    p.sem + ' ' + p.tahun + (p.sem === db.set.sem && p.tahun === db.set.tahun ? ' (aktif)' : '');
                return new Option(nama, kunciPeriode(p), false, kunciPeriode(p) === kunciPeriode(periode));
            })
        );
        const info = $('#lperiode-info');
        info.hidden = false;
        info.textContent = 'Semester ' + pilihanPeriode.selectedOptions[0].textContent;
        pilihanPeriode.onchange = async () => {
            const pilihan = pilihanPeriode.value,
                fokus = document.activeElement === pilihanPeriode;
            pilihanPeriode.disabled = true;
            info.textContent = 'Memuat laporan semester…';
            try {
                await muatData.laporan(pilihan);
                S.setItem('laporan-periode:' + u.id, pilihan);
            } catch (e) {
                flash(e.message);
            } finally {
                P.laporan();
                pilihanPeriode.disabled = false;
                if (fokus && document.activeElement === document.body) pilihanPeriode.focus();
            }
        };
    }
    if (mode === 'kelas') {
        // per kelas: pemilih kelas tampil, pemilih siswa disembunyikan
        const s = selK(mapelTerpilih),
            k = db.classes.find(x => x.id === s.c),
            tugasMapel = db.tugas.filter(t => t.k === s.c && dalamPeriode(t)),
            materiMapel = db.materi.filter(m => m.k === s.c);
        pilihSiswa.hidden = true;
        $('#lswk').hidden = true;
        const siswaMapel = k ? k.members.filter(m => u.r !== 'ortu' || u.anak.includes(m)) : [];
        nama = k ? k.nama + '-' + k.mapel : 'kelas';
        // nilai tiap tugas ditampilkan apa adanya; rata-rata dan nilai akhir memakai skala 0-100 dan rumus rapor
        head = [
            'Siswa',
            ...tugasMapel.map(judulTugas),
            'Rata-rata tugas',
            'Rata-rata kuis',
            'Nilai akhir',
            'Tuntas KKM ' + kkm(k),
            'Progres materi'
        ];
        rows = siswaMapel.map(m => {
            const X = tugasMapel
                    .map(t => db.kumpul.find(p => p.t === t.id && p.s === m))
                    .map(x => (x && x.nilai != null ? x : null)),
                n = nilaiDi(k, m);
            return [
                nm(m),
                ...X.map(x => (x ? x.nilai : '-')),
                teksNilai(n.tg),
                n.ditahan ? 'disembunyikan guru' : teksNilai(n.qz),
                teksNilai(n.akhir),
                n.akhir == null ? '-' : n.akhir >= kkm(k) ? 'ya' : 'belum',
                persenSelesai(materiMapel, m)
            ];
        });
    } else {
        // per siswa: pemilih siswa tampil, pemilih kelas disembunyikan
        const mapelSaatIni = mapelTerpilih,
            idMapelSaatIni = new Set(mapelSaatIni.map(k => k.id)),
            mapelLaporan = db.classes.filter(k => u.r !== 'guru' || k.guru === u.id),
            idMapelLaporan = new Set(mapelLaporan.map(k => k.id)),
            tugasLaporan = db.tugas.filter(t => idMapelLaporan.has(t.k)),
            idTugasLaporan = new Set(tugasLaporan.map(t => t.id)),
            jawabanLaporan = db.kumpul.filter(x => idTugasLaporan.has(x.t)),
            // Siswa yang pindah rombel tetap bisa dipilih lewat jawabannya di semester aktif; alumni tidak ikut terdaftar.
            idMapelAktif = new Set(mapelLaporan.filter(k => periode || aktif(k)).map(k => k.id)),
            idTugasAktif = new Set(tugasLaporan.filter(t => idMapelAktif.has(t.k)).map(t => t.id)),
            mapelKuis = new Map(db.kuis.filter(diPeriode).map(q => [q.id, q.k])),
            daftarSiswa = [
                ...new Set(
                    u.r === 'ortu'
                        ? u.anak || []
                        : [
                              ...mapelSaatIni.flatMap(k => k.members),
                              ...jawabanLaporan.filter(x => idTugasAktif.has(x.t)).map(x => x.s),
                              ...db.kuisJ.filter(x => x.selesai && idMapelAktif.has(mapelKuis.get(x.q))).map(x => x.s)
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
            tugasPerMapel = new Map(),
            adaKuisSiswa = new Set(db.kuisJ.filter(x => x.s === sid && x.selesai).map(x => mapelKuis.get(x.q)));
        for (const t of tugasLaporan) {
            if (!dalamPeriode(t)) continue;
            if (!tugasPerMapel.has(t.k)) tugasPerMapel.set(t.k, []);
            tugasPerMapel.get(t.k).push(t);
        }
        const mapelSiswa = mapelLaporan.flatMap(k => {
            const anggota = idMapelSaatIni.has(k.id) && k.members.includes(sid),
                semuaTugas = tugasPerMapel.get(k.id) || [],
                tugas = anggota ? semuaTugas : semuaTugas.filter(t => jawabanSiswa.has(t.id));
            return anggota || tugas.length || adaKuisSiswa.has(k.id) ? [{ k, tugas, anggota }] : [];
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
                    x && x.nilai != null ? `${x.nilai}/${t.max || 100}` : '-',
                    (x && x.fb) || '-'
                ];
            })
        );
        if (sid)
            rows.push(
                ...mapelSiswa.map(({ k, anggota }) => {
                    const n = nilaiDi(k, sid);
                    return [
                        'Ringkasan ' + labelMapel(k),
                        `Nilai akhir ${teksNilai(n.akhir)} (tugas ${teksNilai(n.tg)}, kuis ${n.ditahan ? 'disembunyikan' : teksNilai(n.qz)}; skala 100, KKM ${kkm(k)})`,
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
    segarkanGeserLaporan();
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
            `laporan-${mode}-${nama}${periode ? '-' + periode.sem + '-' + periode.tahun.replace('/', '-') : ''}${dariTanggal || sampaiTanggal ? `-${dariTanggal || 'awal'}_${sampaiTanggal || 'akhir'}` : ''}.csv`.replace(
                /[^\w.-]+/g,
                '_'
            ),
            csv([head, ...rows])
        );
};
