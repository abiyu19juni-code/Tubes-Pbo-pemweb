/* Halaman Penilaian: guru memberi nilai dan umpan balik (satu per satu atau sekaligus), membuka jawaban, dan berkomentar. Tampilannya ada di penilaian.html */
const drafPenilaian = new Map();
// Simpan nilai satu jawaban lalu kabari siswa dan orang tuanya
const beriNilai = (x, t, v, fb) => {
    const baru = x.nilai !== +v,
        fbBaru = !!fb && fb !== (x.fb || '');
    x.nilai = +v;
    x.fb = fb;
    x.st = 'sudah dinilai';
    if (baru) {
        notify(x.s, `Nilai tugas "${t.judul}": ${x.nilai}`, 'riwayat');
        ortuDari(x.s).forEach(o => notify(o.id, `${nm(x.s)} mendapat nilai ${x.nilai} untuk "${t.judul}"`, 'riwayat'));
    } else if (fbBaru) notify(x.s, `Umpan balik baru untuk tugas "${t.judul}"`, 'riwayat');
    return { nilai: baru, fb: !baru && fbBaru }; // fb hanya bila nilainya tetap: notifikasi nilai sudah mencakup umpan balik
};
P.penilaian = () => {
    const daftarMapel = mapelSaya(),
        ts = db.tugas.filter(t => daftarMapel.some(k => k.id === t.k)),
        sel = $('#ts'),
        kls = t => daftarMapel.find(k => k.id === t.k);
    let tid = sessionStorage.getItem('t');
    if (!ts.find(t => t.id === tid)) tid = ts[0] && ts[0].id;
    const t = ts.find(x => x.id === tid);
    // Pemilih tugas (dengan nama kelasnya, karena satu guru bisa punya tugas berjudul sama di beberapa rombel)
    sel.replaceChildren(
        ...ts.map(x => new Option(`${x.judul} · ${kls(x).mapel} ${kls(x).nama}`, x.id, false, x.id === tid))
    );
    sel.hidden = !ts.length;
    $$('[data-kosong="ts"]').forEach(e => (e.hidden = ts.length > 0));
    $$('[data-berisi="ts"]').forEach(e => (e.hidden = !ts.length));
    $('#mx').textContent = t ? t.max : 100;
    if (!t) {
        daftar('#rows', 't-nilai', []);
        $('#rk').textContent = '';
        $('#blmc').hidden = true;
        return;
    }
    const k = kls(t),
        ks = db.kumpul.filter(x => x.t === tid).sort((a, b) => nm(a.s).localeCompare(nm(b.s))),
        dn = ks.filter(x => x.nilai != null);
    $('#rk').textContent =
        `Tenggat ${d(t.tenggat)} · ${ks.length} dari ${k.members.length} siswa mengumpulkan · ${dn.length} sudah dinilai` +
        (dn.length ? ` · rata-rata ${rata(dn.map(n100))} (skala 100, KKM ${kkm(k)})` : '');
    // Data tiap jawaban -> pola #t-nilai
    daftar(
        '#rows',
        't-nilai',
        ks.map(x => ({
            id: x.id,
            siswa: nm(x.s),
            file: x.file,
            fileId: kunciBerkasJawaban(x),
            teks: x.teks,
            link: x.link,
            waktu: d(x.waktu),
            status: statK(x),
            max: t.max,
            nilai: x.nilai,
            fb: x.fb,
            kkm: x.nilai != null ? tuntas(n100(x), k) : '',
            nKom: 'Komentar' + ((x.kom || []).length ? ` (${x.kom.length})` : ''),
            labelNilai: 'Nilai untuk ' + nm(x.s),
            labelFb: 'Umpan balik untuk ' + nm(x.s)
        }))
    );
    // Siswa yang belum mengumpulkan
    const blm = k.members.filter(s => !ks.some(x => x.s === s));
    $('#blmc').hidden = !blm.length;
    $('#blmj').textContent =
        `Belum mengumpulkan (${blm.length})` + (new Date(t.tenggat) < new Date() ? ' · tenggat sudah lewat' : '');
    daftar(
        '#blm',
        't-blm',
        blm.map(s => ({ nama: nm(s) }))
    );
    $$('[data-o]').forEach(
        a =>
            (a.onclick = e => {
                e.preventDefault();
                openF(a.dataset.o, a.dataset.fn);
            })
    );
    $$('[data-km]').forEach(b => (b.onclick = () => komentar(b.dataset.km, P.penilaian)));
    // Simpan draf di halaman ini sementara guru berpindah tugas atau menyimpan baris lain.
    const inputNilai = id => $('[data-n="' + id + '"]'),
        inputFb = id => $('[data-f="' + id + '"]');
    const catatDraf = x => {
        const nilai = inputNilai(x.id).value,
            fb = inputFb(x.id).value;
        if (nilai === String(x.nilai ?? '') && fb === (x.fb || '')) drafPenilaian.delete(x.id);
        else drafPenilaian.set(x.id, { nilai, fb });
    };
    for (const x of ks) {
        const nilai = inputNilai(x.id),
            fb = inputFb(x.id),
            draf = drafPenilaian.get(x.id);
        if (draf) {
            nilai.value = draf.nilai;
            fb.value = draf.fb;
        }
        nilai.oninput = () => {
            if (nilai.value !== '') nilai.value = Math.min(t.max, Math.max(0, Math.trunc(+nilai.value) || 0));
            catatDraf(x);
        };
        fb.oninput = () => catatDraf(x);
    }
    sel.onchange = e => {
        ks.forEach(catatDraf);
        sessionStorage.setItem('t', e.target.value);
        P.penilaian();
    };
    $$('[data-s]').forEach(
        b =>
            (b.onclick = () => {
                const x = ks.find(y => y.id === b.dataset.s),
                    v = inputNilai(x.id).value;
                if (v === '') return flash(`Isi nilai 0 sampai ${t.max} untuk ${nm(x.s)}.`);
                ks.forEach(catatDraf);
                const ubah = beriNilai(x, t, v, inputFb(x.id).value.trim());
                save();
                drafPenilaian.delete(x.id);
                P.penilaian();
                flash(
                    ubah.nilai
                        ? `Nilai ${nm(x.s)} disimpan dan notifikasi dikirim.`
                        : ubah.fb
                          ? `Umpan balik untuk ${nm(x.s)} disimpan dan notifikasi dikirim.`
                          : `Penilaian ${nm(x.s)} disimpan.`,
                    1
                );
            })
    );
    // Simpan semua baris yang nilainya terisi dan berubah
    $('#sa').onclick = () => {
        const ub = ks.filter(x => {
            const v = inputNilai(x.id).value,
                fb = inputFb(x.id).value.trim();
            return v !== '' && (+v !== x.nilai || fb !== (x.fb || ''));
        });
        if (!ub.length) return flash('Tidak ada nilai baru atau perubahan untuk disimpan.');
        ks.forEach(catatDraf);
        let nNilai = 0,
            nFb = 0;
        for (const x of ub) {
            const ubah = beriNilai(x, t, inputNilai(x.id).value, inputFb(x.id).value.trim());
            nNilai += ubah.nilai;
            nFb += ubah.fb;
        }
        save();
        ub.forEach(x => drafPenilaian.delete(x.id));
        P.penilaian();
        const kabar = [nNilai && `${nNilai} nilai berubah`, nFb && `${nFb} umpan balik baru`]
            .filter(Boolean)
            .join(' dan ');
        flash(`Penilaian untuk ${ub.length} siswa disimpan.` + (kabar ? ` Notifikasi dikirim untuk ${kabar}.` : ''), 1);
    };
    // Unduh semua berkas jawaban, diberi nama siswa agar mudah diarsip
    $('#ua').onclick = async () => {
        let n = 0;
        for (const x of ks.filter(y => y.file)) {
            const b = await fget(kunciBerkasJawaban(x)).catch(() => null);
            if (!b) continue;
            const a = document.createElement('a');
            a.href = URL.createObjectURL(b);
            a.download = `${nm(x.s)} - ${x.file}`;
            a.click();
            n++;
            await new Promise(r => setTimeout(r, 300));
        }
        flash(n ? `${n} berkas jawaban diunduh.` : 'Belum ada berkas jawaban yang tersimpan di browser ini.', n > 0);
    };
};
