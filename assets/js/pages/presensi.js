/* Halaman Presensi: guru mengisi kehadiran tiap pertemuan; siswa dan orang tua melihat riwayatnya. Tampilannya ada di presensi.html
   Data: db.presensi = { id, k, tgl: 'YYYY-MM-DD', topik, data: { idSiswa: 'H'|'S'|'I'|'A' }, ket: { idSiswa: 'keterangan' } } */
const STATUS_PRESENSI = {
    H: ['hadir', 'dinilai'],
    S: ['sakit', 'terkumpul'],
    I: ['izin', 'terlambat-soft'],
    A: ['alpa', 'terlambat']
};
const tglIni = () => new Date().toLocaleDateString('sv'); // YYYY-MM-DD menurut jam lokal
const tglP = t =>
    new Date(t + 'T00:00').toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });
const hitungP = (L, s) => {
    const c = { H: 0, S: 0, I: 0, A: 0 };
    L.forEach(p => {
        const v = s ? p.data[s] : null;
        if (v) c[v]++;
        else if (!s) Object.values(p.data).forEach(x => c[x]++);
    });
    return c;
};
const persenP = c => {
    const t = c.H + c.S + c.I + c.A;
    return t ? Math.round((c.H / t) * 100) : null;
};
const kartuP = c => {
    const p = persenP(c);
    return [
        { n: p == null ? '-' : p + '%', label: 'Kehadiran' },
        { n: c.H, label: 'Hadir' },
        { n: c.S, label: 'Sakit' },
        { n: c.I, label: 'Izin' },
        { n: c.A, label: 'Alpa (tanpa keterangan)' }
    ];
};
// ----- Siswa & orang tua: kartu identitas, pilihan tahun akademik, rekap per mapel (buka-tutup), dan panel detail pertemuan -----
const STATUS_KARTU = { H: ['HADIR', 'dps h'], S: ['SAKIT', 'dps s'], I: ['IZIN', 'dps s'], A: ['ALPA', 'dps a'] };
// Kartu mapel dibagi ke lajur tetap (kiri ke kanan, lalu baris berikutnya). Membuka satu kartu hanya memanjangkan lajurnya,
// jadi kartu di sebelahnya tidak menyisakan ruang kosong dan tidak ada kartu yang berpindah kolom. Dihitung ulang saat lebar berubah.
const lajur = w => {
    const kartu = $$('.pmc', w),
        n = Math.max(1, Math.floor((w.clientWidth + 12) / (420 + 12)));
    if (w.dataset.n == n && w.firstElementChild && w.firstElementChild.className === 'pmk') return;
    w.dataset.n = n;
    const L = [...Array(n)].map(() => {
        const e = document.createElement('div');
        e.className = 'pmk';
        return e;
    });
    kartu.forEach((k, i) => L[i % n].append(k));
    w.replaceChildren(...L);
    w._ro ||= new ResizeObserver(() => lajur(w));
    w._ro.observe(w);
};
const presensiSiswa = sid => {
    const S = sessionStorage,
        x = db.users.find(y => y.id === sid) || {},
        ini = `${db.set.tahun}|${db.set.sem}`,
        sem = [
            ...new Set([
                ini,
                ...db.classes
                    .filter(k => k.members.includes(sid))
                    .map(k => `${k.tahun || db.set.tahun}|${k.sem || db.set.sem}`)
            ])
        ]
            .sort()
            .reverse();
    let semesterDipilih = S.getItem('psm');
    if (!sem.includes(semesterDipilih)) semesterDipilih = ini;
    const [T, SM] = semesterDipilih.split('|'),
        e = $('#psm');
    e.replaceChildren(
        ...sem.map(v => new Option(`${v.split('|')[0]} Semester ${v.split('|')[1]}`, v, false, v === semesterDipilih))
    );
    e.onchange = () => {
        S.setItem('psm', e.value);
        P.presensi();
    };
    isi($('.psv'), { nama: x.n || nm(sid), nis: x.nis || '-' });
    const K = db.classes
            .filter(k => k.members.includes(sid) && (k.tahun || db.set.tahun) === T && (k.sem || db.set.sem) === SM)
            .sort((a, b) => a.mapel.localeCompare(b.mapel)),
        data = k => {
            const L = db.presensi.filter(p => p.k === k.id),
                c = hitungP(L, sid),
                persenHadir = persenP(c);
            return {
                L,
                c,
                id: k.id,
                judul: k.mapel.toUpperCase(),
                sub: `${k.nama} · ${nm(k.guru)}`,
                persen: persenHadir == null ? '-' : persenHadir + '%',
                rendah: persenHadir != null && persenHadir < 80,
                hadir: c.H,
                total: c.H + c.S + c.I + c.A,
                sia: `${c.S} / ${c.I} / ${c.A}`
            };
        };
    daftar('#pml', 't-pm', K.map(data));
    lajur($('#pml'));
    // Detail pertemuan: terbaru di atas; ketuk satu pertemuan untuk melihat keterangannya
    $$('[data-dp]').forEach(
        b =>
            (b.onclick = () => {
                const k = K.find(y => y.id === b.dataset.dp),
                    x = data(k),
                    D = x.L.filter(p => p.data[sid]).sort((a, c) => c.tgl.localeCompare(a.tgl)),
                    o = document.createElement('div');
                o.className = 'qo shw';
                o.append(
                    pola('t-dpt', {
                        ...x,
                        jumlah: `Menampilkan ${D.length} dari ${x.L.length} total pertemuan`,
                        isi: D.length
                            ? D.map(p =>
                                  pola('t-dpi', {
                                      topik: (p.topik || 'Pertemuan') + ' · ' + k.mapel,
                                      tanggal: new Date(p.tgl + 'T00:00').toLocaleDateString('id-ID', {
                                          day: '2-digit',
                                          month: 'short',
                                          year: 'numeric'
                                      }),
                                      status: STATUS_KARTU[p.data[sid]][0],
                                      kls: STATUS_KARTU[p.data[sid]][1],
                                      ket: (p.ket || {})[sid] || 'Tidak ada keterangan.'
                                  })
                              )
                            : 'Belum ada pertemuan yang tercatat.'
                    })
                );
                document.body.append(o);
                const tutup = () => {
                        lepas();
                        o.remove();
                    },
                    lepas = trap(o, tutup);
                o.onclick = ev => {
                    if (ev.target === o || ev.target.closest('[data-v]')) tutup();
                };
                $('[data-v]', o).focus();
            })
    );
};
P.presensi = () => {
    const u = me(),
        g = u.r === 'guru';
    let sid = u.id,
        daftarMapel = mapelSaya();
    // orang tua: pilih anak (bila lebih dari satu), lalu kelas anak itu
    if (u.r === 'ortu') {
        const A = u.anak || [],
            e = $('#ak'),
            url = new URL(location.href),
            anak = new URLSearchParams(url.hash.slice(1)).get('anak');
        if (anak) {
            url.hash = '';
            history.replaceState(history.state, '', url);
        }
        if (A.includes(anak)) {
            sessionStorage.setItem('pa', anak);
            sessionStorage.removeItem('psm');
        }
        sid = sessionStorage.getItem('pa');
        if (!A.includes(sid)) sid = A[0];
        e.replaceChildren(...A.map(a => new Option(nm(a), a, false, a === sid)));
        e.hidden = A.length < 2;
        e.onchange = () => {
            sessionStorage.setItem('pa', e.value);
            P.presensi();
        };
        daftarMapel = daftarMapel.filter(k => k.members.includes(sid));
    }
    isi($('#c'), {
        ket: g
            ? 'Catat kehadiran siswa tiap pertemuan. Rekapnya masuk ke rapor semester.'
            : u.r === 'ortu'
              ? `Kehadiran ${nm(sid)} di tiap mata pelajaran.`
              : 'Kehadiran Anda di tiap mata pelajaran. Buka mata pelajaran untuk melihat detail pertemuannya.'
    });
    if (!g) return presensiSiswa(sid);
    const s = selK(daftarMapel),
        k = db.classes.find(x => x.id === s.c);
    if (!k) return;
    const L = db.presensi.filter(p => p.k === k.id).sort((a, b) => b.tgl.localeCompare(a.tgl));

    // ----- Guru -----
    if (P.presensi.k !== k.id) {
        P.presensi.k = k.id;
        P.presensi.tgl = null;
    } // ganti kelas = mulai dari hari ini
    const tgl = P.presensi.tgl || tglIni(),
        pertemuanIni = L.find(p => p.tgl === tgl);
    daftar(
        '#sum',
        't-sum',
        kartuP(hitungP(L)).map((x, i) => (i ? x : { ...x, label: 'Kehadiran kelas' }))
    );
    $('#tg').value = tgl;
    $('#tg').max = tglIni();
    $('#tp').value = pertemuanIni ? pertemuanIni.topik || '' : '';
    $('#bt').hidden = !P.presensi.tgl;
    $('#pfj').textContent = pertemuanIni ? 'Ubah presensi ' + tglP(tgl) : 'Isi presensi ' + tglP(tgl);
    daftar(
        '#pl',
        't-pl',
        k.members.map(m => {
            const v = (pertemuanIni && pertemuanIni.data[m]) || 'H';
            return {
                id: m,
                nama: nm(m),
                grp: 'p' + m,
                H: v === 'H',
                S: v === 'S',
                I: v === 'I',
                A: v === 'A',
                ket: (pertemuanIni && pertemuanIni.ket && pertemuanIni.ket[m]) || '',
                label: 'Kehadiran ' + nm(m),
                labelKet: 'Keterangan untuk ' + nm(m)
            };
        })
    );
    // memilih tanggal lain memuat presensi tanggal itu bila sudah ada
    $('#tg').onchange = () => {
        if ($('#tg').value) {
            P.presensi.tgl = $('#tg').value;
            P.presensi();
        }
    };
    $('#bt').onclick = () => {
        P.presensi.tgl = null;
        P.presensi();
    };
    $('#pf').onsubmit = e => {
        e.preventDefault();
        const t = $('#tg').value;
        if (t > tglIni()) return flash('Tanggal presensi tidak boleh di masa depan.');
        const data = {},
            ket = {};
        k.members.forEach(m => {
            data[m] = ($(`input[name="p${m}"]:checked`) || {}).value || 'H';
            const v = $(`[data-ket="${m}"]`).value.trim();
            if (v) ket[m] = v;
        });
        let p = L.find(x => x.tgl === t);
        const lama = p ? { ...p.data } : {};
        if (p) Object.assign(p, { topik: $('#tp').value.trim(), data, ket });
        else db.presensi.push((p = { id: uid('ps'), k: k.id, tgl: t, topik: $('#tp').value.trim(), data, ket }));
        // orang tua langsung dikabari bila anaknya alpa (sekali per pertemuan)
        k.members
            .filter(m => data[m] === 'A' && lama[m] !== 'A')
            .forEach(m =>
                ortuDari(m).forEach(o =>
                    notify(
                        o.id,
                        `${nm(m)} tercatat alpa (tidak hadir tanpa keterangan) di ${k.mapel}, ${tglP(t)}`,
                        'presensi',
                        k.id,
                        m
                    )
                )
            );
        const c = hitungP([p]);
        P.presensi.tgl = null;
        save();
        P.presensi();
        flash(`Presensi ${tglP(t)} disimpan: hadir ${c.H}, sakit ${c.S}, izin ${c.I}, alpa ${c.A}.`, 1);
    };
    daftar(
        '#pr',
        't-pr',
        L.map(p => ({ id: p.id, tanggal: tglP(p.tgl), topik: p.topik || '-', ...hitungP([p]) }))
    );
    $$('[data-e]', $('#pr')).forEach(
        b =>
            (b.onclick = () => {
                P.presensi.tgl = L.find(p => p.id === b.dataset.e).tgl;
                P.presensi();
                $('#pf').scrollIntoView({ block: 'start' });
            })
    );
    $$('[data-d]', $('#pr')).forEach(
        b =>
            (b.onclick = async () => {
                if (!(await tanya('Hapus presensi pertemuan ini?'))) return;
                db.presensi = db.presensi.filter(p => p.id !== b.dataset.d);
                save();
                P.presensi();
                flash('Presensi dihapus.', 1);
            })
    );
    // rekap per siswa + tautan WhatsApp ke orang tua yang nomornya sudah diisi admin
    const R = k.members.map(m => {
        const c = hitungP(L, m),
            p = persenP(c),
            o = ortuDari(m).find(x => x.hp);
        return {
            m,
            c,
            nama: nm(m),
            ...c,
            persen: p == null ? '-' : tag(p + '%', p < 80 || c.A ? 'terlambat' : 'dinilai'),
            wa:
                o &&
                tautanWhatsApp(
                    o.hp,
                    `Yth. ${o.n}, kami sampaikan rekap kehadiran ${nm(m)} pada ${k.mapel} (${k.nama}) semester ini: hadir ${c.H}, sakit ${c.S}, izin ${c.I}, alpa ${c.A}. Terima kasih. - ${u.n}`
                ),
            labelWa: 'Kirim rekap kehadiran ' + nm(m) + ' ke orang tua lewat WhatsApp',
            tanpaWa: ortuDari(m).length ? 'nomor HP belum diisi' : 'belum terhubung'
        };
    });
    daftar('#rk', 't-rk', R);
    $('#csvp').onclick = e => {
        e.preventDefault();
        unduh(
            `presensi-${k.nama}-${k.mapel}.csv`.replace(/[^\w.-]+/g, '_'),
            csv([
                ['Siswa', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Kehadiran'],
                ...R.map(r => [r.nama, r.c.H, r.c.S, r.c.I, r.c.A, (persenP(r.c) ?? '-') + '%'])
            ])
        );
    };
};
