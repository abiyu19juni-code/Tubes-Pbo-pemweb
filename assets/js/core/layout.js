/* Kerangka halaman: menu & hak akses per role, notifikasi, pemilih kelas, pencarian (Ctrl K), pengingat tenggat, sidebar & topbar */
const MENU = {
    dashboard: ['Beranda', ['siswa', 'guru', 'ortu', 'admin']],
    kelas: ['Mata Pelajaran', ['siswa', 'guru', 'admin']],
    materi: ['Materi', ['siswa', 'guru']],
    forum: ['Pengumuman & Forum', ['siswa', 'guru', 'ortu', 'admin']],
    tugas: ['Tugas & Kuis', ['siswa', 'guru']],
    penilaian: ['Penilaian', ['guru']],
    riwayat: ['Riwayat tugas', ['siswa', 'ortu'], 1],
    laporan: ['Laporan', ['guru', 'ortu', 'admin']],
    pengguna: ['Data Pengguna', ['admin']],
    data: ['Kelola Data', ['admin']],
    notifikasi: ['Notifikasi', ['siswa', 'guru', 'ortu'], 1],
    profil: ['Profil saya', ['siswa', 'guru', 'ortu', 'admin'], 1],
    rombel: ['Kelas & Wali Kelas', ['admin']],
    jadwal: ['Jadwal Pelajaran', ['siswa', 'guru', 'ortu', 'admin']],
    kuis: ['Kuis', ['siswa', 'guru'], 1],
    presensi: ['Presensi', ['siswa', 'guru', 'ortu']],
    rapor: ['Rapor & Nilai', ['siswa', 'guru', 'ortu', 'admin']]
};
// Halaman tanpa menu sendiri ditandai di menu induknya (kuis -> Tugas & Kuis, riwayat -> Rapor & Nilai)
const INDUK = { kuis: 'tugas', riwayat: 'rapor', notifikasi: '' };
// Mata pelajaran pengguna ini. Selain admin, hanya kelas semester aktif yang tampil (kelas semester lalu tetap ada untuk rapor).
const mapelSaya = () => {
    const u = me();
    return db.classes.filter(
        k =>
            (u.r === 'admin' || aktif(k)) &&
            (u.r === 'siswa'
                ? k.members.includes(u.id)
                : u.r === 'guru'
                  ? k.guru === u.id
                  : u.r === 'ortu'
                    ? k.members.some(m => (u.anak || []).includes(m))
                    : true)
    );
};
// Rombel: mata pelajaran yang terhubung ke rombel selalu berisi siswa rombel itu, jadi siswa cukup didaftarkan sekali
const cariRombel = id => db.rombel.find(r => r.id === id);
const waliSaatIni = r => (r.wali ? { id: r.wali, nama: nm(r.wali) } : null);
// Rombel digunakan sepanjang tahun ajaran. Rapor arsip memakai penugasan wali saat semester itu ditutup.
const waliPerSemester = (r, sem) => {
    if (!r) return null;
    const arsip = r.waliSemester;
    return (r.tahun !== db.set.tahun || sem !== db.set.sem) && arsip && Object.hasOwn(arsip, sem)
        ? arsip[sem]
        : waliSaatIni(r);
};
const simpanWaliSemester = (r, sem) => ((r.waliSemester ??= {})[sem] = waliSaatIni(r));
const pernahWali = (r, id) => r.wali === id || Object.values(r.waliSemester || {}).some(wali => wali?.id === id);
const anggotaTercatat = (r, sem, data = db) => {
    if (r.anggotaSemester?.[sem]) return r.anggotaSemester[sem];
    // Data lama menyimpan anggota tiap periode di mata pelajaran yang terhubung.
    const mapel = data.classes.filter(k => {
        if (k.rombel !== r.id) return false;
        const [tahun, semester] = periodeMapel(k, data.set);
        return tahun === r.tahun && semester === sem;
    });
    if (mapel.length) return [...new Set(mapel.flatMap(k => k.members))];
};
const anggotaPerSemester = (r, sem) => {
    if (r.tahun === db.set.tahun && sem === db.set.sem) return r.members;
    const tercatat = anggotaTercatat(r, sem);
    if (tercatat) return tercatat;
    const anggotaKelasLain = new Set(
        db.rombel
            .filter(lain => lain.id !== r.id && lain.tahun === r.tahun)
            .flatMap(lain => anggotaTercatat(lain, sem) || [])
    );
    return r.members.filter(id => !anggotaKelasLain.has(id));
};
// hanya kelas semester aktif: anggota kelas semester lalu dibiarkan apa adanya agar rapor lama tetap utuh
const syncR = r => db.classes.filter(k => k.rombel === r.id && aktif(k)).forEach(k => (k.members = [...r.members]));
const rombelDari = s => db.rombel.filter(r => r.members.includes(s) && r.tahun === db.set.tahun);
const mapelUntukRombel = (k, r) =>
    k.rombel
        ? k.rombel === r.id
        : k.nama.trim().toLowerCase() === r.nama.toLowerCase() || k.members.some(m => r.members.includes(m));
const rombelJadwal = (j, k) => k.rombel || j.r;
const periodeMapel = (k, set = db.set) => [k.tahun || set.tahun, k.sem || set.sem];
// Mapel dengan nama kelas dan nama mapel yang sama (tanpa beda huruf/spasi) pada periode yang sama
const cariMapelGanda = (o, kecuali) => {
    const sama = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase(),
        periode = periodeMapel(o).join();
    return db.classes.find(
        k => k.id !== kecuali && sama(k.nama, o.nama) && sama(k.mapel, o.mapel) && periodeMapel(k).join() === periode
    );
};
// Catatan lama tanpa kolom slot mengikuti jadwal pertama mapel pada hari yang sama.
// null berarti pertemuan dicatat tanpa jadwal dan tidak perlu dipetakan ulang.
const slotPresensi = (p, jadwal) => {
    if (p.slot !== undefined) return p.slot;
    const hari = new Date(p.tgl + 'T00:00').getDay();
    let pertama;
    for (const j of jadwal) if (j.k === p.k && j.hari === hari && (!pertama || j.mulai < pertama.mulai)) pertama = j;
    return pertama?.id;
};
const jamPresensi = (p, jadwal) => {
    if (p.jam !== undefined) return p.jam;
    const id = slotPresensi(p, jadwal),
        slot = jadwal.find(j => j.id === id && j.k === p.k);
    return slot ? { mulai: slot.mulai, selesai: slot.selesai } : null;
};
const tetapkanJadwalPresensi = () => {
    for (const p of db.presensi) {
        if (p.slot === undefined) p.slot = slotPresensi(p, db.jadwal) ?? null;
        if (p.jam === undefined) p.jam = jamPresensi(p, db.jadwal);
    }
};
const waktuJadwalValid = j => j.mulai < j.selesai;
const bentrokJadwal = (slot, mapel, daftarMapel, data = db) => {
    const [tahun, sem] = periodeMapel(mapel, data.set),
        rombel = rombelJadwal(slot, mapel);
    let bentrokGuru;
    for (const lain of data.jadwal) {
        if (lain.id === slot.id || lain.hari !== slot.hari || lain.mulai >= slot.selesai || lain.selesai <= slot.mulai)
            continue;
        const k = daftarMapel.get(lain.k);
        if (!k) continue;
        const [tahunLain, semLain] = periodeMapel(k, data.set);
        if (tahun !== tahunLain || sem !== semLain) continue;
        if (rombelJadwal(lain, k) === rombel) return { slot: lain, mapel: k, sekelas: true };
        if (k.guru === mapel.guru) bentrokGuru ||= { slot: lain, mapel: k, sekelas: false };
    }
    return bentrokGuru;
};
// Jadwal: jam pelajaran dari mata pelajaran pengguna ini (halaman Jadwal dan Beranda) -> pola #t-slot
const jadwalKu = () => {
    const ks = mapelSaya().map(k => k.id);
    return db.jadwal.filter(j => ks.includes(j.k));
};
const slotData = (j, u) => {
    const k = db.classes.find(x => x.id === j.k) || { mapel: '-' },
        now = new Date(),
        jm = now.toTimeString().slice(0, 5);
    return {
        id: j.id,
        jam: j.mulai + '–' + j.selesai,
        mapel: mp(k.mapel),
        info: u.r === 'guru' ? k.nama : nm(k.guru) + (u.r === 'ortu' ? ' · ' + k.nama : ''),
        sedang: j.hari === now.getDay() && j.mulai <= jm && jm < j.selesai,
        admin: u.r === 'admin',
        labelUbah: 'Ubah jam ' + k.mapel,
        labelHapus: 'Hapus jam ' + k.mapel
    };
};
const kids = () => {
    const u = me();
    return u.r === 'siswa' ? [u.id] : u.r === 'ortu' ? u.anak : [];
};
// Pengumuman sekolah yang boleh dibaca pengguna ini (terbaru dulu): admin melihat semuanya, role lain hanya yang ditujukan ke "semua" atau ke role-nya
const umum = () => {
    const r = me().r;
    return db.pengumuman
        .filter(p => r === 'admin' || p.untuk === 'semua' || p.untuk === r)
        .sort((a, b) => b.t.localeCompare(a.t));
};
// ke = halaman tujuan, k = kelas, anak dan pertemuan dipakai notifikasi presensi orang tua
const notify = (to, pesan, ke, k, anak, pertemuan) =>
    db.notif.push({ id: uid('n'), to, pesan, ke, k, anak, pertemuan, baca: false, t: new Date().toISOString() });
// Notifikasi lama belum punya ke/k: tujuan ditebak dari isi pesan. Halaman yang tidak boleh dibuka role ini diganti Beranda.
const nBuka = async id => {
        // halaman Pengumuman Sekolah sudah digabung ke Pengumuman & Forum
        const x = db.notif.find(n => n.id === id),
            p = x.pesan,
            ke =
                x.ke === 'pengumuman'
                    ? 'forum'
                    : x.ke ||
                      (/^(Tugas baru|Tenggat dekat)/.test(p)
                          ? 'tugas'
                          : /nilai/i.test(p)
                            ? 'riwayat'
                            : /Pengumuman|membalas/.test(p)
                              ? 'forum'
                              : 'dashboard'),
            k = x.k || (db.tugas.find(t => p.includes(t.judul)) || db.forum.find(f => p.includes(f.judul)) || {}).k;
        const u = me(),
            tujuan = MENU[ke][1].includes(u.r) ? ke : 'dashboard';
        let hash = '';
        if (tujuan === 'presensi' && u.r === 'ortu') {
            const anak = u.anak || [];
            // Notifikasi lama hanya memuat nama anak. Gunakan nama bila cukup untuk memilih satu anak.
            const cocok = anak.filter(id => (x.anak ? id === x.anak : p.startsWith(nm(id) + ' tercatat alpa (')));
            if (cocok.length === 1) {
                const tujuanPresensi = new URLSearchParams({ anak: cocok[0] });
                if (k) tujuanPresensi.set('mapel', k);
                if (x.pertemuan) tujuanPresensi.set('pertemuan', x.pertemuan);
                hash = '#' + tujuanPresensi;
            }
        }
        if (PAKAI_API) {
            const r = await api('PUT', `notifikasi/${encodeURIComponent(id)}/dibaca`);
            if (!r.ok) return flash(r.galat);
        } else {
            x.baca = true;
            if (!(await save())) return;
        }
        if (k) sessionStorage.setItem('k', k);
        location.href = tujuan + '.html' + hash;
    },
    nBind = () =>
        $$('[data-nb]').forEach(
            a =>
                (a.onclick = e => {
                    e.preventDefault();
                    nBuka(a.dataset.nb);
                })
        );
// Pemilih kelas: <select id="ks"> di HTML diisi kelas milik pengguna; mengembalikan id kelas terpilih di .c
// [data-kosong="ks"] tampil bila belum punya kelas, [data-berisi="ks"] bila sudah
function selK(daftarMapel = mapelSaya()) {
    const e = $('#ks');
    let k = sessionStorage.getItem('k');
    if (!daftarMapel.find(x => x.id === k)) k = daftarMapel[0] && daftarMapel[0].id;
    if (e) {
        e.replaceChildren(...daftarMapel.map(x => new Option(x.nama + ' - ' + x.mapel, x.id, false, x.id === k)));
        e.hidden = !daftarMapel.length;
        e.onchange = () => {
            sessionStorage.setItem('k', e.value);
            P[PAGE]();
        };
    }
    $$('[data-kosong="ks"]').forEach(p => (p.hidden = daftarMapel.length > 0));
    $$('[data-berisi="ks"]').forEach(p => (p.hidden = !daftarMapel.length));
    return { c: k };
}
const menuHP = matchMedia('(max-width:860px)');
function segarSidebar() {
    const sd = $('#sd'),
        tombol = $('#mt');
    const terbuka = menuHP.matches ? sd.classList.contains('open') : !$('.app').classList.contains('hide');
    if (!terbuka && sd.contains(document.activeElement)) tombol.focus();
    sd.inert = !terbuka;
    tombol.setAttribute('aria-expanded', String(terbuka));
}
function alihSidebar() {
    const sd = $('#sd'),
        app = $('.app');
    if (menuHP.matches) {
        const terbuka = sd.classList.toggle('open');
        segarSidebar();
        if (terbuka) ($('nav a.on', sd) || $('nav a', sd)).focus({ preventScroll: true });
        else $('#mt').focus();
    } else {
        app.classList.toggle('hide');
        localStorage.setItem('sb', app.classList.contains('hide') ? '1' : '0');
        segarSidebar();
    }
}
function bukaPencarianCepat() {
    const u = me(),
        ks = mapelSaya().map(k => k.id),
        ok = p => MENU[p][1].includes(u.r),
        go = (p, k) => () => {
            if (k) sessionStorage.setItem('k', k);
            location = p + '.html';
        },
        items = [
            ...Object.entries(MENU)
                .filter(([k, v]) => v[1].includes(u.r))
                .map(([k, v]) => ({ t: v[0], s: 'Halaman', i: k, go: go(k) })),
            ...(ok('kelas')
                ? mapelSaya().map(k => ({
                      t: k.nama + ' - ' + k.mapel,
                      s: 'Kelas',
                      i: 'kelas',
                      go: () => {
                          location = 'kelas.html' + (u.r === 'admin' ? '' : '?k=' + encodeURIComponent(k.id));
                      }
                  }))
                : []),
            ...(ok('materi')
                ? db.materi
                      .filter(m => ks.includes(m.k))
                      .map(m => ({ t: m.judul, s: 'Materi', i: 'materi', go: go('materi', m.k) }))
                : []),
            ...(ok('tugas')
                ? db.tugas
                      .filter(t => ks.includes(t.k))
                      .map(t => ({ t: t.judul, s: 'Tugas', i: 'tugas', go: go('tugas', t.k) }))
                : []),
            ...(ok('forum')
                ? db.forum
                      .filter(p => ks.includes(p.k))
                      .map(p => ({ t: p.judul, s: 'Pengumuman', i: 'forum', go: go('forum', p.k) }))
                : []),
            ...(ok('kuis')
                ? db.kuis
                      .filter(q => ks.includes(q.k))
                      .map(q => ({ t: q.judul, s: 'Kuis', i: 'kuis', go: go('kuis', q.k) }))
                : []),
            ...umum().map(p => ({ t: p.judul, s: 'Pengumuman sekolah', i: 'pengumuman', go: go('forum') }))
        ];
    const o = document.createElement('div');
    o.className = 'qo';
    o.append(pola('t-cari'));
    document.body.appendChild(o);
    const tutup = () => {
            o.remove();
            lepas();
        },
        lepas = trap(o, tutup);
    const q = $('#qq', o),
        r = $('#qr', o);
    let cur = [],
        sel = 0;
    const draw = () => {
        const v = q.value.trim().toLowerCase();
        cur = items
            .filter(x => (v ? x.t.toLowerCase().includes(v) || x.s.toLowerCase().includes(v) : x.s === 'Halaman'))
            .slice(0, 8);
        sel = 0;
        daftar(
            r,
            't-cari-baris',
            cur.map((x, i) => ({ ikon: x.i, t: x.t, s: x.s, i, aktif: !i }))
        );
        $('#qv', o).textContent = q.value;
        $$('.qrow', r).forEach(b => (b.onclick = () => cur[b.dataset.i].go()));
    };
    q.oninput = draw;
    o.onclick = e => {
        if (e.target === o) tutup();
    };
    q.onkeydown = e => {
        if (e.key === 'Enter' && cur[sel]) cur[sel].go();
        else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && cur.length) {
            e.preventDefault();
            sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + cur.length) % cur.length;
            $$('.qrow', r).forEach((b, i) => b.classList.toggle('on', i === sel));
        }
    };
    draw();
    q.focus();
}
// Tandai semua notifikasi akun ini sudah dibaca; false bila gagal (pesannya sudah ditampilkan)
const bacaSemuaNotif = async () => {
    if (PAKAI_API) {
        const r = await api('PUT', 'notifikasi/dibaca');
        if (!r.ok) {
            flash(r.galat);
            return false;
        }
    }
    db.notif.filter(x => x.to === me().id).forEach(x => (x.baca = true));
    return PAKAI_API || save();
};
// Pengingat tenggat (SRS fitur 10): sekali per tugas, saat tenggat <= 24 jam lagi dan belum dikumpulkan
const remind = () => {
    const u = me();
    // mode API: pengingat dibuat server saat GET /api/notifikasi (save() di sini ditolak dan memuat ulang halaman)
    if (u.r !== 'siswa' || PAKAI_API) return;
    const now = Date.now();
    let n = 0;
    mapelSaya().forEach(k =>
        db.tugas
            .filter(t => t.k === k.id)
            .forEach(t => {
                const sisa = new Date(t.tenggat) - now,
                    key = 'tg:' + t.id + ':' + u.id;
                if (
                    sisa > 0 &&
                    sisa <= 864e5 &&
                    !db.kumpul.some(x => x.t === t.id && x.s === u.id) &&
                    !db.notif.some(x => x.key === key)
                ) {
                    db.notif.push({
                        id: uid('n'),
                        to: u.id,
                        key,
                        ke: 'tugas',
                        k: k.id,
                        pesan: `Tenggat dekat: "${t.judul}" ditutup ${d(t.tenggat)}`,
                        baca: false,
                        t: new Date().toISOString()
                    });
                    n++;
                }
            })
    );
    if (n) save();
};
// Kerangka halaman (sidebar + bar atas) ditulis di tiap file HTML. shell() hanya menyesuaikannya dengan pengguna:
// menu yang boleh dibuka role ini, nama & foto, serta jumlah dan daftar notifikasi. Aman dipanggil ulang untuk menyegarkan.
let shellSiap;
function shell() {
    const u = me(),
        mine = db.notif.filter(x => x.to === u.id).sort((a, b) => b.t.localeCompare(a.t)),
        nn = mine.filter(x => !x.baca).length;
    if (!shellSiap) {
        shellSiap = 1;
        // sekali saja: buang menu & bagian yang bukan untuk role ini, pasang ikon, lalu pasang aksi tombol kerangka
        $$('#sd nav a').forEach(a => {
            const k = a.getAttribute('href').replace('.html', '');
            if (!MENU[k][1].includes(u.r)) a.remove();
            else
                a.classList.toggle('on', k === (u.r === 'guru' && PAGE === 'materi' ? 'tugas' : (INDUK[PAGE] ?? PAGE)));
        });
        // guru: Materi digabung ke halaman "Materi, Tugas & Kuis" agar menu tidak terlalu banyak (siswa tetap punya menu Materi)
        if (u.r === 'guru') {
            const m = $('#sd nav a[href="materi.html"]');
            if (m) m.remove();
            $('#sd nav a[href="tugas.html"] span').textContent = 'Materi, Tugas & Kuis';
            if (PAGE === 'tugas') {
                $('.pt').lastChild.textContent = 'Materi, Tugas & Kuis';
                document.title = 'Materi, Tugas & Kuis | ELMA';
            }
        }
        $$('[data-role]').forEach(e => {
            if (!e.dataset.role.split(' ').includes(u.r)) e.remove();
        });
        $('.mel').classList.toggle('on', PAGE === 'profil');
        isi(document.body);
        pasangModal();
        $('#dk').onclick = () => {
            const go = () => {
                const v = document.documentElement.dataset.th === 'dark' ? '' : 'dark';
                document.documentElement.dataset.th = v;
                localStorage.setItem('th', v);
            };
            document.startViewTransition ? document.startViewTransition(go) : go();
        };
        $('#out').onclick = async () => {
            if (PAKAI_API) {
                const r = await api('DELETE', 'sesi');
                if (!r.ok) return flash(r.galat);
            }
            sessionStorage.clear();
            sessionStorage.setItem('msg', 'Anda telah keluar. Sampai jumpa lagi.');
            document.body.classList.add('leave');
            setTimeout(() => location.replace('index.html'), 200);
        };
        const tombolMenu = $('#mt');
        tombolMenu.onclick = alihSidebar;
        tombolMenu.setAttribute('aria-controls', 'sd');
        if (localStorage.getItem('sb') === '1') $('.app').classList.add('hide');
        segarSidebar();
        menuHP.addEventListener('change', () => {
            $('#sd').classList.remove('open');
            segarSidebar();
        });
        $('#qs').onclick = bukaPencarianCepat;
        if ($('#bl')) {
            $('#bl').onclick = e => {
                e.stopPropagation();
                const p = $('#pp');
                p.hidden = !p.hidden;
                $('#bl').setAttribute('aria-expanded', !p.hidden);
            };
            $('#pp').onclick = e => e.stopPropagation();
            $('#mr').onclick = async () => {
                if (!(await bacaSemuaNotif())) return;
                shell();
                P[PAGE]();
            };
        }
        document.onclick = () => {
            const p = $('#pp');
            if (p) p.hidden = true;
        };
        document.onkeydown = e => {
            if (e.key === 'Escape' && menuHP.matches && $('#sd').classList.contains('open')) {
                e.preventDefault();
                alihSidebar();
                return;
            }
            if (!e.ctrlKey && !e.metaKey) return;
            const tombol = e.key.toLowerCase();
            if (tombol === 'k') {
                e.preventDefault();
                if (!$('.qo')) bukaPencarianCepat();
            } else if (tombol === 'b') {
                e.preventDefault();
                if (!$('.qo') && !$('.modal.show') && !$('.kzo')) alihSidebar();
            }
        };
    }
    isi($('#sd'), { id: u.id, inisial: u.n[0], nama: u.n, peran: u.r === 'ortu' ? 'orang tua' : u.r, nn });
    isi($('.top'), { nn });
    $('.ws small').textContent = `Tahun ajaran ${db.set.tahun} · Semester ${db.set.sem}`;
    if ($('#ppl')) {
        daftar(
            '#ppl',
            't-notif',
            mine.slice(0, 5).map(x => ({ id: x.id, pesan: x.pesan, waktu: d(x.t), baru: !x.baca }))
        );
        nBind();
    }
    fotoAv();
}
const P = {};
