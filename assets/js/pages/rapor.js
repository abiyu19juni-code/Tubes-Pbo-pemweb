/* Halaman Rapor Semester: nilai akhir tiap mapel (tugas + kuis), predikat, ketidakhadiran, dan catatan wali kelas.
   Siswa melihat rapornya sendiri, orang tua rapor anaknya, wali kelas rapor siswa rombelnya, admin semua rombel. Tampilannya ada di rapor.html */
// Predikat menurut KKM: rentang KKM-100 dibagi tiga (C, B, A); di bawah KKM = D
const predikat = (n, k) => {
    const m = kkm(k),
        i = (100 - m) / 3;
    return n == null ? null : n < m ? 'D' : n < m + i ? 'C' : n < m + 2 * i ? 'B' : 'A';
};
const PRED = { A: 'dinilai', B: 'dinilai', C: 'terkumpul', D: 'terlambat' };
const tabelRapor = $('.rap-tabel'),
    petunjukRapor = $('.rap-geser');
const cekLebarRapor = () => {
    const bisaGeser = tabelRapor.scrollWidth > tabelRapor.clientWidth;
    petunjukRapor.hidden = !bisaGeser || !$('#rows').children.length;
    if (bisaGeser) tabelRapor.tabIndex = 0;
    else tabelRapor.removeAttribute('tabindex');
};
const ukuranRapor = new ResizeObserver(cekLebarRapor);
ukuranRapor.observe(tabelRapor);
ukuranRapor.observe($('table', tabelRapor));
// Rekam akademik tetap tersedia setelah keanggotaan siswa berubah.
const mapelRekamSiswa = sid => {
    const tugasSiswa = new Set(db.kumpul.filter(x => x.s === sid).map(x => x.t)),
        kuisSiswa = new Set(db.kuisJ.filter(x => x.s === sid && x.selesai).map(x => x.q));
    return new Set([
        ...db.tugas.filter(t => tugasSiswa.has(t.id)).map(t => t.k),
        ...db.kuis.filter(q => kuisSiswa.has(q.id)).map(q => q.k),
        ...db.presensi.filter(p => Object.hasOwn(p.data, sid)).map(p => p.k)
    ]);
};
// Nilai satu siswa di satu mata pelajaran
const nilaiMapel = (k, s, tampilkanNilaiTersembunyi) => {
    const tugasMapel = db.tugas.filter(t => t.k === k.id),
        jawabanSiswa = db.kumpul.filter(x => x.s === s && tugasMapel.some(t => t.id === x.t)),
        tg = rata(jawabanSiswa.filter(x => x.nilai != null).map(n100)),
        kuisMapel = new Map(db.kuis.filter(q => q.k === k.id).map(q => [q.id, q])),
        jawabanKuis = db.kuisJ.filter(j => j.s === s && j.selesai && kuisMapel.has(j.q)),
        nilaiTersembunyi = jawabanKuis.some(j => !nilaiKuisTerlihat(kuisMapel.get(j.q))),
        ditahan = !tampilkanNilaiTersembunyi && nilaiTersembunyi,
        qz = ditahan ? null : rata(jawabanKuis.map(j => j.skor)),
        akhir = ditahan ? null : tg != null && qz != null ? Math.round(tg * 0.6 + qz * 0.4) : (tg ?? qz),
        bolong = k.members.includes(s)
            ? tugasMapel.filter(t => new Date(t.tenggat) < new Date() && !jawabanSiswa.some(x => x.t === t.id)).length
            : 0;
    return { tg, qz, akhir, bolong, nilaiTersembunyi, ditahan };
};
P.rapor = () => {
    const u = me(),
        S = sessionStorage,
        kosong = (judul, isiP) => {
            $('#rp').hidden = true;
            $('#rk0').hidden = false;
            isi($('#rk0'), { kosongJudul: judul, kosongIsi: isiP });
            $$('[data-berisi="rp"]').forEach(e => (e.hidden = true));
            $('#war').hidden = true;
        };
    isi($('#c'), {
        ket:
            u.r === 'siswa'
                ? 'Rapor Anda per semester. Nilai diperbarui otomatis setiap guru menilai tugas atau Anda menyelesaikan kuis.'
                : u.r === 'ortu'
                  ? 'Rapor anak Anda per semester, lengkap dengan ketidakhadiran dan catatan wali kelas.'
                  : 'Rapor siswa per semester. Wali kelas dapat menulis catatan untuk tiap siswa.'
    });
    // ----- pilihan semester: periode aktif dan periode dengan mapel atau catatan wali -----
    let L = u.r === 'ortu' ? u.anak || [] : [u.id];
    const ini = `${db.set.tahun}|${db.set.sem}`,
        periodeCatatan = db.catatan
            .filter(({ s, tahun, sem }) => {
                if (u.r === 'admin') return true;
                if (u.r !== 'guru') return L.includes(s);
                return db.rombel.some(
                    r =>
                        r.tahun === tahun &&
                        waliPerSemester(r, sem)?.id === u.id &&
                        anggotaPerSemester(r, sem).includes(s)
                );
            })
            .map(c => `${c.tahun}|${c.sem}`),
        sem = [...new Set([ini, ...db.classes.map(k => periodeMapel(k).join('|')), ...periodeCatatan])]
            .sort()
            .reverse();
    let semesterDipilih = S.getItem('rs');
    if (!sem.includes(semesterDipilih)) semesterDipilih = ini;
    const [T, SM] = semesterDipilih.split('|'),
        pilihSemester = $('#sm'),
        diSem = k => (k.tahun || db.set.tahun) === T && (k.sem || db.set.sem) === SM;
    pilihSemester.replaceChildren(
        ...sem.map(
            x =>
                new Option(
                    `Semester ${x.split('|')[1]} ${x.split('|')[0]}${x === ini ? ' (aktif)' : ''}`,
                    x,
                    false,
                    x === semesterDipilih
                )
        )
    );
    pilihSemester.onchange = () => {
        S.setItem('rs', pilihSemester.value);
        P.rapor();
    };
    // ----- siswa yang boleh dilihat -----
    if (u.r === 'guru' || u.r === 'admin') {
        const R = db.rombel.filter(r => r.tahun === T && (u.r === 'admin' || waliPerSemester(r, SM)?.id === u.id)),
            pilihRombel = $('#rr');
        let r = S.getItem('rr');
        if (!R.find(x => x.id === r)) r = R[0] && R[0].id;
        pilihRombel.replaceChildren(...R.map(x => new Option(x.nama, x.id, false, x.id === r)));
        pilihRombel.hidden = R.length < 2 && u.r === 'guru';
        pilihRombel.onchange = () => {
            S.setItem('rr', pilihRombel.value);
            S.removeItem('rw');
            P.rapor();
        };
        if (!R.length)
            return kosong(
                u.r === 'guru' ? 'Rapor dibuka oleh wali kelas' : 'Belum ada kelas',
                u.r === 'guru'
                    ? `Anda belum menjadi wali kelas pada semester ${SM} ${T}. Nilai siswa di kelas yang Anda ampu bisa dilihat di menu Laporan.`
                    : `Buat kelas tahun ajaran ${T} di menu Kelas & Wali Kelas, lalu rapor siswanya tampil di sini.`
            );
        L = anggotaPerSemester(cariRombel(r), SM);
    }
    const pilihSiswa = $('#sw');
    let sid = S.getItem('rw');
    if (!L.includes(sid)) sid = L[0];
    if (pilihSiswa) {
        pilihSiswa.replaceChildren(...L.map(x => new Option(nm(x), x, false, x === sid)));
        pilihSiswa.hidden = L.length < 2;
        pilihSiswa.onchange = () => {
            S.setItem('rw', pilihSiswa.value);
            P.rapor();
        };
    }
    if (!sid)
        return kosong(
            'Belum ada siswa',
            u.r === 'ortu'
                ? 'Akun Anda belum terhubung ke siswa. Hubungi admin sekolah.'
                : 'Kelas ini belum punya siswa.'
        );
    $('#rk0').hidden = true;
    $('#rp').hidden = false;
    $$('[data-berisi="rp"]').forEach(e => (e.hidden = false));

    // ----- isi rapor -----
    const x = db.users.find(y => y.id === sid) || {},
        rekam = mapelRekamSiswa(sid),
        K = db.classes
            .filter(k => diSem(k) && (k.members.includes(sid) || rekam.has(k.id)))
            .sort((a, b) => a.mapel.localeCompare(b.mapel)),
        rb =
            db.rombel.find(r => r.tahun === T && anggotaPerSemester(r, SM).includes(sid)) ||
            K.filter(k => k.members.includes(sid))
                .map(k => cariRombel(k.rombel))
                .find(Boolean),
        N = K.map(k => ({ k, ...nilaiMapel(k, sid, u.r === 'guru' || u.r === 'admin') })),
        nilaiAkhir = N.map(n => n.akhir).filter(n => n != null),
        // Siswa yang pindah rombel bisa punya dua mapel bernama sama dalam satu semester: beri nama kelasnya.
        mapelGanda = new Set(N.map(n => n.k.mapel).filter((m, i, semua) => semua.indexOf(m) !== i)),
        namaMapel = k => (mapelGanda.has(k.mapel) ? `${k.mapel} (${k.nama})` : k.mapel),
        c = { H: 0, S: 0, I: 0, A: 0 };
    db.presensi.filter(p => K.some(k => k.id === p.k) && p.data[sid]).forEach(p => c[p.data[sid]]++);
    const tot = c.H + c.S + c.I + c.A,
        cocokCatatan = z => z.s === sid && z.tahun === T && z.sem === SM,
        catatanWali = db.catatan
            .filter(cocokCatatan)
            .reduce(
                (terbaru, z) => (!terbaru || (Date.parse(z.t) || 0) >= (Date.parse(terbaru.t) || 0) ? z : terbaru),
                null
            ),
        wali = waliPerSemester(rb, SM),
        bisaCatat = u.r === 'admin' || (u.r === 'guru' && wali?.id === u.id);
    isi($('#rp'), {
        judul: `Semester ${SM} · Tahun Ajaran ${T}`,
        nama: x.n || nm(sid),
        nis: x.nis || '-',
        rombel: rb ? `${rb.nama} (tingkat ${rb.tingkat})` : '-',
        wali: wali?.nama || '-',
        rata: nilaiAkhir.length && !N.some(n => n.ditahan) ? String(rata(nilaiAkhir)) : '-',
        S: c.S + ' kali',
        I: c.I + ' kali',
        A: c.A + ' kali',
        hadir: tot ? `${Math.round((c.H / tot) * 100)}% dari ${tot} pertemuan` : 'belum ada presensi',
        catatan: catatanWali && catatanWali.isi ? catatanWali.isi : 'Belum ada catatan dari wali kelas.',
        bisaCatat
    });
    daftar(
        '#rows',
        't-rapor',
        N.map((n, i) => {
            const p = predikat(n.akhir, n.k);
            return {
                no: i + 1,
                mapel: namaMapel(n.k),
                guru: nm(n.k.guru),
                kkm: kkm(n.k),
                tugas: n.tg ?? '-',
                kuis: n.qz ?? '-',
                akhir: n.akhir ?? '-',
                predikat: p ? tag(p, PRED[p]) : '-',
                tuntas: n.ditahan
                    ? 'Ada nilai kuis yang belum ditampilkan'
                    : n.akhir == null
                      ? 'belum ada nilai'
                      : tuntas(n.akhir, n.k),
                bolong: n.bolong ? n.bolong + ' tugas tidak dikumpulkan' : ''
            };
        })
    );
    tabelRapor.scrollLeft = 0;
    cekLebarRapor();
    if (bisaCatat) {
        $('#ct').value = catatanWali ? catatanWali.isi : '';
        $('#cf').onsubmit = e => {
            e.preventDefault();
            pastikanTerbaru();
            db.catatan = db.catatan.filter(z => !cocokCatatan(z));
            db.catatan.push({
                ...catatanWali,
                s: sid,
                tahun: T,
                sem: SM,
                isi: $('#ct').value.trim(),
                oleh: u.id,
                t: new Date().toISOString()
            });
            save();
            P.rapor();
            flash('Catatan wali kelas disimpan.', 1);
        };
    }
    $('#ctk').onclick = () => print();
    $('#csvr').onclick = () =>
        unduh(
            `rapor-${x.n || sid}-${SM}-${T}.csv`.replace(/[^\w.-]+/g, '_'),
            csv([
                ['Nama', x.n],
                ['NIS', x.nis || ''],
                ['Kelas', rb ? rb.nama : ''],
                ['Semester', SM + ' ' + T],
                [],
                ['Mata pelajaran', 'KKM', 'Tugas', 'Kuis', 'Nilai akhir', 'Predikat'],
                ...N.map(n => [
                    namaMapel(n.k),
                    kkm(n.k),
                    n.tg ?? '',
                    n.qz ?? '',
                    n.akhir ?? '',
                    predikat(n.akhir, n.k) || ''
                ]),
                [],
                ['Sakit', c.S],
                ['Izin', c.I],
                ['Tanpa keterangan', c.A],
                ['Catatan wali kelas', catatanWali ? catatanWali.isi : '']
            ])
        );
    // ringkasan rapor ke WhatsApp orang tua (wali kelas & admin), memakai nomor HP orang tua yang diisi admin
    const o = bisaCatat && ortuDari(sid).find(y => y.hp),
        link =
            o &&
            tautanWhatsApp(
                o.hp,
                `Yth. ${o.n}, berikut ringkasan rapor ${x.n} semester ${SM} ${T}: ` +
                    (N.filter(n => n.akhir != null && !n.nilaiTersembunyi)
                        .map(n => `${namaMapel(n.k)} ${n.akhir} (${predikat(n.akhir, n.k)})`)
                        .join(', ') || 'belum ada nilai yang bisa ditampilkan') +
                    `. Ketidakhadiran: sakit ${c.S}, izin ${c.I}, tanpa keterangan ${c.A}. Rapor lengkap dapat dilihat di ELMA. Terima kasih. - ${u.n}`
            );
    $('#war').hidden = !link;
    if (link) $('#war').href = link;
};
