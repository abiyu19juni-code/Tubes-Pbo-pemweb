/* Halaman Kelas: kelola kelas (admin/guru), ruang kelas siswa, dan ruang kelas guru. Tampilannya ada di kelas.html */
/* 2 Kelola kelas */
// Data bersama ruang kelas (kelas.html?k=ID): kepala berwarna dan kartu "Tentang kelas"
const rkData = (k, ms) => ({
    gaya: '--h:' + hueMapel(k.mapel),
    sub: k.nama + ' · ' + k.tahun,
    mapel: k.mapel,
    guru: nm(k.guru),
    tahun: k.tahun,
    nSiswa: k.members.length,
    nMateri: ms.length
});
// Ruang kelas guru: pantau progres tiap siswa dan buka jawaban yang perlu dinilai (penilaian tetap di halaman Penilaian)
const ruangGuru = k => {
    const ms = db.materi.filter(m => m.k === k.id),
        ts = db.tugas.filter(t => t.k === k.id),
        tid = ts.map(t => t.id),
        sub = db.kumpul.filter(x => tid.includes(x.t)),
        pend = sub.filter(x => x.st !== 'sudah dinilai').sort((a, b) => String(a.waktu).localeCompare(String(b.waktu)));
    tampil('ruang');
    isi($('#rg'), {
        ...rkData(k, ms),
        ringkas: `${k.members.length} siswa · ${ms.length} materi · ${ts.length} tugas`,
        nPend: pend.length,
        ketPend: pend.length ? 'jawaban perlu dinilai' : 'Semua jawaban sudah dinilai',
        adaPend: pend.length > 0,
        tugasPertama: pend[0] ? pend[0].t : null,
        adaSiswa: k.members.length > 0
    });
    // Progres tiap siswa -> pola #t-gprogres
    daftar(
        '#gp',
        't-gprogres',
        k.members.map(s => {
            const md = ms.filter(m => m.done.includes(s)).length,
                mine = sub.filter(x => x.s === s),
                nl = mine.filter(x => x.nilai != null),
                lt = mine.filter(telat).length;
            return {
                inisial: nm(s)[0],
                nama: nm(s),
                lebar: `width:${ms.length ? (md / ms.length) * 100 : 0}%`,
                materi: `${md}/${ms.length}`,
                tugas: `${mine.length}/${ts.length}`,
                telat: lt ? lt + ' terlambat' : '',
                rata: nl.length ? String(Math.round(nl.reduce((a, b) => a + b.nilai, 0) / nl.length)) : ''
            };
        })
    );
    // Jawaban yang menunggu nilai -> pola #t-antre
    daftar(
        '#gn',
        't-antre',
        pend.map(x => ({
            nama: nm(x.s),
            info: `${ts.find(t => t.id === x.t).judul} · dikumpulkan ${d(x.waktu)}`,
            status: stat(x.st),
            tugas: x.t
        }))
    );
    $$('[data-go]').forEach(a => (a.onclick = () => sessionStorage.setItem('k', k.id)));
    $$('[data-pt]').forEach(a => (a.onclick = () => sessionStorage.setItem('t', a.dataset.pt)));
};
// Ruang kelas siswa: materi + semua tugas kelas (status, lampiran soal, tombol kumpulkan); tampilan kosong bila belum ada keduanya
const ruang = k => {
    const u = me(),
        ms = db.materi.filter(m => m.k === k.id),
        dn = ms.filter(m => m.done.includes(u.id)).length,
        pr = ms.length ? Math.round((dn / ms.length) * 100) : 0,
        g = nm(k.guru),
        ts = db.tugas.filter(t => t.k === k.id).sort((a, b) => a.tenggat.localeCompare(b.tenggat)),
        jw = t => db.kumpul.find(x => x.t === t.id && x.s === u.id);
    tampil('ruang');
    isi($('#rs'), {
        ...rkData(k, ms),
        inisial: g[0],
        guruInfo: g + ' · Guru pengampu',
        adaMateri: ms.length > 0,
        persen: pr + '%',
        progres: `${dn} dari ${ms.length} materi selesai`,
        lebar: `width:${pr}%`,
        adaIsi: ms.length + ts.length > 0
    });
    // Materi kelas -> pola #t-rmateri
    daftar(
        '#rm',
        't-rmateri',
        ms.map(m => {
            const ok = m.done.includes(u.id),
                tl = m.jenis === 'tautan';
            return {
                id: m.id,
                ok,
                ikon: ok ? 'cek' : tl ? 'tautan' : 'materi',
                judul: m.judul,
                ket: tl ? 'Tautan video' : 'Berkas · ' + m.src,
                tautan: tl,
                src: m.src,
                kunci: !ok && !(m.lihat || []).includes(u.id),
                tip: ok
                    ? 'Batalkan tanda selesai'
                    : (m.lihat || []).includes(u.id)
                      ? 'Tandai materi ini selesai'
                      : 'Buka materinya dulu, baru bisa ditandai selesai',
                label: ok ? 'Selesai' : 'Tandai selesai'
            };
        })
    );
    // Tugas kelas -> pola #t-rtugas
    daftar(
        '#rt',
        't-rtugas',
        ts.map(t => {
            const x = jw(t),
                nl = x && x.st === 'sudah dinilai';
            return {
                id: t.id,
                sudah: !!x,
                ikon: x ? 'cek' : 'tugas',
                judul: t.judul,
                info: `Tenggat ${d(t.tenggat)}${nl ? ` · Nilai ${x.nilai}/${t.max}` : ''}`,
                desk: t.desk,
                file: t.file,
                status: statusTugas(t, x),
                bisaKumpul: !alasanKunciJawaban(t, x),
                batasUlang: x ? t.tenggat : null,
                link: 'tugas.html#item=' + encodeURIComponent(t.id),
                label: x ? 'Kumpulkan ulang' : 'Kumpulkan'
            };
        })
    );
    pantauTenggatUlang($('#rt'));
    $$('[data-o]').forEach(
        a =>
            (a.onclick = e => {
                e.preventDefault();
                openF(a.dataset.o, a.dataset.fn);
            })
    );
    $$('[data-lihat]').forEach(a => a.addEventListener('click', () => lihatM(a.dataset.lihat, () => ruang(k))));
    $$('[data-t]').forEach(
        b =>
            (b.onclick = () => {
                const m = db.materi.find(x => x.id === b.dataset.t);
                m.done = m.done.includes(u.id) ? m.done.filter(x => x !== u.id) : [...m.done, u.id];
                save();
                ruang(k);
            })
    );
};
P.kelas = () => {
    tutupModal();
    const u = me(),
        daftarMapel = mapelSaya(),
        sw = db.users.filter(x => x.r === 'siswa');
    const q = u.r !== 'admin' && new URLSearchParams(location.search).get('k'),
        rk = q && daftarMapel.find(x => x.id === q);
    if (rk) return u.r === 'guru' ? ruangGuru(rk) : ruang(rk);
    if (q) flash('Kelas itu tidak ditemukan atau Anda tidak punya akses ke sana.');
    // Siswa: kartu kelas yang diikuti -> pola #t-kcard
    if (u.r === 'siswa') {
        tampil('kartu');
        daftar('#kg', 't-kcard', daftarMapel.map(kcard));
        return;
    }
    // Admin & guru: tabel kelola kelas -> pola #t-kelas, tiap siswa di dalamnya -> pola #t-chip
    tampil('kelola');
    const gr = $('#gr');
    if (gr) {
        const G = db.users.filter(x => x.r === 'guru');
        gr.replaceChildren(
            new Option(G.length ? 'Pilih guru pengampu' : 'Belum ada akun guru. Buat dulu di Data Pengguna', ''),
            ...G.map(g => new Option(g.n, g.id))
        );
    }
    const rb = $('#rb');
    if (rb)
        rb.replaceChildren(
            new Option('Tanpa kelas (siswa diatur manual, mis. peminatan)', ''),
            ...db.rombel
                .filter(r => r.tahun === db.set.tahun)
                .map(r => new Option(r.nama + ' · ' + r.members.length + ' siswa', r.id))
        );
    // kelas semester aktif dulu, lalu kelas semester lain (arsip). Guru hanya melihat dan masuk; membuat/mengubah/menghapus khusus admin.
    const adm = u.r === 'admin';
    // Filter admin (pilihan disimpan selama sesi): kelas, guru, semester (bawaan: semester aktif), dan kata kunci mapel
    let V = daftarMapel;
    if (adm) {
        const S = sessionStorage,
            isiSel = (id, ops, key, awal = '') => {
                const e = $('#' + id);
                let v = S.getItem(key) ?? awal;
                if (!ops.some(o => o[0] === v)) v = '';
                e.replaceChildren(...ops.map(([x, t]) => new Option(t, x, false, x === v)));
                e.value = v;
                e.onchange = () => {
                    S.setItem(key, e.value);
                    P.kelas();
                };
                return v;
            };
        const sem = `${db.set.sem} ${db.set.tahun}`,
            semua = [...new Set(daftarMapel.map(k => `${k.sem || db.set.sem} ${k.tahun}`))];
        const fk = isiSel(
                'fkl',
                [['', 'Semua kelas'], ...[...new Set(daftarMapel.map(k => k.nama))].sort().map(n => [n, n])],
                'fkl'
            ),
            fg = isiSel(
                'fgr',
                [
                    ['', 'Semua guru'],
                    ...db.users
                        .filter(x => x.r === 'guru')
                        .sort((a, b) => a.n.localeCompare(b.n))
                        .map(g => [g.id, g.n])
                ],
                'fgr'
            ),
            fs = isiSel(
                'fsm',
                [
                    ['', 'Semua semester'],
                    ...semua
                        .sort()
                        .reverse()
                        .map(x => [x, 'Semester ' + x + (x === sem ? ' (aktif)' : '')])
                ],
                'fsm',
                sem
            ),
            q = $('#fq').value.trim().toLowerCase();
        $('#fq').oninput = () => P.kelas();
        V = daftarMapel.filter(
            k =>
                (!fk || k.nama === fk) &&
                (!fg || k.guru === fg) &&
                (!fs || `${k.sem || db.set.sem} ${k.tahun}` === fs) &&
                (!q || k.mapel.toLowerCase().includes(q))
        );
        $('#fjm').textContent = `${V.length} dari ${daftarMapel.length} mata pelajaran`;
    }
    daftar(
        '#rows',
        't-kelas',
        [...V]
            .sort((a, b) => aktif(b) - aktif(a) || a.nama.localeCompare(b.nama) || a.mapel.localeCompare(b.mapel))
            .map(k => ({
                id: k.id,
                nama: k.nama,
                link: u.r === 'guru' ? 'kelas.html?k=' + encodeURIComponent(k.id) : null,
                mapel: k.mapel,
                guru: nm(k.guru),
                tahun: `${k.sem || db.set.sem} ${k.tahun}`,
                aktif: aktif(k),
                kkm: 'KKM ' + kkm(k),
                admin: adm,
                labelPilih: `Pilih ${k.mapel} ${k.nama}`,
                // kelas rombel: anggota mengikuti rombel, jadi cukup ditampilkan jumlahnya (bukan 36 chip nama)
                anggota:
                    k.rombel && cariRombel(k.rombel)
                        ? `${k.members.length} siswa · semua siswa kelas ${cariRombel(k.rombel).nama}`
                        : !adm
                          ? k.members.length + ' siswa'
                          : k.members.length
                            ? k.members.map(m =>
                                  pola('t-chip', {
                                      id: m,
                                      kelas: k.id,
                                      nama: nm(m),
                                      admin: adm,
                                      labelKeluar: 'Keluarkan ' + nm(m)
                                  })
                              )
                            : '-',
                bisaDaftar: adm && !(k.rombel && cariRombel(k.rombel)),
                calon: [
                    new Option('+ Daftarkan siswa', ''),
                    ...sw.filter(x => !k.members.includes(x.id)).map(x => new Option(x.n, x.id))
                ]
            }))
    );
    if (!adm) return;
    // nilai bawaan form mata pelajaran baru (dipulihkan oleh form.reset()): semester aktif dan KKM 75
    $('#th').defaultValue = db.set.tahun;
    $('#kk').defaultValue = 75;
    $$('#sm option').forEach(o => (o.defaultSelected = o.value === db.set.sem));
    if ($('#mdz')) dzBind($('#mdz'));
    $('#f').onsubmit = e => {
        e.preventDefault();
        const id = $('#id').value,
            o = {
                nama: $('#nama').value.trim(),
                mapel: $('#mapel').value.trim(),
                tahun: $('#th').value.trim(),
                sem: $('#sm').value,
                kkm: Math.min(100, Math.max(1, +$('#kk').value || 75))
            };
        if (u.r === 'admin') {
            o.guru = $('#gr').value;
            o.rombel = $('#rb').value || undefined;
        }
        // nama sama dengan kelas yang ada (mis. "XI IPA 1") tetapi kelasnya belum dipilih: hubungkan otomatis agar siswanya ikut masuk
        if (!o.rombel) {
            const r = db.rombel.find(r => r.tahun === o.tahun && r.nama.toLowerCase() === o.nama.toLowerCase());
            if (r) o.rombel = r.id;
        }
        // Materi awal (admin): divalidasi dulu dengan aturan yang sama seperti menu Materi, agar kelas tidak tersimpan setengah jadi
        const mf = $('#mf') && $('#mf').files[0],
            mu = $('#mu') ? $('#mu').value.trim() : '';
        if (mf && !berkasValid(mf)) return flash('Format atau ukuran berkas materi tidak valid (' + FMT.teks + ').');
        if (mu && !/^https?:\/\//i.test(mu)) return flash('Tautan video harus diawali http:// atau https://.');
        const kid = id || uid('k');
        if (id)
            Object.assign(
                db.classes.find(k => k.id === id),
                o
            );
        else db.classes.push({ id: kid, guru: u.r === 'guru' ? u.id : o.guru, members: [], ...o });
        if (o.rombel) db.classes.find(k => k.id === kid).members = [...cariRombel(o.rombel).members];
        let nm2 = 0;
        if (mf) {
            const mid = uid('m');
            db.materi.push({
                id: mid,
                k: kid,
                done: [],
                judul: mf.name.replace(/\.[^.]+$/, ''),
                jenis: 'berkas',
                src: mf.name
            });
            fput(mid, mf);
            nm2++;
        }
        if (mu) {
            db.materi.push({ id: uid('m'), k: kid, done: [], judul: 'Video pembelajaran', jenis: 'tautan', src: mu });
            nm2++;
        }
        save();
        P.kelas();
        flash(
            (nm2 ? `Mata pelajaran disimpan dengan ${nm2} materi awal.` : 'Mata pelajaran disimpan.') +
                (o.rombel ? ` Siswa kelas ${cariRombel(o.rombel).nama} otomatis terdaftar.` : ''),
            1
        );
    };
    $$('[data-e]').forEach(
        b =>
            (b.onclick = () => {
                const k = db.classes.find(x => x.id === b.dataset.e);
                bukaModal($('#f'), 1);
                $('#id').value = k.id;
                $('#nama').value = k.nama;
                $('#mapel').value = k.mapel;
                $('#th').value = k.tahun;
                $('#sm').value = k.sem || db.set.sem;
                $('#kk').value = kkm(k);
                if ($('#gr')) $('#gr').value = k.guru;
                if ($('#rb')) $('#rb').value = k.rombel || '';
            })
    );
    // memilih rombel mengisi nama kelas dengan nama rombel
    if (rb)
        rb.onchange = () => {
            const r = cariRombel(rb.value);
            if (r) $('#nama').value = r.nama;
        };
    // Hapus satu mata pelajaran beserta isinya: jawaban siswa, berkas (materi, lampiran soal, jawaban), kuis, presensi, jadwal,
    // dan notifikasinya ikut dibersihkan agar tidak jadi data yatim
    const hapusMapel = k => {
        const tid = db.tugas.filter(t => t.k === k).map(t => t.id),
            qid = db.kuis.filter(q => q.k === k).map(q => q.id);
        const berkas = [
            ...db.materi.filter(m => m.k === k).map(m => m.id),
            ...tid,
            ...db.kumpul.filter(x => x.file && tid.includes(x.t)).map(kunciBerkasJawaban)
        ];
        db.classes = db.classes.filter(x => x.id !== k);
        ['materi', 'tugas', 'forum', 'kuis', 'presensi', 'jadwal'].forEach(t => (db[t] = db[t].filter(x => x.k !== k)));
        db.kumpul = db.kumpul.filter(x => !tid.includes(x.t));
        db.kuisJ = db.kuisJ.filter(x => !qid.includes(x.q));
        db.notif = db.notif.filter(n => n.k !== k);
        return berkas;
    };
    const ISI =
        'Materi, tugas, kuis, presensi, jadwal, jawaban dan nilai siswa, serta postingannya ikut terhapus. Tindakan ini tidak bisa dibatalkan.';
    // Hapus banyak sekaligus: centang baris (atau "pilih semua" di kepala tabel untuk semua yang sedang tampil)
    // Kolom centang hanya muncul setelah admin menekan "Pilih untuk dihapus", agar tidak ada yang tercentang tanpa sengaja
    const pk = () => $$('[data-pk]'),
        dipilih = () => pk().filter(c => c.checked),
        hb = $('#hb'),
        pa = $('#pa'),
        mp = $('#mp'),
        tb = $('.kt');
    const segarPilih = () => {
        const n = dipilih().length,
            on = !!P.kelas.pilih;
        tb.classList.toggle('pilih', on);
        mp.textContent = on ? 'Batal' : 'Hapus mata pelajaran';
        hb.hidden = !on;
        hb.disabled = !n;
        hb.textContent = n ? `Hapus (${n})` : 'Centang mapel di tabel';
        pa.checked = n > 0 && n === pk().length;
        pa.indeterminate = n > 0 && n < pk().length;
    };
    mp.onclick = () => {
        P.kelas.pilih = !P.kelas.pilih;
        pk().forEach(c => (c.checked = false));
        segarPilih();
        if (P.kelas.pilih && pk()[0]) pk()[0].focus();
    };
    pk().forEach(c => (c.onchange = segarPilih));
    pa.onchange = () => {
        pk().forEach(c => (c.checked = pa.checked));
        segarPilih();
    };
    segarPilih();
    hb.onclick = async () => {
        const D = dipilih().map(c => db.classes.find(x => x.id === c.dataset.pk)),
            daftarNama =
                D.slice(0, 5)
                    .map(k => `${k.mapel} ${k.nama}`)
                    .join(', ') + (D.length > 5 ? `, dan ${D.length - 5} lainnya` : '');
        if (
            !(await tanya(
                D.length === 1
                    ? `Hapus mata pelajaran ${daftarNama}? ${ISI}`
                    : `Hapus ${D.length} mata pelajaran? ${daftarNama}. ${ISI}`
            ))
        )
            return;
        const berkas = D.flatMap(k => hapusMapel(k.id));
        P.kelas.pilih = false;
        save();
        berkas.forEach(fdel);
        P.kelas();
        flash(`${D.length} mata pelajaran dihapus.`, 1);
    };
    $$('[data-a]').forEach(
        s =>
            (s.onchange = () => {
                if (!s.value) return;
                const k = db.classes.find(x => x.id === s.dataset.a);
                k.members.push(s.value);
                save();
                P.kelas();
                flash('Siswa didaftarkan.', 1);
            })
    );
    $$('[data-m]').forEach(
        b =>
            (b.onclick = async () => {
                if (!(await tanya(`Keluarkan ${nm(b.dataset.m)} dari kelas ini?`))) return;
                const k = db.classes.find(x => x.id === b.dataset.k);
                k.members = k.members.filter(m => m !== b.dataset.m);
                save();
                P.kelas();
                flash('Siswa dikeluarkan dari kelas.', 1);
            })
    );
    // Admin: pindahkan siswa ke kelas lain (mis. salah input). Tombol "Pindah" berubah jadi pilihan kelas tujuan.
    $$('[data-mv]').forEach(
        b =>
            (b.onclick = () => {
                const s = b.dataset.mv,
                    from = db.classes.find(x => x.id === b.dataset.k),
                    tj = db.classes.filter(x => x.id !== from.id && !x.rombel && !x.members.includes(s));
                if (!tj.length)
                    return flash(
                        `Tidak ada kelas tujuan: ${nm(s)} sudah terdaftar di semua kelas lain, atau belum ada kelas lain.`
                    );
                const sel = document.createElement('select');
                sel.setAttribute('aria-label', `Kelas tujuan untuk ${nm(s)}`);
                sel.append(
                    new Option('Pindahkan ke...', ''),
                    ...tj.map(x => new Option(x.nama + ' - ' + x.mapel, x.id))
                );
                b.replaceWith(sel);
                sel.focus();
                sel.onchange = async () => {
                    const to = db.classes.find(x => x.id === sel.value);
                    if (
                        !to ||
                        !(await tanya(
                            `Pindahkan ${nm(s)} dari ${from.nama} - ${from.mapel} ke ${to.nama} - ${to.mapel}?`
                        ))
                    )
                        return P.kelas();
                    from.members = from.members.filter(m => m !== s);
                    to.members.push(s);
                    save();
                    P.kelas();
                    flash(`${nm(s)} dipindahkan ke ${to.nama} - ${to.mapel}.`, 1);
                };
            })
    );
};
