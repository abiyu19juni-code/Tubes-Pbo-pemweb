/* Halaman Kuis & Ulangan: guru membuat soal pilihan ganda berbatas waktu; siswa mengerjakan dan langsung mendapat skor. Tampilannya ada di kuis.html
   Data: db.kuis  = { id, k, judul, buka, tutup, durasi (menit), acak, soal: [{ q, o: [4 pilihan], a: indeks kunci }] }
         db.kuisJ = { id, q, s, mulai, selesai, jawab: [indeks per soal asli], urut: [urutan tampil], skor 0-100 } */
const ABCD = 'ABCD';
const dtl = t => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);// Date -> nilai input datetime-local
const kelasQ = q => db.classes.find(k => k.id === q.k) || { mapel: '-', nama: '-', members: [] };
// waktu habis = mulai + durasi, tetapi tidak melewati jam tutup kuis
const batas = (q, j) => Math.min(new Date(j.mulai).getTime() + q.durasi * 6e4, new Date(q.tutup).getTime());
const benarQ = (q, j) => q.soal.filter((s, i) => j.jawab[i] === s.a).length;
const akhiri = (q, j) => { j.selesai = new Date(Math.min(Date.now(), batas(q, j))).toISOString(); j.skor = Math.round(benarQ(q, j) / q.soal.length * 100) };
const stQ = (q, j, now) => j && j.selesai ? 'selesai' : now < new Date(q.buka) ? 'belum dibuka' : now > new Date(q.tutup) || (j && now >= batas(q, j)) ? (j ? 'selesai' : 'terlewat') : j ? 'sedang dikerjakan' : 'tersedia';
const TAGQ = { selesai: 'dinilai', 'belum dibuka': 'terlambat-soft', terlewat: 'terlambat', 'sedang dikerjakan': 'terkumpul', tersedia: '' };

// ----- Siswa mengerjakan -----
const kerja = (q, j) => {
    tampil('kerja'); const k = kelasQ(q), n = q.soal.length;
    isi($('#kr'), { judul: q.judul, mapel: k.mapel + ' · ' + k.nama, info: `${n} soal · ${q.durasi} menit · jawaban tersimpan otomatis setiap Anda memilih` });
    daftar('#ql', 't-qk', j.urut.map((i, no) => ({ no: no + 1 + '.', q: q.soal[i].q, opsi: q.soal[i].o.map((t, v) => pola('t-opsi', { grp: 'q' + i, v, teks: ABCD[v] + '. ' + t, on: j.jawab[i] === v })) })));
    const prog = () => $('#kp').textContent = `${j.jawab.filter(x => x != null).length} dari ${n} soal terjawab`;
    $('#ql').onchange = e => { j.jawab[+e.target.name.slice(1)] = +e.target.value; save(); prog() }; prog();
    // keluar halaman saat mengerjakan perlu konfirmasi browser (jawaban tetap tersimpan, waktu tetap berjalan)
    onbeforeunload = () => true;
    const kumpul = async otomatis => {
        if (!otomatis) { const sisa = j.jawab.filter(x => x == null).length; if (!await tanya(sisa ? `Kumpulkan sekarang? Masih ada ${sisa} soal yang belum dijawab.` : 'Kumpulkan jawaban sekarang? Jawaban tidak bisa diubah lagi.')) return }
        clearInterval(window._kz); onbeforeunload = null; akhiri(q, j); save(); sessionStorage.removeItem('kq');
        flash(otomatis ? `Waktu habis, jawaban terkumpul otomatis. Skor Anda: ${j.skor}` : `Jawaban terkumpul. Skor Anda: ${j.skor}`, 1); hasil(q)
    };
    const akhir = batas(q, j), tm = $('#tm'), tick = () => {
        const s = Math.max(0, Math.round((akhir - Date.now()) / 1000)); tm.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
        tm.parentNode.classList.toggle('mepet', s <= 60); if (!s) { clearInterval(window._kz); kumpul(true) }
    };
    clearInterval(window._kz); window._kz = setInterval(tick, 1000); tick();
    $('#kf').onsubmit = e => { e.preventDefault(); kumpul() };
    scrollTo(0, 0)
};

// ----- Hasil: rekap kelas (guru) atau skor + pembahasan (siswa) -----
const hasil = q => {
    tampil('hasil'); const u = me(), k = kelasQ(q), J = db.kuisJ.filter(x => x.q === q.id), tutup = new Date() > new Date(q.tutup), sel = J.filter(x => x.selesai);
    if (u.r === 'guru') {
        const sk = sel.map(x => x.skor);
        isi($('#hs'), { judul: q.judul, ringkas: `${k.mapel} · ${k.nama} · ${sel.length} dari ${k.members.length} siswa selesai` + (sk.length ? ` · rata-rata ${rata(sk)} · tertinggi ${Math.max(...sk)} · terendah ${Math.min(...sk)} · ${sk.filter(x => x >= kkm(k)).length} tuntas` : '') });
        const R = k.members.map(s => { const x = J.find(y => y.s === s), ok = x && x.selesai; return { s, x, ok, nama: nm(s), status: ok ? tag('selesai', 'dinilai') : x ? tag('sedang mengerjakan', 'terkumpul') : tag(tutup ? 'tidak mengerjakan' : 'belum mengerjakan', tutup ? 'terlambat' : ''), benar: ok ? benarQ(q, x) + '/' + q.soal.length : '-', skor: ok ? String(x.skor) : '-', tuntas: ok ? tuntas(x.skor, k) : '', waktu: ok ? d(x.selesai) : '-' } });
        daftar('#hr', 't-hasil', R);
        daftar('#an', 't-an', q.soal.map((s, i) => { const p = sel.length ? Math.round(sel.filter(x => x.jawab[i] === s.a).length / sel.length * 100) : null; return { no: i + 1 + '.', q: s.q, p: p == null ? 'belum ada jawaban' : p + '% benar', lebar: `width:${p || 0}%`, sulit: p != null && p < 50 } }));
        $('#csvq').onclick = () => unduh(`hasil-${q.judul}-${k.nama}.csv`.replace(/[^\w.-]+/g, '_'), csv([['Siswa', 'Status', 'Benar', 'Skor', 'Selesai'], ...R.map(r => [r.nama, r.ok ? 'selesai' : r.x ? 'sedang mengerjakan' : 'belum/tidak mengerjakan', r.benar, r.skor, r.waktu])]))
    } else {
        const x = J.find(y => y.s === u.id), ok = x && x.selesai;
        isi($('#hs'), { judul: q.judul, ringkas: `${k.mapel} · ${k.nama}` + (ok ? ` · ${benarQ(q, x)} dari ${q.soal.length} soal benar · selesai ${d(x.selesai)}` : ''), skor: ok ? String(x.skor) : '-', tuntas: ok ? tuntas(x.skor, k) : '', ketReview: !ok ? 'Anda belum mengerjakan kuis ini.' : tutup ? 'Pembahasan: bandingkan jawaban Anda dengan kuncinya.' : `Pembahasan dan kunci jawaban tampil setelah kuis ditutup pada ${d(q.tutup)}, agar tidak tersebar ke teman yang belum mengerjakan.` });
        daftar('#rv', 't-rv', ok && tutup ? q.soal.map((s, i) => ({ no: i + 1 + '.', q: s.q, benar: x.jawab[i] === s.a, jawab: x.jawab[i] == null ? 'tidak dijawab' : ABCD[x.jawab[i]] + '. ' + s.o[x.jawab[i]], kunci: ABCD[s.a] + '. ' + s.o[s.a] })) : [])
    }
    scrollTo(0, 0)
};

P.kuis = () => {
    tutupModal(); const u = me(), s = selK(), g = u.r === 'guru', now = new Date();
    // kuis yang waktunya habis saat siswa meninggalkan halaman ditutup otomatis dengan jawaban terakhir yang tersimpan
    if (!g) { let ub = 0; db.kuisJ.filter(j => j.s === u.id && !j.selesai).forEach(j => { const q = db.kuis.find(x => x.id === j.q); if (q && Date.now() >= batas(q, j)) { akhiri(q, j); ub = 1 } }); if (ub) save() }
    const aktifQ = !g && db.kuisJ.find(j => j.s === u.id && !j.selesai && j.q === sessionStorage.getItem('kq'));
    if (aktifQ) return kerja(db.kuis.find(x => x.id === aktifQ.q), aktifQ);
    tampil('daftar');
    const Q = db.kuis.filter(q => q.k === s.c).sort((a, b) => b.buka.localeCompare(a.buka)), k = db.classes.find(x => x.id === s.c);
    daftar('#rows', 't-kuis', Q.map(q => {
        const j = db.kuisJ.find(x => x.q === q.id && x.s === u.id), st = stQ(q, j, now), sel = db.kuisJ.filter(x => x.q === q.id && x.selesai).length;
        return { id: q.id, judul: q.judul, info: q.soal.length + ' soal' + (q.acak ? ' · urutan diacak' : ''), waktu: d(q.buka) + ' – ' + d(q.tutup), durasi: q.durasi + ' menit', guru: g, status: g ? `${sel}/${k.members.length} siswa` : st === 'selesai' && j ? [tag('selesai', 'dinilai'), ' ', tag('skor ' + j.skor)] : tag(st, TAGQ[st]), bisaMulai: !g && (st === 'tersedia' || st === 'sedang dikerjakan'), labelMulai: st === 'tersedia' ? 'Mulai' : 'Lanjutkan', bisaHasil: !g && st === 'selesai' }
    }));
    $$('[data-h]').forEach(b => b.onclick = () => hasil(db.kuis.find(x => x.id === b.dataset.h)));
    $$('[data-mulai]').forEach(b => b.onclick = async () => {
        const q = db.kuis.find(x => x.id === b.dataset.mulai); let j = db.kuisJ.find(x => x.q === q.id && x.s === u.id);
        if (!j) {
            if (!await tanya(`Mulai kuis "${q.judul}"? Anda punya ${q.durasi} menit sejak sekarang (paling lambat ${d(q.tutup)}). Waktu tetap berjalan walau halaman ditutup.`)) return;
            const urut = q.soal.map((_, i) => i); if (q.acak) for (let i = urut.length - 1; i > 0; i--) { const r = Math.floor(Math.random() * (i + 1));[urut[i], urut[r]] = [urut[r], urut[i]] }
            db.kuisJ.push(j = { id: uid('j'), q: q.id, s: u.id, mulai: new Date().toISOString(), selesai: null, jawab: q.soal.map(() => null), urut, skor: null }); save()
        }
        sessionStorage.setItem('kq', q.id); kerja(q, j)
    });
    if (!g) return;

    // ----- Guru: buat / ubah / hapus kuis -----
    const f = $('#f'), sl = $('#sl'), soalBaru = x => pola('t-soal', { grp: uid('g'), q: x ? x.q : '', ...Object.fromEntries([0, 1, 2, 3].flatMap(i => [['o' + i, x ? x.o[i] : ''], ['a' + i, !!x && x.a === i]])) });
    $('#tb').onclick = () => { bukaModal(f, 1); sl.replaceChildren(soalBaru()); $('#bk').value = dtl(new Date()); $('#tt').value = dtl(new Date(Date.now() + 7 * 864e5)) };
    $('#tsl').onclick = () => { sl.append(soalBaru()); $('[data-q]', sl.lastElementChild).focus() };
    sl.onclick = e => { const b = e.target.closest('[data-hs]'); if (!b) return; if ($$('.soal', sl).length > 1) b.closest('.soal').remove(); else flash('Kuis minimal punya satu soal.') };
    $$('[data-e]').forEach(b => b.onclick = () => {
        const q = db.kuis.find(x => x.id === b.dataset.e);
        if (db.kuisJ.some(x => x.q === q.id)) return flash('Kuis ini sudah mulai dikerjakan siswa, jadi soalnya tidak bisa diubah lagi. Buat kuis baru bila perlu.');
        bukaModal(f, 1); $('#id').value = q.id; $('#j').value = q.judul; $('#bk').value = q.buka; $('#tt').value = q.tutup; $('#dr').value = q.durasi; $('#ac').checked = !!q.acak; sl.replaceChildren(...q.soal.map(soalBaru))
    });
    $$('[data-d]').forEach(b => b.onclick = async () => { if (!await tanya('Hapus kuis ini? Jawaban dan skor siswa ikut terhapus. Tindakan ini tidak bisa dibatalkan.')) return; db.kuis = db.kuis.filter(x => x.id !== b.dataset.d); db.kuisJ = db.kuisJ.filter(x => x.q !== b.dataset.d); save(); P.kuis(); flash('Kuis dihapus.', 1) });
    f.onsubmit = e => {
        e.preventDefault(); if (!s.c) return; const id = $('#id').value;
        const soal = $$('.soal', sl).map(fs => ({ q: $('[data-q]', fs).value.trim(), o: $$('[data-o]', fs).map(i => i.value.trim()), a: ($('input[type=radio]:checked', fs) || {}).value }));
        const i = soal.findIndex(x => !x.q || x.o.some(o => !o) || x.a == null);
        if (i >= 0) { $$('.soal', sl)[i].scrollIntoView({ block: 'center' }); return flash(`Soal ${i + 1} belum lengkap: isi pertanyaan, keempat pilihan, dan tandai kunci jawabannya.`) }
        const o = { judul: $('#j').value.trim(), buka: $('#bk').value, tutup: $('#tt').value, durasi: Math.min(300, Math.max(1, +$('#dr').value || 30)), acak: $('#ac').checked, soal: soal.map(x => ({ ...x, a: +x.a })) };
        if (o.buka >= o.tutup) return flash('Waktu ditutup harus setelah waktu dibuka.');
        if (id) Object.assign(db.kuis.find(x => x.id === id), o);
        else { db.kuis.push({ id: uid('q'), k: s.c, ...o }); k.members.forEach(m => notify(m, `Kuis baru: ${o.judul} (dibuka ${d(o.buka)})`, 'kuis', s.c)) }
        save(); P.kuis(); flash(id ? 'Kuis diperbarui.' : `Kuis disimpan dengan ${soal.length} soal dan notifikasi dikirim ke siswa.`, 1)
    }
};
