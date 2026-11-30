/* Halaman Presensi: guru mengisi kehadiran tiap pertemuan; siswa dan orang tua melihat riwayatnya. Tampilannya ada di presensi.html
   Data: db.presensi = { id, k, tgl: 'YYYY-MM-DD', topik, data: { idSiswa: 'H'|'S'|'I'|'A' }, ket: { idSiswa: 'keterangan' } } */
const PS = { H: ['hadir', 'dinilai'], S: ['sakit', 'terkumpul'], I: ['izin', 'terlambat-soft'], A: ['alpa', 'terlambat'] };
const tglIni = () => new Date().toLocaleDateString('sv');// YYYY-MM-DD menurut jam lokal
const tglP = t => new Date(t + 'T00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const hitungP = (L, s) => { const c = { H: 0, S: 0, I: 0, A: 0 }; L.forEach(p => { const v = s ? p.data[s] : null; if (v) c[v]++; else if (!s) Object.values(p.data).forEach(x => c[x]++) }); return c };
const persenP = c => { const t = c.H + c.S + c.I + c.A; return t ? Math.round(c.H / t * 100) : null };
const kartuP = c => { const p = persenP(c); return [{ n: p == null ? '-' : p + '%', label: 'Kehadiran' }, { n: c.H, label: 'Hadir' }, { n: c.S, label: 'Sakit' }, { n: c.I, label: 'Izin' }, { n: c.A, label: 'Alpa (tanpa keterangan)' }] };
P.presensi = () => {
    const u = me(), g = u.r === 'guru'; let sid = u.id, l = myK();
    // orang tua: pilih anak (bila lebih dari satu), lalu kelas anak itu
    if (u.r === 'ortu') {
        const A = u.anak || [], e = $('#ak'); sid = sessionStorage.getItem('pa'); if (!A.includes(sid)) sid = A[0];
        e.replaceChildren(...A.map(a => new Option(nm(a), a, false, a === sid))); e.hidden = A.length < 2; e.onchange = () => { sessionStorage.setItem('pa', e.value); P.presensi() };
        l = l.filter(k => k.members.includes(sid))
    }
    isi($('#c'), { ket: g ? 'Catat kehadiran siswa tiap pertemuan. Rekapnya masuk ke rapor semester.' : u.r === 'ortu' ? `Kehadiran ${nm(sid)} di tiap mata pelajaran semester ini.` : 'Kehadiran Anda di tiap mata pelajaran semester ini.' });
    const s = selK(l), k = db.classes.find(x => x.id === s.c); if (!k) return;
    const L = db.presensi.filter(p => p.k === k.id).sort((a, b) => b.tgl.localeCompare(a.tgl));

    if (!g) {
        // ringkasan semua mapel semester ini, lalu riwayat di kelas terpilih
        const semua = db.presensi.filter(p => l.some(x => x.id === p.k));
        daftar('#sum', 't-sum', kartuP(hitungP(semua, sid)));
        daftar('#ps', 't-ps', L.filter(p => p.data[sid]).map(p => ({ tanggal: tglP(p.tgl), topik: p.topik || '-', status: tag(PS[p.data[sid]][0], PS[p.data[sid]][1]), ket: (p.ket || {})[sid] || '-' })));
        return
    }

    // ----- Guru -----
    if (P.presensi.k !== k.id) { P.presensi.k = k.id; P.presensi.tgl = null }// ganti kelas = mulai dari hari ini
    const tgl = P.presensi.tgl || tglIni(), cur = L.find(p => p.tgl === tgl);
    daftar('#sum', 't-sum', kartuP(hitungP(L)).map((x, i) => i ? x : { ...x, label: 'Kehadiran kelas' }));
    $('#tg').value = tgl; $('#tg').max = tglIni(); $('#tp').value = cur ? cur.topik || '' : ''; $('#bt').hidden = !P.presensi.tgl;
    $('#pfj').textContent = cur ? 'Ubah presensi ' + tglP(tgl) : 'Isi presensi ' + tglP(tgl);
    daftar('#pl', 't-pl', k.members.map(m => { const v = cur && cur.data[m] || 'H'; return { id: m, nama: nm(m), grp: 'p' + m, H: v === 'H', S: v === 'S', I: v === 'I', A: v === 'A', ket: cur && cur.ket && cur.ket[m] || '', label: 'Kehadiran ' + nm(m), labelKet: 'Keterangan untuk ' + nm(m) } }));
    // memilih tanggal lain memuat presensi tanggal itu bila sudah ada
    $('#tg').onchange = () => { if ($('#tg').value) { P.presensi.tgl = $('#tg').value; P.presensi() } };
    $('#bt').onclick = () => { P.presensi.tgl = null; P.presensi() };
    $('#pf').onsubmit = e => {
        e.preventDefault(); const t = $('#tg').value; if (t > tglIni()) return flash('Tanggal presensi tidak boleh di masa depan.');
        const data = {}, ket = {}; k.members.forEach(m => { data[m] = ($(`input[name="p${m}"]:checked`) || {}).value || 'H'; const v = $(`[data-ket="${m}"]`).value.trim(); if (v) ket[m] = v });
        let p = L.find(x => x.tgl === t); const lama = p ? { ...p.data } : {};
        if (p) Object.assign(p, { topik: $('#tp').value.trim(), data, ket }); else db.presensi.push(p = { id: uid('ps'), k: k.id, tgl: t, topik: $('#tp').value.trim(), data, ket });
        // orang tua langsung dikabari bila anaknya alpa (sekali per pertemuan)
        k.members.filter(m => data[m] === 'A' && lama[m] !== 'A').forEach(m => ortuDari(m).forEach(o => notify(o.id, `${nm(m)} tercatat alpa (tidak hadir tanpa keterangan) di ${k.mapel}, ${tglP(t)}`, 'presensi', k.id)));
        const c = hitungP([p]); P.presensi.tgl = null; save(); P.presensi(); flash(`Presensi ${tglP(t)} disimpan: hadir ${c.H}, sakit ${c.S}, izin ${c.I}, alpa ${c.A}.`, 1)
    };
    daftar('#pr', 't-pr', L.map(p => ({ id: p.id, tanggal: tglP(p.tgl), topik: p.topik || '-', ...hitungP([p]) })));
    $$('[data-e]', $('#pr')).forEach(b => b.onclick = () => { P.presensi.tgl = L.find(p => p.id === b.dataset.e).tgl; P.presensi(); $('#pf').scrollIntoView({ block: 'start' }) });
    $$('[data-d]', $('#pr')).forEach(b => b.onclick = async () => { if (!await tanya('Hapus presensi pertemuan ini?')) return; db.presensi = db.presensi.filter(p => p.id !== b.dataset.d); save(); P.presensi(); flash('Presensi dihapus.', 1) });
    // rekap per siswa + tautan WhatsApp ke orang tua yang nomornya sudah diisi admin
    const R = k.members.map(m => {
        const c = hitungP(L, m), p = persenP(c), o = ortuDari(m).find(x => x.hp);
        return { m, c, nama: nm(m), ...c, persen: p == null ? '-' : tag(p + '%', p < 80 || c.A ? 'terlambat' : 'dinilai'), wa: o && wa(o.hp, `Yth. ${o.n}, kami sampaikan rekap kehadiran ${nm(m)} pada ${k.mapel} (${k.nama}) semester ini: hadir ${c.H}, sakit ${c.S}, izin ${c.I}, alpa ${c.A}. Terima kasih. - ${u.n}`), labelWa: 'Kirim rekap kehadiran ' + nm(m) + ' ke orang tua lewat WhatsApp', tanpaWa: ortuDari(m).length ? 'nomor HP belum diisi' : 'belum terhubung' }
    });
    daftar('#rk', 't-rk', R);
    $('#csvp').onclick = e => { e.preventDefault(); unduh(`presensi-${k.nama}-${k.mapel}.csv`.replace(/[^\w.-]+/g, '_'), csv([['Siswa', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Kehadiran'], ...R.map(r => [r.nama, r.c.H, r.c.S, r.c.I, r.c.A, (persenP(r.c) ?? '-') + '%'])])) }
};
