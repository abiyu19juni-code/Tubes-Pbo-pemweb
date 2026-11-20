/* Halaman Penilaian: guru memberi nilai dan umpan balik. Tampilannya ada di penilaian.html */
/* 9 Penilaian */
P.penilaian = () => {
    const l = myK().map(k => k.id), ts = db.tugas.filter(t => l.includes(t.k)), sel = $('#ts'); let tid = sessionStorage.getItem('t'); if (!ts.find(t => t.id === tid)) tid = ts[0] && ts[0].id; const t = ts.find(x => x.id === tid), ks = db.kumpul.filter(k => k.t === tid);
    // Pemilih tugas dan batas nilai di kepala tabel
    sel.replaceChildren(...ts.map(x => new Option(x.judul, x.id, false, x.id === tid))); sel.hidden = !ts.length; $$('[data-kosong="ts"]').forEach(e => e.hidden = ts.length > 0); $('#mx').textContent = t ? t.max : 100;
    // Data tiap jawaban -> pola #t-nilai
    daftar('#rows', 't-nilai', ks.map(k => ({ id: k.id, siswa: nm(k.s), file: k.file, waktu: d(k.waktu), status: stat(k.st), max: t.max, nilai: k.nilai, fb: k.fb, labelNilai: 'Nilai untuk ' + nm(k.s), labelFb: 'Umpan balik untuk ' + nm(k.s) })));
    sel.onchange = e => { sessionStorage.setItem('t', e.target.value); P.penilaian() };
    $$('[data-o]').forEach(a => a.onclick = e => { e.preventDefault(); openF(a.dataset.o, a.dataset.fn) });
    // kolom nilai tidak bisa diisi di luar 0..nilai maksimal tugas: angka yang lewat langsung dikembalikan ke batasnya
    $$('[data-n]').forEach(i => i.oninput = () => { if (i.value !== '') i.value = Math.min(t.max, Math.max(0, Math.trunc(+i.value) || 0)) });
    $$('[data-s]').forEach(b => b.onclick = () => {
        const k = db.kumpul.find(x => x.id === b.dataset.s), v = $(`[data-n="${k.id}"]`).value;
        if (v === '' || v < 0 || v > t.max) return flash(`Nilai harus 0 sampai ${t.max}.`); k.nilai = +v; k.fb = $(`[data-f="${k.id}"]`).value; k.st = 'sudah dinilai';
        notify(k.s, `Nilai tugas "${t.judul}": ${k.nilai}`, 'riwayat'); db.users.filter(o => o.r === 'ortu' && o.anak.includes(k.s)).forEach(o => notify(o.id, `${nm(k.s)} mendapat nilai ${k.nilai} untuk "${t.judul}"`, 'riwayat')); save(); P.penilaian(); flash('Nilai disimpan dan notifikasi dikirim.', 1)
    })
};
