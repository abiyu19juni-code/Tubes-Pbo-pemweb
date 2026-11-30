/* Halaman Tugas & Kuis: satu daftar berisi tugas dan kuis dengan filter mata pelajaran, jenis, dan status.
   Guru membuat tugas di sini dan mengelola kuis di halaman Kuis; siswa mengumpulkan tugas dan mengerjakan kuis langsung dari sini. Tampilannya ada di tugas.html */
P.tugas = () => {
    tutupModal(); const u = me(), g = u.r === 'guru', S = sessionStorage, now = new Date(), l = myK();
    // Guru memilih satu mata pelajaran (untuk membuat tugas/kuis); siswa boleh melihat semua sekaligus
    let s; if (g) s = selK(); else {
        let v = S.getItem('tk') ?? ''; if (v && !l.some(k => k.id === v)) v = ''; const e = $('#ks');
        e.replaceChildren(new Option('Semua mata pelajaran', ''), ...l.map(k => new Option(k.mapel + ' · ' + k.nama, k.id, false, k.id === v))); e.value = v; e.hidden = !l.length;
        $$('[data-kosong="ks"]').forEach(p => p.hidden = l.length > 0); e.onchange = () => { S.setItem('tk', e.value); P.tugas() }; s = { c: v }; tutupBasi()
    }
    const fk = $('#fk'), fst = $('#fst'); fk.value = S.getItem('tf') || ''; if (fst) fst.value = S.getItem('ts2') || '';
    fk.onchange = () => { S.setItem('tf', fk.value); P.tugas() }; if (fst) fst.onchange = () => { S.setItem('ts2', fst.value); P.tugas() };
    const kls = id => db.classes.find(k => k.id === id) || { members: [], mapel: '-' }, ks = s.c ? [s.c] : l.map(k => k.id), semua = !g && !s.c;
    // ----- tugas -----
    const T = (fk.value === 'kuis' ? [] : db.tugas.filter(t => ks.includes(t.k))).map(t => {
        const x = db.kumpul.find(k => k.t === t.id && k.s === u.id), nl = x && x.st === 'sudah dinilai', nk = x && (x.kom || []).length;
        return { tpl: 't-tugas', urut: t.tenggat, selesai: !!x, id: t.id, judul: t.judul, desk: t.desk, file: t.file, mapel: semua ? mp(kls(t.k).mapel) : '', tenggat: d(t.tenggat), status: g ? `${db.kumpul.filter(k => k.t === t.id).length}/${kls(t.k).members.length} siswa` : stT(t, x), guru: g, dinilai: !g && nl, bisaKumpul: !g && !nl, labelKumpul: x ? 'Kumpulkan ulang' : 'Kumpulkan', bisaKom: !g && !!x, kid: x && x.id, labelKom: 'Komentar' + (nk ? ` (${nk})` : '') }
    });
    // ----- kuis -----
    const Q = (fk.value === 'tugas' ? [] : db.kuis.filter(q => ks.includes(q.k))).map(q => {
        const x = kuisSiswa(q, u, now);
        return { tpl: 't-kq', urut: q.tutup, selesai: x.st === 'selesai' || x.st === 'terlewat', id: q.id, judul: q.judul, mapel: semua ? mp(kls(q.k).mapel) : '', info: `${q.soal.length} soal · ${q.durasi} menit · dibuka ${d(q.buka)}`, tenggat: 'Ditutup ' + d(q.tutup), status: g ? `${db.kuisJ.filter(j => j.q === q.id && j.selesai).length}/${kls(q.k).members.length} siswa` : x.status, guru: g, aksiH: 'h:' + q.id, aksiE: 'e:' + q.id, bisaMulai: !g && x.bisaMulai, labelMulai: x.labelMulai, bisaHasil: !g && x.bisaHasil }
    });
    // siswa: yang perlu dikerjakan di atas (tenggat terdekat dulu), lalu yang sudah selesai
    const R = [...T, ...Q].filter(r => g || !fst.value || (fst.value === 'selesai') === r.selesai).sort((a, b) => (g ? 0 : a.selesai - b.selesai) || a.urut.localeCompare(b.urut));
    $('#rows').replaceChildren(...R.map(r => pola(r.tpl, r))); $$('[data-kosong="rows"]').forEach(e => e.hidden = R.length > 0);
    $$('[data-kq]').forEach(b => b.onclick = () => kerjakanKuis(b.dataset.kq, P.tugas));
    $$('[data-kh]').forEach(b => b.onclick = () => hasilKuis(b.dataset.kh, P.tugas));
    // guru: kuis dikelola di halaman Kuis (form soal & rekap hasil); aksinya dibawa lewat sessionStorage
    const keKuis = a => { S.setItem('kqa', a); S.setItem('k', s.c); location.href = 'kuis.html' };
    $$('[data-qa]').forEach(b => b.onclick = () => keKuis(b.dataset.qa)); if ($('#bq')) $('#bq').onclick = () => keKuis('b:');
    if ($('#uf')) $('#uf').hidden = true;
    $$('[data-o]').forEach(a => a.onclick = e => { e.preventDefault(); openF(a.dataset.o, a.dataset.fn) });
    $$('[data-km]').forEach(b => b.onclick = () => komentar(b.dataset.km, P.tugas));
    // Lampiran soal (opsional) disimpan dengan kunci id tugas; mengubah tugas tanpa memilih berkas baru mempertahankan lampiran lama
    if (g) {
        dzBind($('#tz')); $('#f').onsubmit = e => {
            e.preventDefault(); if (!s.c) return; const id = $('#id').value, f = $('#tf').files[0], o = { judul: $('#j').value, desk: $('#ds').value, tenggat: $('#tg').value, max: +$('#mx').value };
            // Tenggat baru (atau yang diubah) harus di masa depan; tugas lama yang tenggatnya tidak diubah tetap bisa disunting
            if (new Date(o.tenggat) <= new Date() && (!id || db.tugas.find(t => t.id === id).tenggat !== o.tenggat)) return flash('Tenggat harus setelah waktu sekarang.');
            if (f) { if (!okF(f)) return flash('Format atau ukuran lampiran tidak valid (' + FMT.teks + ').'); o.file = f.name }
            const tid = id || uid('t'); if (f) fput(tid, f);
            if (id) Object.assign(db.tugas.find(t => t.id === id), o); else { db.tugas.push({ id: tid, k: s.c, ...o }); db.classes.find(k => k.id === s.c).members.forEach(m => notify(m, 'Tugas baru: ' + o.judul, 'tugas', s.c)) } save(); P.tugas(); flash('Tugas disimpan' + (id ? '.' : ' dan notifikasi dikirim ke siswa.'), 1)
        };
        $$('[data-e]').forEach(b => b.onclick = () => { const t = db.tugas.find(x => x.id === b.dataset.e); bukaModal($('#f'), 1); $('#id').value = t.id; $('#j').value = t.judul; $('#ds').value = t.desk; $('#tg').value = t.tenggat; $('#mx').value = t.max; $('#tz span').textContent = t.file || '' });
        $$('[data-d]').forEach(b => b.onclick = async () => { if (!await tanya('Hapus tugas ini? Jawaban siswa ikut terhapus. Tindakan ini tidak bisa dibatalkan.')) return; const i = b.dataset.d; fdel(i); db.kumpul.filter(k => k.t === i).forEach(k => fdel(k.id)); db.tugas = db.tugas.filter(t => t.id !== i); db.kumpul = db.kumpul.filter(k => k.t !== i); save(); P.tugas() })
    }
    // Siswa: tombol Kumpulkan menampilkan form unggah jawaban (#uf) untuk tugas itu
    $$('[data-u]').forEach(b => b.onclick = () => {
        const t = db.tugas.find(x => x.id === b.dataset.u), uf = $('#uf'), lama = db.kumpul.find(k => k.t === t.id && k.s === u.id);
        uf.reset(); $('#dz span').textContent = lama && lama.file ? 'Berkas sebelumnya: ' + lama.file : ''; $('#jt').value = lama ? lama.teks || '' : ''; $('#jl').value = lama ? lama.link || '' : '';
        $('#ufj').textContent = (lama ? 'Kumpulkan ulang: ' : 'Kumpulkan: ') + t.judul; uf.hidden = false; dzBind($('#dz')); uf.scrollIntoView({ block: 'nearest' }); $('#jt').focus();
        $('#ufx').onclick = () => uf.hidden = true;
        uf.onsubmit = e => {
            e.preventDefault(); const f = $('#fl').files[0], teks = $('#jt').value.trim(), link = $('#jl').value.trim();
            if (f && !okF(f)) return flash('Format atau ukuran berkas tidak valid (' + FMT.teks + ').');
            if (link && !/^https?:\/\//i.test(link)) return flash('Tautan harus diawali http:// atau https://.');
            // berkas lama dipertahankan bila mengumpulkan ulang tanpa memilih berkas baru
            if (!f && !teks && !link && !(lama && lama.file)) return flash('Isi minimal salah satu: berkas, jawaban tertulis, atau tautan.');
            if (lama && lama.st === 'sudah dinilai') return flash('Tugas ini sudah dinilai guru, jadi tidak bisa dikumpulkan ulang.');
            const now = new Date(), o = { t: t.id, s: u.id, file: f ? f.name : lama && lama.file || '', teks, link, waktu: now.toISOString(), st: now > new Date(t.tenggat) ? 'terlambat' : 'terkumpul', nilai: null, fb: '' };
            let pid; if (!lama) { pid = uid('p'); db.kumpul.push({ id: pid, ...o }) } else { pid = lama.id; Object.assign(lama, o) } if (f) fput(pid, f);
            save(); P.tugas(); flash(o.st === 'terlambat' ? 'Jawaban terkumpul, tetapi tercatat terlambat.' : 'Jawaban berhasil dikumpulkan.', 1)
        }
    })
};
