/* Halaman Tugas: buat tugas dengan lampiran (guru), kumpulkan jawaban (siswa). Tampilannya ada di tugas.html */
/* 6-7 Tugas (Guru: kelola, Siswa: kumpul) */
P.tugas = () => {
    tutupModal(); const u = me(), s = selK(), g = u.r === 'guru', ts = db.tugas.filter(t => t.k === s.c);
    // Data tiap baris tabel -> pola #t-tugas
    daftar('#rows', 't-tugas', ts.map(t => {
        const x = db.kumpul.find(k => k.t === t.id && k.s === u.id), nl = x && x.st === 'sudah dinilai', nk = x && (x.kom || []).length;
        return { id: t.id, judul: t.judul, desk: t.desk, file: t.file, tenggat: d(t.tenggat), status: g ? `${db.kumpul.filter(k => k.t === t.id).length}/${(db.classes.find(k => k.id === t.k) || { members: [] }).members.length} siswa` : stT(t, x), guru: g, dinilai: !g && nl, bisaKumpul: !g && !nl, labelKumpul: x ? 'Kumpulkan ulang' : 'Kumpulkan', bisaKom: !g && !!x, kid: x && x.id, labelKom: 'Komentar' + (nk ? ` (${nk})` : '') }
    }));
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
