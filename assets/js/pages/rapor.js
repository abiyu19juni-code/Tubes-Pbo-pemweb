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
P.rapor = () => {
    const u = me(),
        S = sessionStorage,
        kosong = (judul, isiP) => {
            $('#rp').hidden = true;
            $('#rk0').hidden = false;
            isi($('#rk0'), { kosongJudul: judul, kosongIsi: isiP });
            $$('[data-berisi="rp"]').forEach(e => (e.hidden = true));
            $('#war').hidden = true;
        },
        // mode API: pilihan semester/kelas/siswa memuat ulang rapor dari server (muatData.rapor membaca sessionStorage)
        ulang = PAKAI_API
            ? async () => {
                  try {
                      await muatData.rapor();
                  } catch (e) {
                      return flash(e.message);
                  }
                  P.rapor();
              }
            : P.rapor;
    isi($('#c'), {
        ket:
            u.r === 'siswa'
                ? 'Rapor Anda per semester. Nilai diperbarui otomatis setiap guru menilai tugas atau Anda menyelesaikan kuis.'
                : u.r === 'ortu'
                  ? 'Rapor anak Anda per semester, lengkap dengan ketidakhadiran dan catatan wali kelas.'
                  : 'Rapor siswa per semester. Wali kelas dapat menulis catatan untuk tiap siswa.'
    });
    const ini = `${db.set.tahun}|${db.set.sem}`;
    let L = u.r === 'ortu' ? u.anak || [] : [u.id],
        sem,
        semesterDipilih,
        R = [],
        r;
    if (PAKAI_API) {
        const p = db.rapor.pilihan,
            kunci = o => `${o.tahun_ajaran}|${o.semester}`;
        sem = [...new Set(p.pilihanPeriode.map(kunci))].sort().reverse();
        semesterDipilih = kunci(p.periode);
        R = p.rombel;
        r = db.rapor.rombel?.id;
        if (u.r === 'ortu') L = p.siswa.map(x => x.id);
    } else {
        // ----- pilihan semester: periode aktif dan periode dengan mapel atau catatan wali -----
        const periodeCatatan = db.catatan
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
            .map(c => `${c.tahun}|${c.sem}`);
        sem = [...new Set([ini, ...db.classes.map(k => periodeMapel(k).join('|')), ...periodeCatatan])]
            .sort()
            .reverse();
        semesterDipilih = S.getItem('rs');
        if (!sem.includes(semesterDipilih)) semesterDipilih = ini;
    }
    const [T, SM] = semesterDipilih.split('|'),
        pilihSemester = $('#sm');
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
        ulang();
    };
    // ----- siswa yang boleh dilihat -----
    if (u.r === 'guru' || u.r === 'admin') {
        const pilihRombel = $('#rr');
        if (!PAKAI_API) {
            R = db.rombel.filter(r => r.tahun === T && (u.r === 'admin' || waliPerSemester(r, SM)?.id === u.id));
            r = S.getItem('rr');
            if (!R.find(x => x.id === r)) r = R[0] && R[0].id;
        }
        pilihRombel.replaceChildren(...R.map(x => new Option(x.nama, x.id, false, x.id === r)));
        pilihRombel.hidden = !R.length || (R.length < 2 && u.r === 'guru');
        pilihRombel.onchange = () => {
            S.setItem('rr', pilihRombel.value);
            S.removeItem('rw');
            ulang();
        };
        if (!R.length) {
            $('#sw').hidden = true;
            return kosong(
                u.r === 'guru' ? 'Rapor dibuka oleh wali kelas' : 'Belum ada kelas',
                u.r === 'guru'
                    ? `Anda belum menjadi wali kelas pada semester ${SM} ${T}. Nilai siswa di kelas yang Anda ampu bisa dilihat di menu Laporan.`
                    : `Buat kelas tahun ajaran ${T} di menu Kelas & Wali Kelas, lalu rapor siswanya tampil di sini.`
            );
        }
        L = PAKAI_API ? db.rapor.rombel.siswa : anggotaPerSemester(cariRombel(r), SM);
    }
    const pilihSiswa = $('#sw');
    let sid = PAKAI_API ? db.rapor.sid : S.getItem('rw');
    if (!L.includes(sid)) sid = L[0];
    if (pilihSiswa) {
        pilihSiswa.replaceChildren(...L.map(x => new Option(nm(x), x, false, x === sid)));
        pilihSiswa.hidden = L.length < 2;
        pilihSiswa.onchange = () => {
            S.setItem('rw', pilihSiswa.value);
            ulang();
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
    tampilkanRapor(PAKAI_API ? raporServer(T, SM, sid) : raporLokal(T, SM, sid), u);
};
// Rapor dari GET /api/rapor (nilai, predikat, presensi, dan catatan dihitung server)
const raporServer = (T, SM, sid) => {
    const x = db.rapor.lihat;
    return {
        T,
        SM,
        sid,
        nama: x.siswa.nama,
        nis: x.siswa.nis,
        rombel: x.kelas,
        wali: x.kelas?.wali,
        N: x.mapel.map(m => ({
            mapel: m.mapel,
            kelas: m.nama_kelas,
            guru: m.guru || 'Akun dihapus',
            k: { kkm: m.kkm },
            tg: m.tugas,
            qz: m.kuis,
            akhir: m.akhir,
            predikat: m.predikat,
            ditahan: m.ditahan,
            nilaiTersembunyi: m.nilaiTersembunyi,
            bolong: m.bolong
        })),
        c: { H: x.presensi.hadir, S: x.presensi.sakit, I: x.presensi.izin, A: x.presensi.alpa },
        catatan: x.catatan?.isi || '',
        bisaCatat: x.bolehMenulis,
        ortu: x.ortu[0],
        simpan: async isiCatatan => {
            const h = await api('PUT', 'rapor/catatan', {
                siswa: sid,
                tahun: T,
                semester: SM,
                isi: isiCatatan,
                versi: x.catatan ? x.catatan.versi : null
            });
            if (h.ok) return true;
            if (h.status === 409) await segarkanHalaman(h.galat, 0);
            else flash(h.galat);
            return false;
        }
    };
};
// Rapor prototipe: dihitung dari data di penyimpanan browser
const raporLokal = (T, SM, sid) => {
    const u = me(),
        diSem = k => (k.tahun || db.set.tahun) === T && (k.sem || db.set.sem) === SM,
        x = db.users.find(y => y.id === sid) || {},
        rekam = mapelRekamSiswa(sid),
        K = db.classes
            .filter(k => diSem(k) && (k.members.includes(sid) || rekam.has(k.id)))
            .sort((a, b) => a.mapel.localeCompare(b.mapel)),
        rb =
            db.rombel.find(r => r.tahun === T && anggotaPerSemester(r, SM).includes(sid)) ||
            K.filter(k => k.members.includes(sid))
                .map(k => cariRombel(k.rombel))
                .find(Boolean),
        c = { H: 0, S: 0, I: 0, A: 0 },
        cocokCatatan = z => z.s === sid && z.tahun === T && z.sem === SM,
        catatanWali = db.catatan
            .filter(cocokCatatan)
            .reduce(
                (terbaru, z) => (!terbaru || (Date.parse(z.t) || 0) >= (Date.parse(terbaru.t) || 0) ? z : terbaru),
                null
            ),
        wali = waliPerSemester(rb, SM),
        bisaCatat = u.r === 'admin' || (u.r === 'guru' && wali?.id === u.id);
    db.presensi.filter(p => K.some(k => k.id === p.k) && p.data[sid]).forEach(p => c[p.data[sid]]++);
    return {
        T,
        SM,
        sid,
        nama: x.n || nm(sid),
        nis: x.nis,
        rombel: rb,
        wali: wali?.nama,
        N: K.map(k => {
            const n = nilaiMapel(k, sid, u.r === 'guru' || u.r === 'admin');
            return { mapel: k.mapel, kelas: k.nama, guru: nm(k.guru), k, ...n, predikat: predikat(n.akhir, k) };
        }),
        c,
        catatan: catatanWali && catatanWali.isi ? catatanWali.isi : '',
        bisaCatat,
        ortu: bisaCatat ? ortuDari(sid).find(y => y.hp) : null,
        simpan: async isiCatatan => {
            pastikanTerbaru();
            db.catatan = db.catatan.filter(z => !cocokCatatan(z));
            db.catatan.push({
                ...catatanWali,
                s: sid,
                tahun: T,
                sem: SM,
                isi: isiCatatan,
                oleh: u.id,
                t: new Date().toISOString()
            });
            return save();
        }
    };
};
// Isi kartu rapor, tabel nilai, catatan wali, cetak, CSV, dan ringkasan WhatsApp dari satu bentuk data (lokal atau server)
const tampilkanRapor = (m, u) => {
    const { T, SM, N, c } = m,
        nilaiAkhir = N.map(n => n.akhir).filter(n => n != null),
        // Siswa yang pindah rombel bisa punya dua mapel bernama sama dalam satu semester: beri nama kelasnya.
        mapelGanda = new Set(N.map(n => n.mapel).filter((x, i, semua) => semua.indexOf(x) !== i)),
        namaMapel = n => (mapelGanda.has(n.mapel) ? `${n.mapel} (${n.kelas})` : n.mapel),
        tot = c.H + c.S + c.I + c.A;
    isi($('#rp'), {
        judul: `Semester ${SM} · Tahun Ajaran ${T}`,
        nama: m.nama,
        nis: m.nis || '-',
        rombel: m.rombel ? `${m.rombel.nama} (tingkat ${m.rombel.tingkat})` : '-',
        wali: m.wali || '-',
        rata: nilaiAkhir.length && !N.some(n => n.ditahan) ? String(rata(nilaiAkhir)) : '-',
        S: c.S + ' kali',
        I: c.I + ' kali',
        A: c.A + ' kali',
        hadir: tot ? `${Math.round((c.H / tot) * 100)}% dari ${tot} pertemuan` : 'belum ada presensi',
        catatan: m.catatan || 'Belum ada catatan dari wali kelas.',
        bisaCatat: m.bisaCatat
    });
    daftar(
        '#rows',
        't-rapor',
        N.map((n, i) => ({
            no: i + 1,
            mapel: namaMapel(n),
            guru: n.guru,
            kkm: kkm(n.k),
            tugas: n.tg ?? '-',
            kuis: n.qz ?? '-',
            akhir: n.akhir ?? '-',
            predikat: n.predikat ? tag(n.predikat, PRED[n.predikat]) : '-',
            tuntas: n.ditahan
                ? 'Ada nilai kuis yang belum ditampilkan'
                : n.akhir == null
                  ? 'belum ada nilai'
                  : tuntas(n.akhir, n.k),
            bolong: n.bolong ? n.bolong + ' tugas tidak dikumpulkan' : ''
        }))
    );
    tabelRapor.scrollLeft = 0;
    cekLebarRapor();
    if (m.bisaCatat) {
        $('#ct').value = m.catatan;
        $('#cf').onsubmit = async e => {
            e.preventDefault();
            if (!(await m.simpan($('#ct').value.trim()))) return;
            if (PAKAI_API) return segarkanHalaman('Catatan wali kelas disimpan.');
            P.rapor();
            flash('Catatan wali kelas disimpan.', 1);
        };
    }
    $('#ctk').onclick = () => print();
    $('#csvr').onclick = () =>
        unduh(
            `rapor-${m.nama}-${SM}-${T}.csv`.replace(/[^\w.-]+/g, '_'),
            csv([
                ['Nama', m.nama],
                ['NIS', m.nis || ''],
                ['Kelas', m.rombel ? m.rombel.nama : ''],
                ['Semester', SM + ' ' + T],
                [],
                ['Mata pelajaran', 'KKM', 'Tugas', 'Kuis', 'Nilai akhir', 'Predikat'],
                ...N.map(n => [namaMapel(n), kkm(n.k), n.tg ?? '', n.qz ?? '', n.akhir ?? '', n.predikat || '']),
                [],
                ['Sakit', c.S],
                ['Izin', c.I],
                ['Tanpa keterangan', c.A],
                ['Catatan wali kelas', m.catatan]
            ])
        );
    // ringkasan rapor ke WhatsApp orang tua (wali kelas & admin), memakai nomor HP orang tua yang diisi admin
    const o = m.ortu,
        link =
            o &&
            tautanWhatsApp(
                o.hp,
                `Yth. ${o.n}, berikut ringkasan rapor ${m.nama} semester ${SM} ${T}: ` +
                    (N.filter(n => n.akhir != null && !n.nilaiTersembunyi)
                        .map(n => `${namaMapel(n)} ${n.akhir} (${n.predikat})`)
                        .join(', ') || 'belum ada nilai yang bisa ditampilkan') +
                    `. Ketidakhadiran: sakit ${c.S}, izin ${c.I}, tanpa keterangan ${c.A}. Rapor lengkap dapat dilihat di ELMA. Terima kasih. - ${u.n}`
            );
    $('#war').hidden = !link;
    if (link) $('#war').href = link;
};
