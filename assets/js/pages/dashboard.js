/* Halaman Beranda: dashboard berbeda untuk siswa, guru, orang tua, dan admin. Tampilannya ada di dashboard.html */
/* 1 Dashboard */
// Angka naik dari 0 ke nilai di data-cu (dimatikan bila pengguna memilih "kurangi animasi")
const countUp = () =>
    $$('[data-cu]').forEach(e => {
        const n = +e.dataset.cu;
        if (!n || matchMedia('(prefers-reduced-motion:reduce)').matches) {
            e.textContent = n;
            return;
        }
        const t0 = performance.now(),
            f = t => {
                const p = Math.min(1, (t - t0) / 700);
                e.textContent = Math.round(n * (1 - Math.pow(1 - p, 3)));
                if (p < 1) requestAnimationFrame(f);
            };
        requestAnimationFrame(f);
    });
// Hitung mundur tenggat terdekat (hari / jam / menit) -> pola #t-cd, diperbarui tiap 30 detik
const tick = () => {
    const e = $('#cd');
    if (!e || !e.dataset.t) return;
    const f = () => {
        const s = Math.max(0, Math.floor((new Date(e.dataset.t) - new Date()) / 1000));
        daftar(
            e,
            't-cd',
            [
                [Math.floor(s / 86400), 'hari'],
                [Math.floor((s % 86400) / 3600), 'jam'],
                [Math.floor((s % 3600) / 60), 'menit']
            ].map(([n, s]) => ({ n, s }))
        );
    };
    f();
    clearInterval(window._cd);
    window._cd = setInterval(f, 30000);
};
// Dashboard berbeda per peran: siswa = ruang belajar, guru = meja kerja, ortu = pantau anak, admin = pusat kendali.
// Di dashboard.html ada satu <section> per role; yang tersisa di halaman hanya milik role pengguna (lihat shell()).
P.dashboard = () => {
    const u = me(),
        mapelAktif = mapelSaya(),
        idMapelAktif = mapelAktif.map(k => k.id),
        now = new Date(),
        tugasAktif = db.tugas.filter(t => idMapelAktif.includes(t.k)),
        materiAktif = db.materi.filter(m => idMapelAktif.includes(m.k)),
        bagianPeran = $('#c section'),
        jamSekarang = now.getHours(),
        salam =
            jamSekarang < 11
                ? 'Selamat pagi'
                : jamSekarang < 15
                  ? 'Selamat siang'
                  : jamSekarang < 18
                    ? 'Selamat sore'
                    : 'Selamat malam',
        kataNama = u.n.split(' '),
        // sapaan memakai nama depan; gelar sapaan ("Bu Sari", "Orang Tua Dina") ikut agar tidak tersisa "Orang"
        nama = kataNama
            .slice(
                0,
                /^orang tua$/i.test(kataNama.slice(0, 2).join(' '))
                    ? 3
                    : /^(Bu|Pak|Ibu|Bapak)$/.test(kataNama[0])
                      ? 2
                      : 1
            )
            .join(' '),
        formatTgl = (x, o) => x.toLocaleDateString('id-ID', o),
        kls = id => db.classes.find(k => k.id === id),
        lewat = t => new Date(t.tenggat) <= now,
        rataSkala100 = a => rata(a.map(n100)), // rata-rata nilai tugas pada skala 0-100
        // Kartu "Hari ini": jadwal pelajaran hari ini, plus kuis yang sedang dibuka (siswa) -> pola #t-jad
        jad = () => {
            const w = $('.slot-jad'),
                h = now.getDay(),
                S = jadwalKu()
                    .filter(j => j.hari === h)
                    .sort((a, b) => a.mulai.localeCompare(b.mulai)),
                Q =
                    u.r === 'siswa' && (tutupBasi(), 1)
                        ? db.kuis.filter(
                              q =>
                                  idMapelAktif.includes(q.k) &&
                                  new Date(q.buka) <= now &&
                                  now <= new Date(q.tutup) &&
                                  !db.kuisJ.some(j => j.q === q.id && j.s === u.id && j.selesai)
                          )
                        : [];
            if (w)
                w.replaceChildren(
                    pola('t-jad', {
                        hari: formatTgl(now, { weekday: 'long', day: 'numeric', month: 'long' }),
                        slot: S.map(j => pola('t-slot', slotData(j, u))),
                        kosong: S.length
                            ? ''
                            : h === 0 // Sabtu bisa berjadwal (form jadwal menyediakannya), jadi hanya Minggu yang libur
                              ? 'Hari libur, tidak ada pelajaran.'
                              : 'Tidak ada jadwal pelajaran hari ini.',
                        adaKuis: Q.length > 0,
                        kuis: Q.map(q =>
                            pola('t-jkuis', {
                                id: q.id,
                                judul: q.judul,
                                info: `${kls(q.k).mapel} · ${q.durasi} menit · ditutup ${d(q.tutup)}`,
                                label: kuisSiswa(q, u, now).labelMulai
                            })
                        )
                    })
                );
            // kuis dikerjakan langsung dari Beranda dalam layar penuh (core/kuis.js), lalu Beranda diperbarui
            $$('[data-kq]').forEach(b => (b.onclick = () => kerjakanKuis(b.dataset.kq, P.dashboard)));
        },
        // bagian atas (sama untuk semua role): tanggal, sapaan, dan pesan; sisanya data khusus role
        hero = (pesan, lain) =>
            isi(bagianPeran, {
                tanggal: formatTgl(now, { weekday: 'long', day: 'numeric', month: 'long' }),
                sapaan: `${salam}, ${nama}`,
                pesan,
                ...lain
            }),
        // batang komposisi + legenda dari daftar [label, jumlah, warna] -> pola #t-stk dan #t-lg
        komp = (id, L) => {
            daftar(
                `#${id}-stk`,
                't-stk',
                L.filter(x => x[1]).map(([j, n, w]) => ({ gaya: `flex:${n};background:${w}`, tip: `${j}: ${n}` }))
            );
            daftar(
                `#${id}-lg`,
                't-lg',
                L.map(([label, n, w]) => ({ label, n, warna: 'background:' + w }))
            );
        },
        tgl = t => (lewat(t) ? tag('Terlewat ' + d(t.tenggat), 'terlambat') : tag(d(t.tenggat), 'terlambat-soft')),
        // Kalender tugas dan kuis: tanggal penutupan kuis menjadi tenggatnya
        calH = n => {
            const daftarKalender = [
                ...tugasAktif.map(t => ({ ...t, jenis: 'Tugas' })),
                ...db.kuis
                    .filter(q => idMapelAktif.includes(q.k))
                    .map(q => ({ id: q.id, k: q.k, judul: q.judul, tenggat: q.tutup, jenis: 'Kuis' }))
            ]
                .filter(
                    t =>
                        u.r !== 'siswa' ||
                        (t.jenis === 'Kuis'
                            ? !db.kuisJ.some(j => j.q === t.id && j.s === u.id && j.selesai)
                            : !db.kumpul.some(x => x.t === t.id && x.s === u.id))
                )
                .map(t => ({ ...t, tanggal: new Date(t.tenggat) }))
                .sort((a, b) => a.tanggal - b.tanggal);
            const hariKalender = Array.from({ length: n }, (_, i) => {
                const x = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
                return { x, ts: daftarKalender.filter(t => t.tanggal.toDateString() === x.toDateString()) };
            });
            const semuaTenggat = hariKalender.flatMap(w => w.ts);
            const baris = t =>
                pola('t-kal-tg', {
                    judul: t.judul,
                    jenis: t.jenis,
                    mapel: mp(kls(t.k).mapel),
                    tenggat: (t.jenis === 'Kuis' ? 'Ditutup ' : 'Tenggat ') + d(t.tenggat),
                    link: 'tugas.html#item=' + encodeURIComponent(t.id)
                });
            return pola('t-kal', {
                judul: 'Tenggat tugas & kuis',
                tujuh: n === 7,
                tigaPuluh: n === 30,
                p7: String(n === 7),
                p30: String(n === 30),
                rentang: `${formatTgl(hariKalender[0].x, { day: 'numeric', month: 'short' })} – ${formatTgl(hariKalender[n - 1].x, { day: 'numeric', month: 'short', year: 'numeric' })}`,
                hari: hariKalender.map((w, i) =>
                    pola('t-kal-hari', {
                        kls: `${i ? '' : 'td'}${w.x.getDay() ? '' : ' mg'}`,
                        tip: `${formatTgl(w.x, { weekday: 'long', day: 'numeric', month: 'long' })}: ${w.ts.length ? w.ts.length + ' tenggat' : 'tidak ada tenggat'}`,
                        nama:
                            i && w.x.getDate() === 1
                                ? formatTgl(w.x, { month: 'short' })
                                : formatTgl(w.x, { weekday: 'short' }),
                        tgl: w.x.getDate(),
                        n: w.ts.length
                    })
                ),
                adaTenggat: semuaTenggat.length > 0,
                tenggat: semuaTenggat.slice(0, 4).map(baris),
                tambahan: semuaTenggat.slice(4).map(baris),
                lebih: semuaTenggat.length > 4 ? `Lihat ${semuaTenggat.length - 4} tenggat lainnya` : '',
                kosong: `Tidak ada tenggat tugas atau kuis dalam ${n} hari ke depan.`
            });
        },
        pasangKalender = () => {
            const w = $('.slot-kal');
            w.replaceChildren(calH(localStorage.getItem('cal') === '30' ? 30 : 7));
            w.onclick = e => {
                const b = e.target.closest('[data-cn]');
                if (!b) return;
                localStorage.setItem('cal', b.dataset.cn);
                w.replaceChildren(calH(+b.dataset.cn));
                $(`[data-cn="${b.dataset.cn}"]`, w).focus();
            };
        },
        // Kartu pengumuman terbaru: 3 terakhir, gabungan pengumuman sekolah dari admin (umum(), tanpa kelas) dan postingan kelas pengguna -> pola #t-ann
        ann = () => {
            const pengumumanTerbaru = [...umum(), ...db.forum.filter(p => idMapelAktif.includes(p.k))]
                .sort((a, b) => b.t.localeCompare(a.t))
                .slice(0, 3);
            $('.slot-ann').replaceChildren(
                pola('t-ann', {
                    semua: 'forum.html',
                    kosong: !pengumumanTerbaru.length,
                    daftar: pengumumanTerbaru.map(p =>
                        pola('t-ann-item', {
                            judul: p.judul,
                            dari: nm(p.dari),
                            mapel: p.k ? mp(kls(p.k).mapel) : tag('Sekolah'),
                            waktu: d(p.t),
                            isi: p.isi
                        })
                    )
                })
            );
        };

    const D = {
        // Siswa: apa yang harus dikerjakan, status semua tugas, nilai, dan kelasnya
        siswa() {
            const mine = db.kumpul.filter(x => x.s === u.id),
                blm = tugasAktif
                    .filter(t => !mine.some(x => x.t === t.id))
                    .sort((a, b) => a.tenggat.localeCompare(b.tenggat)),
                tugasBerikut = blm.find(t => !lewat(t)),
                nmat = materiAktif.find(m => !m.done.includes(u.id)),
                sb = mine.filter(x => tugasAktif.some(t => t.id === x.t)),
                nl = sb.filter(x => x.nilai != null);
            const pesan = !tugasAktif.length
                ? 'Belum ada tugas dari guru.'
                : blm.length
                  ? `Ada ${blm.length} tugas yang menunggu. Mulai dari yang tenggatnya paling dekat.`
                  : 'Semua tugas sudah terkumpul. Waktu yang pas untuk mengulang materi.';
            hero(pesan, {
                lanjut: nmat ? nmat.k : null,
                dekat: tugasBerikut ? tugasBerikut.tenggat : null,
                dekatJudul: tugasBerikut ? tugasBerikut.judul : 'Tidak ada tugas menunggu',
                dekatInfo: tugasBerikut
                    ? [mp(kls(tugasBerikut.k).mapel), ' · ' + d(tugasBerikut.tenggat)]
                    : 'Tugas baru dari guru akan muncul di sini.',
                rataInfo: `Rata-rata ${rataSkala100(nl)} dari ${nl.length} tugas yang sudah dinilai`,
                nTugas: tugasAktif.length + ' tugas',
                adaTugas: tugasAktif.length > 0
            });
            daftar(
                '#s-tugas',
                't-stugas',
                blm.slice(0, 4).map(t => ({
                    judul: t.judul,
                    mapel: mp(kls(t.k).mapel),
                    tenggat: tgl(t),
                    link: 'tugas.html#item=' + encodeURIComponent(t.id)
                }))
            );
            daftar(
                '#s-nilai',
                't-bar',
                nl.slice(-6).map(x => ({
                    label: tugasAktif.find(t => t.id === x.t).judul,
                    nilai: n100(x),
                    gaya: `height:${n100(x)}%`
                }))
            );
            // status tiap tugas: sudah dinilai, menunggu nilai, belum dikumpulkan (tenggat belum lewat), terlewat (lewat tenggat tanpa jawaban)
            komp('s', [
                ['Sudah dinilai', nl.length, 'var(--ok)'],
                ['Menunggu dinilai', sb.length - nl.length, 'var(--br)'],
                ['Belum dikumpulkan', blm.filter(t => !lewat(t)).length, 'var(--gold)'],
                ['Terlewat', blm.filter(lewat).length, 'var(--bad)']
            ]);
            daftar('#s-kelas', 't-kcard', mapelAktif.map(kcard));
            jad();
            ann();
            pasangKalender();
        },

        // Guru: antrean penilaian, pintasan kerja, dan pemantauan tiap kelas
        guru() {
            const idTugas = tugasAktif.map(t => t.id),
                semuaJawaban = db.kumpul.filter(x => idTugas.includes(x.t)),
                pend = semuaJawaban
                    .filter(x => x.st !== 'sudah dinilai')
                    .sort((a, b) => String(a.waktu).localeCompare(String(b.waktu))),
                miss = {};
            // siswa perlu perhatian: tugas sudah lewat tenggat tetapi siswa itu belum mengumpulkan
            tugasAktif.filter(lewat).forEach(t =>
                kls(t.k).members.forEach(s => {
                    if (!semuaJawaban.some(x => x.t === t.id && x.s === s)) (miss[s] = miss[s] || []).push(t);
                })
            );
            const siswaTertinggal = Object.entries(miss)
                    .sort((a, b) => b[1].length - a[1].length)
                    .slice(0, 5),
                ringkasanKelas = mapelAktif.map(k => {
                    const ts = tugasAktif.filter(t => t.k === k.id),
                        sb = semuaJawaban.filter(x => ts.some(t => t.id === x.t)),
                        jumlahHarus = ts.length * k.members.length;
                    return {
                        k,
                        nt: ts.length,
                        mt: materiAktif.filter(m => m.k === k.id).length,
                        pc: jumlahHarus ? Math.round((sb.length / jumlahHarus) * 100) : null,
                        rt: rataSkala100(sb.filter(x => x.nilai != null))
                    };
                });
            const pesan = !tugasAktif.length
                ? 'Belum ada tugas. Buat tugas pertama di menu Materi, Tugas & Kuis.'
                : !semuaJawaban.length
                  ? 'Belum ada jawaban yang masuk.'
                  : pend.length
                    ? `${pend.length} jawaban siswa menunggu nilai dan umpan balik Anda.`
                    : 'Semua jawaban sudah dinilai.';
            hero(pesan, {
                nPend: pend.length + ' jawaban',
                ketPend: pend.length
                    ? 'Nilai dan umpan balik akan dikirim ke siswa dan orang tua.'
                    : 'Belum ada jawaban baru.',
                adaPend: pend.length > 0,
                tugasPertama: pend[0] ? pend[0].t : null,
                banyakPend: pend.length > 5
            });
            daftar(
                '#g-antre',
                't-antre',
                pend.slice(0, 5).map(x => ({
                    nama: nm(x.s),
                    info: `${tugasAktif.find(t => t.id === x.t).judul} · dikumpulkan ${d(x.waktu)}`,
                    status: stat(x.st),
                    tugas: x.t
                }))
            );
            daftar(
                '#g-kelas',
                't-gkelas',
                ringkasanKelas.map(r => ({
                    link: 'kelas.html?k=' + encodeURIComponent(r.k.id),
                    nama: r.k.nama,
                    mapel: mp(r.k.mapel),
                    siswa: r.k.members.length,
                    materi: r.mt,
                    tugas: r.nt,
                    adaPc: r.pc != null,
                    lebar: `width:${Math.min(r.pc, 100)}%`,
                    pc: r.pc + '%',
                    adaRt: r.rt != null,
                    rt: r.rt
                }))
            );
            daftar(
                '#g-perhatian',
                't-perhatian',
                siswaTertinggal.map(([s, ts]) => ({
                    nama: nm(s),
                    info: `${ts.length} tugas melewati tenggat tanpa jawaban: ${ts
                        .slice(0, 2)
                        .map(t => t.judul)
                        .join(', ')}${ts.length > 2 ? ', dan lainnya' : ''}`
                }))
            );
            jad();
            ann();
            pasangKalender();
        },

        // Orang tua: satu kartu per anak, lalu nilai terbaru dan tugas yang belum dikumpulkan
        ortu() {
            const anak = u.anak || [],
                pilih = $('#o-pilih'),
                pilihan = anak.includes(pilih.value) ? pilih.value : '';
            pilih.replaceChildren(new Option('Semua anak', ''), ...anak.map(a => new Option(nm(a), a)));
            pilih.value = pilihan;
            pilih.onchange = P.dashboard;
            $('#o-pilih-wrap').hidden = anak.length < 2;
            const A = (pilihan ? [pilihan] : anak).map(a => {
                    const ks = mapelAktif.filter(k => k.members.includes(a)),
                        idMapelAnak = ks.map(k => k.id),
                        ms = materiAktif.filter(m => idMapelAnak.includes(m.k)),
                        ts = tugasAktif.filter(t => idMapelAnak.includes(t.k)),
                        sb = db.kumpul.filter(x => x.s === a && ts.some(t => t.id === x.t)),
                        presensi = db.presensi.filter(p => idMapelAnak.includes(p.k) && p.data[a]);
                    return {
                        a,
                        ks,
                        ms,
                        ts,
                        sb,
                        md: ms.filter(m => m.done.includes(a)).length,
                        nl: sb.filter(x => x.nilai != null),
                        lt: sb.filter(telat).length,
                        blm: ts.filter(t => !sb.some(x => x.t === t.id)),
                        hadir: presensi.filter(p => p.data[a] === 'H').length,
                        pertemuan: presensi.length
                    };
                }),
                blm = A.flatMap(x => x.blm.map(t => [t, x.a])).sort((p, q) => p[0].tenggat.localeCompare(q[0].tenggat)),
                tw = blm.filter(([t]) => lewat(t)).length,
                nl = A.flatMap(x => x.nl.map(n => [n, x.a])).sort(
                    (p, q) => Date.parse(q[0].dinilaiPada || q[0].waktu) - Date.parse(p[0].dinilaiPada || p[0].waktu)
                ),
                tugasDari = n => db.tugas.find(t => t.id === n.t);
            const pesan = !A.length
                ? 'Akun Anda belum terhubung ke siswa mana pun.'
                : !A.some(x => x.ks.length)
                  ? 'Belum ada mata pelajaran anak Anda pada semester aktif.'
                  : !A.some(x => x.ts.length)
                    ? 'Belum ada tugas untuk anak Anda pada semester aktif.'
                    : blm.length
                      ? `${blm.length} tugas anak Anda belum dikumpulkan${tw ? `, ${tw} di antaranya sudah melewati tenggat` : ''}.`
                      : 'Semua tugas anak Anda sudah terkumpul.';
            hero(pesan, { adaAnak: A.length > 0 });
            if (!A.length) return;
            daftar(
                '#o-anak',
                't-anak',
                A.map(x => {
                    // sama dengan "rata-rata nilai akhir" di rapor: tugas 60% + kuis 40%, kuis tersembunyi menahan angkanya
                    const nilaiAnak = x.ks.map(k => nilaiMapel(k, x.a, false)),
                        rt = nilaiAnak.some(n => n.ditahan)
                            ? null
                            : rata(nilaiAnak.map(n => n.akhir).filter(n => n != null)),
                        pr = x.ms.length ? Math.round((x.md / x.ms.length) * 100) : 0;
                    return {
                        inisial: nm(x.a)[0],
                        nama: nm(x.a),
                        nKelas: x.ks.length + ' mata pelajaran',
                        rata: rt ?? '-',
                        terkumpul: `${x.sb.length}/${x.ts.length}`,
                        telat: x.lt,
                        adaTelat: x.lt > 0,
                        progres: `${x.md} dari ${x.ms.length} materi selesai`,
                        lebar: `width:${pr}%`,
                        mapel: x.ks.map(k => mp(k.mapel)),
                        adaKelas: x.ks.length > 0,
                        rekapPresensi: x.pertemuan
                            ? `Hadir ${x.hadir} dari ${x.pertemuan} pertemuan`
                            : 'Belum ada presensi',
                        linkPresensi: 'presensi.html#anak=' + encodeURIComponent(x.a),
                        labelPresensi: 'Lihat presensi ' + nm(x.a)
                    };
                })
            );
            daftar(
                '#o-nilai',
                't-onilai',
                nl.slice(0, 5).map(([n, a]) => ({
                    judul: tugasDari(n).judul,
                    anak: nm(a),
                    mapel: mp(kls(tugasDari(n).k).mapel),
                    fb: n.fb,
                    nilai: n.nilai
                }))
            );
            daftar(
                '#o-tugas',
                't-otugas',
                blm
                    .slice(0, 5)
                    .map(([t, a]) => ({ judul: t.judul, anak: nm(a), mapel: mp(kls(t.k).mapel), tenggat: tgl(t) }))
            );
            jad();
            ann();
        },

        // Admin: kesehatan data sekolah, pintasan kelola, dan aktivitas akun
        admin() {
            const U = db.users,
                K = db.classes,
                penggunaPeran = r => U.filter(x => x.r === r),
                S = penggunaPeran('siswa'),
                G = penggunaPeran('guru'),
                O = penggunaPeran('ortu'),
                daftarCek = [
                    ['Mata pelajaran tanpa siswa', K.filter(k => !k.members.length).length, 'kelas'],
                    [
                        'Siswa belum punya mata pelajaran',
                        S.filter(s => !K.some(k => k.members.includes(s.id))).length,
                        'pengguna'
                    ],
                    [
                        'Guru belum mengampu mata pelajaran',
                        G.filter(g => !K.some(k => k.guru === g.id)).length,
                        'kelas'
                    ],
                    ['Orang tua tanpa anak terhubung', O.filter(o => !(o.anak || []).length).length, 'pengguna'],
                    ['Siswa belum masuk kelas', S.filter(s => !rombelDari(s.id).length).length, 'rombel'],
                    [
                        'Kelas tanpa wali kelas',
                        db.rombel.filter(r => r.tahun === db.set.tahun && !r.wali).length,
                        'rombel'
                    ],
                    ['Permintaan reset password', U.filter(x => x.minta).length, 'pengguna']
                ],
                nc = daftarCek.filter(x => x[1]).length,
                riwayatLogin = U.filter(x => x.last)
                    .sort((a, b) => b.last.localeCompare(a.last))
                    .slice(0, 5);
            hero(
                nc
                    ? `${nc} hal pada data sekolah perlu Anda periksa.`
                    : 'Data sekolah dalam keadaan rapi. Tidak ada yang perlu diperiksa.',
                {
                    nAkun: U.length + ' akun',
                    nKelas: K.length + ' kelas terdaftar',
                    lebihKelas: K.length > 8 ? `+${K.length - 8} mata pelajaran lainnya di menu Mata Pelajaran` : '',
                    nMateri: db.materi.length,
                    nTugas: db.tugas.length,
                    // mode API: admin hanya menerima jumlahnya (BerandaController), bukan seluruh jawaban dan postingan
                    nJawaban: db.jumlah?.jawaban ?? db.kumpul.length,
                    nPost: db.jumlah?.post ?? db.forum.length,
                    tagCek: nc ? tag(nc + ' perlu dicek', 'terlambat-soft') : tag('Semua rapi', 'dinilai')
                }
            );
            daftar(
                '#a-kelas',
                't-akelas',
                K.slice(0, 8).map(k => ({
                    nama: k.nama,
                    mapel: mp(k.mapel),
                    guru: nm(k.guru),
                    siswa: k.members.length,
                    materi: db.materi.filter(m => m.k === k.id).length,
                    tugas: db.tugas.filter(t => t.k === k.id).length
                }))
            );
            daftar(
                '#a-cek',
                't-cek',
                daftarCek.map(([label, n, p]) => ({ label, n, link: p + '.html', ikon: n ? 'awas' : 'cek' }))
            );
            komp('a', [
                ['Siswa', S.length, 'var(--br)'],
                ['Guru', G.length, '#0EA5A0'],
                ['Orang tua', O.length, 'var(--gold)'],
                ['Admin', penggunaPeran('admin').length, 'var(--m)']
            ]);
            daftar(
                '#a-log',
                't-log',
                riwayatLogin.map(x => ({ nama: x.n, info: `${x.r === 'ortu' ? 'orang tua' : x.r} · ${d(x.last)}` }))
            );
        }
    };

    D[u.r]();
    reveal();
    $$('[data-sk]').forEach(a => (a.onclick = () => sessionStorage.setItem('k', a.dataset.sk)));
    $$('[data-pt]').forEach(a => (a.onclick = () => sessionStorage.setItem('t', a.dataset.pt)));
    countUp();
    tick();
};
