/* Halaman Tugas & Kuis: satu daftar berisi tugas dan kuis dengan filter mata pelajaran, jenis, dan status.
   Guru membuat tugas di sini dan mengelola kuis di halaman Kuis; siswa mengumpulkan tugas dan mengerjakan kuis langsung dari sini. Tampilannya ada di tugas.html */
P.tugas = () => {
    tutupModal();
    const u = me(),
        g = u.r === 'guru',
        S = sessionStorage,
        now = new Date(),
        daftarMapel = mapelSaya();
    // Guru memilih satu mata pelajaran (untuk membuat tugas/kuis); siswa boleh melihat semua sekaligus
    const url = new URL(location.href),
        item = new URLSearchParams(url.hash.slice(1)).get('item');
    const target = item && [...db.tugas, ...db.kuis].find(t => t.id === item && daftarMapel.some(k => k.id === t.k));
    if (item) {
        url.hash = '';
        history.replaceState(history.state, '', url);
        if (target) {
            S.setItem(g ? 'k' : 'tk', target.k);
            const tf = S.getItem('tf');
            if (tf && tf !== (db.kuis.includes(target) ? 'kuis' : 'tugas')) S.removeItem('tf');
            if (!g) S.removeItem('ts2');
        }
    }
    let s;
    if (g) s = selK();
    else {
        let v = S.getItem('tk') ?? '';
        if (v && !daftarMapel.some(k => k.id === v)) v = '';
        const e = $('#ks');
        e.replaceChildren(
            new Option('Semua mata pelajaran', ''),
            ...daftarMapel.map(k => new Option(k.mapel + ' · ' + k.nama, k.id, false, k.id === v))
        );
        e.value = v;
        e.hidden = !daftarMapel.length;
        $$('[data-kosong="ks"]').forEach(p => (p.hidden = daftarMapel.length > 0));
        e.onchange = () => {
            S.setItem('tk', e.value);
            P.tugas();
        };
        s = { c: v };
        tutupBasi();
    }
    const fk = $('#fk'),
        fst = $('#fst');
    fk.value = S.getItem('tf') || '';
    if (fst) fst.value = S.getItem('ts2') || '';
    fk.onchange = () => {
        S.setItem('tf', fk.value);
        P.tugas();
    };
    if (fst)
        fst.onchange = () => {
            S.setItem('ts2', fst.value);
            P.tugas();
        };
    const kls = id => db.classes.find(k => k.id === id) || { members: [], mapel: '-' },
        ks = s.c ? [s.c] : daftarMapel.map(k => k.id),
        semua = !g && !s.c;
    const jenis = j => !fk.value || fk.value === j;
    // ----- materi (guru; siswa tetap memakai menu Materi) -----
    const M = (g && jenis('materi') ? db.materi.filter(m => ks.includes(m.k)) : []).map(m => ({
        tpl: 't-mt',
        urut: '',
        id: m.id,
        judul: m.judul,
        src: m.src,
        tautan: m.jenis === 'tautan',
        info: m.jenis === 'tautan' ? 'Tautan video' : 'Berkas · ' + m.src,
        status: `${m.done.length}/${kls(m.k).members.length} siswa selesai`
    }));
    // ----- tugas -----
    const T = (!jenis('tugas') ? [] : db.tugas.filter(t => ks.includes(t.k))).map(t => {
        const x = db.kumpul.find(k => k.t === t.id && k.s === u.id),
            nk = x && (x.kom || []).length;
        return {
            tpl: 't-tugas',
            urut: t.tenggat,
            selesai: !!x,
            id: t.id,
            judul: t.judul,
            desk: t.desk,
            file: t.file,
            mapel: semua ? mp(kls(t.k).mapel) : '',
            tenggat: d(t.tenggat),
            status: g
                ? `${db.kumpul.filter(k => k.t === t.id).length}/${kls(t.k).members.length} siswa`
                : statusTugas(t, x),
            waktuKumpul: !g && x?.waktu ? 'Dikumpulkan ' + d(x.waktu) : '',
            guru: g,
            bisaKumpul: !g && !alasanKunciJawaban(t, x, now.getTime()),
            batasUlang: !g && x ? t.tenggat : null,
            labelKumpul: x ? 'Kumpulkan ulang' : 'Kumpulkan',
            bisaKom: !g && !!x,
            kid: x && x.id,
            labelKom: 'Komentar' + (nk ? ` (${nk})` : '')
        };
    });
    // ----- kuis -----
    const Q = (!jenis('kuis') ? [] : db.kuis.filter(q => ks.includes(q.k))).map(q => {
        const x = kuisSiswa(q, u, now);
        return {
            tpl: 't-kq',
            urut: q.tutup,
            selesai: x.st === 'selesai' || x.st === 'terlewat',
            id: q.id,
            judul: q.judul,
            mapel: semua ? mp(kls(q.k).mapel) : '',
            info: `${q.soal.length} soal · ${q.durasi} menit · dibuka ${d(q.buka)}`,
            tenggat: 'Ditutup ' + d(q.tutup),
            status: g
                ? `${db.kuisJ.filter(j => j.q === q.id && j.selesai).length}/${kls(q.k).members.length} siswa`
                : x.status,
            guru: g,
            aksiH: 'h:' + q.id,
            aksiE: 'e:' + q.id,
            bisaMulai: !g && x.bisaMulai,
            labelMulai: x.labelMulai,
            bisaHasil: !g && x.bisaHasil
        };
    });
    // siswa: yang perlu dikerjakan di atas (tenggat terdekat dulu), lalu yang sudah selesai
    const R = [...M, ...T, ...Q]
        .filter(r => g || !fst.value || (fst.value === 'selesai') === r.selesai)
        .sort((a, b) => (g ? 0 : a.selesai - b.selesai) || a.urut.localeCompare(b.urut));
    $('#rows').replaceChildren(...R.map(r => pola(r.tpl, r)));
    $$('[data-kosong="rows"]').forEach(e => (e.hidden = R.length > 0));
    labelKolom($('#rows').closest('table'));
    if (!g) pantauTenggatUlang($('#rows'));
    if (target)
        requestAnimationFrame(() =>
            $$('#rows [data-item]')
                .find(row => row.dataset.item === target.id)
                ?.focus()
        );
    $$('[data-kq]').forEach(b => (b.onclick = () => kerjakanKuis(b.dataset.kq, P.tugas)));
    $$('[data-kh]').forEach(b => (b.onclick = () => hasilKuis(b.dataset.kh, P.tugas)));
    // guru: kuis dikelola di halaman Kuis (form soal & rekap hasil); aksinya dibawa lewat sessionStorage
    const keKuis = a => {
        S.setItem('kqa', a);
        S.setItem('k', s.c);
        location.href = 'kuis.html';
    };
    $$('[data-qa]').forEach(b => (b.onclick = () => keKuis(b.dataset.qa)));
    if ($('#bq')) $('#bq').onclick = () => keKuis('b:');
    if ($('#uf')) $('#uf').hidden = true;
    // ----- guru: tambah / ubah / hapus materi di halaman ini (aturan sama dengan halaman Materi) -----
    if (g) {
        const fm = $('#fm'),
            tg = () => {
                const b = $('#mjn').value === 'berkas';
                $('#mdz').hidden = !b;
                $('#murw').hidden = b;
            };
        dzBind($('#mdz'));
        $('#mjn').onchange = tg;
        fm.onreset = () => setTimeout(tg);
        $('#bm').onclick = () => {
            bukaModal(fm, 1);
            tg();
        };
        $$('[data-me]').forEach(
            b =>
                (b.onclick = () => {
                    const m = db.materi.find(x => x.id === b.dataset.me);
                    bukaModal(fm, 1);
                    $('#mid').value = m.id;
                    $('#mj').value = m.judul;
                    $('#mjn').value = m.jenis;
                    $('#mur').value = m.jenis === 'tautan' ? m.src : '';
                    $('#mdz span').textContent = m.jenis === 'berkas' ? m.src : '';
                    tg();
                })
        );
        $$('[data-md]').forEach(
            b =>
                (b.onclick = async () => {
                    if (!(await tanya('Hapus materi ini? Progres belajar siswa untuk materi ini ikut hilang.'))) return;
                    db.materi = db.materi.filter(x => x.id !== b.dataset.md);
                    fdel(b.dataset.md);
                    save();
                    P.tugas();
                    flash('Materi dihapus.', 1);
                })
        );
        fm.onsubmit = async e => {
            e.preventDefault();
            if (!s.c) return;
            const id = $('#mid').value,
                old = id && db.materi.find(x => x.id === id),
                t = $('#mjn').value,
                f = $('#mfl').files[0];
            let src;
            if (t === 'berkas') {
                if (f) {
                    const pesan = masalahBerkas(f);
                    if (pesan) return flash(pesan);
                    src = f.name;
                } else if (old && old.jenis === 'berkas') src = old.src;
                else return flash('Pilih berkas materi terlebih dahulu.');
            } else {
                src = $('#mur').value.trim();
                if (!/^https?:\/\//i.test(src)) return flash('Masukkan tautan yang diawali http:// atau https://.');
            }
            const o = { judul: $('#mj').value.trim(), jenis: t, src },
                mid = old ? old.id : uid('m');
            const simpan = $('button:not([type="button"])', fm);
            if (simpan.disabled) return;
            pastikanTerbaru(); // sebelum berkas lama di IndexedDB ditimpa
            simpan.disabled = true;
            try {
                if (f && t === 'berkas') await fput(mid, f);
            } catch {
                return flash('Berkas materi gagal disimpan. Coba unggah lagi.');
            } finally {
                simpan.disabled = false;
            }
            if (old) Object.assign(old, o);
            else {
                db.materi.push({ id: mid, k: s.c, done: [], ...o });
                kls(s.c).members.forEach(m => notify(m, 'Materi baru: ' + o.judul, 'materi', s.c));
            }
            save();
            P.tugas();
            flash(old ? 'Materi diperbarui.' : 'Materi ditambahkan dan siswa diberi notifikasi.', 1);
        };
    }
    $$('[data-o]').forEach(
        a =>
            (a.onclick = e => {
                e.preventDefault();
                openF(a.dataset.o, a.dataset.fn);
            })
    );
    $$('[data-km]').forEach(b => (b.onclick = () => komentar(b.dataset.km, P.tugas)));
    // Lampiran soal (opsional) disimpan dengan kunci id tugas; mengubah tugas tanpa memilih berkas baru mempertahankan lampiran lama
    if (g) {
        dzBind($('#tz'));
        $('#f').onsubmit = e => {
            e.preventDefault();
            if (!s.c) return;
            const id = $('#id').value,
                f = $('#tf').files[0],
                o = { judul: $('#j').value, desk: $('#ds').value, tenggat: $('#tg').value, max: +$('#mx').value };
            // Tenggat baru (atau yang diubah) harus di masa depan; tugas lama yang tenggatnya tidak diubah tetap bisa disunting
            if (new Date(o.tenggat) <= new Date() && (!id || db.tugas.find(t => t.id === id).tenggat !== o.tenggat))
                return flash('Tenggat harus setelah waktu sekarang.');
            if (f) {
                if (!berkasValid(f)) return flash('Format atau ukuran lampiran tidak valid (' + FMT.teks + ').');
                o.file = f.name;
            }
            pastikanTerbaru();
            const tid = id || uid('t');
            if (f) fput(tid, f);
            if (id)
                Object.assign(
                    db.tugas.find(t => t.id === id),
                    o
                );
            else {
                db.tugas.push({ id: tid, k: s.c, ...o });
                db.classes
                    .find(k => k.id === s.c)
                    .members.forEach(m => notify(m, 'Tugas baru: ' + o.judul, 'tugas', s.c));
            }
            save();
            P.tugas();
            flash('Tugas disimpan' + (id ? '.' : ' dan notifikasi dikirim ke siswa.'), 1);
        };
        $$('[data-e]').forEach(
            b =>
                (b.onclick = () => {
                    const t = db.tugas.find(x => x.id === b.dataset.e);
                    bukaModal($('#f'), 1);
                    $('#id').value = t.id;
                    $('#j').value = t.judul;
                    $('#ds').value = t.desk;
                    $('#tg').value = t.tenggat;
                    $('#mx').value = t.max;
                    $('#tz span').textContent = t.file || '';
                })
        );
        $$('[data-d]').forEach(
            b =>
                (b.onclick = async () => {
                    if (
                        !(await tanya(
                            'Hapus tugas ini? Jawaban siswa ikut terhapus. Tindakan ini tidak bisa dibatalkan.'
                        ))
                    )
                        return;
                    const i = b.dataset.d,
                        berkas = db.kumpul.filter(k => k.t === i && k.file).map(kunciBerkasJawaban);
                    db.tugas = db.tugas.filter(t => t.id !== i);
                    db.kumpul = db.kumpul.filter(k => k.t !== i);
                    save();
                    fdel(i);
                    berkas.forEach(fdel);
                    P.tugas();
                })
        );
    }
    // Siswa: tombol Kumpulkan menampilkan form unggah jawaban (#uf) untuk tugas itu
    $$('[data-u]').forEach(
        b =>
            (b.onclick = () => {
                const t = db.tugas.find(x => x.id === b.dataset.u),
                    uf = $('#uf'),
                    lama = db.kumpul.find(k => k.t === t.id && k.s === u.id);
                const alasan = alasanKunciJawaban(t, lama);
                if (alasan) return flash(alasan);
                uf.reset();
                $('#dz span').textContent = lama && lama.file ? 'Berkas sebelumnya: ' + lama.file : '';
                $('#jt').value = lama ? lama.teks || '' : '';
                $('#jl').value = lama ? lama.link || '' : '';
                $('#ufj').textContent = (lama ? 'Kumpulkan ulang: ' : 'Kumpulkan: ') + t.judul;
                uf.hidden = false;
                dzBind($('#dz'));
                uf.scrollIntoView({ block: 'nearest' });
                $('#jt').focus();
                $('#ufx').onclick = () => (uf.hidden = true);
                uf.onsubmit = async e => {
                    e.preventDefault();
                    pastikanTerbaru(); // "lama" dibaca saat formulir dibuka; guru bisa sudah menilainya dari tab lain
                    const now = new Date(),
                        alasan = alasanKunciJawaban(t, lama, now.getTime());
                    if (alasan) return flash(alasan);
                    const f = $('#fl').files[0],
                        teks = $('#jt').value.trim(),
                        link = $('#jl').value.trim();
                    if (f && !berkasValid(f)) return flash('Format atau ukuran berkas tidak valid (' + FMT.teks + ').');
                    if (link && !/^https?:\/\//i.test(link))
                        return flash('Tautan harus diawali http:// atau https://.');
                    // berkas lama dipertahankan bila mengumpulkan ulang tanpa memilih berkas baru
                    if (!f && !teks && !link && !(lama && lama.file))
                        return flash('Isi minimal salah satu: berkas, jawaban tertulis, atau tautan.');
                    const fileLama = lama?.file ? kunciBerkasJawaban(lama) : null,
                        fileId = f ? uid('b') : fileLama;
                    const o = {
                        ...lama,
                        id: lama?.id || uid('p'),
                        t: t.id,
                        s: u.id,
                        file: f ? f.name : lama?.file || '',
                        fileId,
                        teks,
                        link,
                        waktu: now.toISOString(),
                        st: now > new Date(t.tenggat) ? 'terlambat' : 'terkumpul',
                        nilai: null,
                        fb: ''
                    };
                    const kirim = $('button[type="submit"]', uf);
                    if (kirim.disabled) return;
                    kirim.disabled = true;
                    // Tulis berkas baru dengan kunci terpisah hingga perubahan jawaban berhasil disimpan.
                    try {
                        if (f) await fput(fileId, f);
                    } catch {
                        return flash('Berkas jawaban gagal disimpan. Coba unggah lagi.');
                    } finally {
                        kirim.disabled = false;
                    }
                    if (f && !dataTerbaru()) {
                        await fdel(fileId);
                        return pastikanTerbaru();
                    }
                    const i = lama ? db.kumpul.indexOf(lama) : db.kumpul.length;
                    db.kumpul[i] = o;
                    try {
                        save();
                    } catch {
                        if (lama) db.kumpul[i] = lama;
                        else db.kumpul.pop();
                        if (f) await fdel(fileId);
                        if (dataTerbaru()) flash('Jawaban belum disimpan. Coba kumpulkan lagi.');
                        return;
                    }
                    if (f && fileLama) fdel(fileLama);
                    P.tugas();
                    $$('#rows [data-item]')
                        .find(row => row.dataset.item === t.id)
                        ?.focus();
                    flash(
                        o.st === 'terlambat'
                            ? `Jawaban “${t.judul}” terkumpul setelah tenggat.`
                            : `Jawaban “${t.judul}” berhasil dikumpulkan.`,
                        1
                    );
                };
            })
    );
};
