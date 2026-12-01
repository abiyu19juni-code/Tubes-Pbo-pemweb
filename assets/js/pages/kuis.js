/* Halaman Kuis (dibuka dari menu Tugas & Kuis): guru membuat soal pilihan ganda berbatas waktu dan melihat hasilnya.
   Siswa mengerjakan lewat layar penuh di core/kuis.js. Tampilannya ada di kuis.html */
const dtl = t => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 16); // Date -> nilai input datetime-local

// ----- Hasil kuis untuk guru: rekap tiap siswa dan analisis soal -----
const hasil = q => {
    tampil('hasil');
    const k = kelasQ(q),
        J = db.kuisJ.filter(x => x.q === q.id),
        tutup = new Date() > new Date(q.tutup),
        sel = J.filter(x => x.selesai),
        sk = sel.map(x => x.skor);
    isi($('#hs'), {
        judul: q.judul,
        ringkas:
            `${k.mapel} · ${k.nama} · ${sel.length} dari ${k.members.length} siswa selesai` +
            (sk.length
                ? ` · rata-rata ${rata(sk)} · tertinggi ${Math.max(...sk)} · terendah ${Math.min(...sk)} · ${sk.filter(x => x >= kkm(k)).length} tuntas`
                : '')
    });
    const R = k.members.map(s => {
        const x = J.find(y => y.s === s),
            ok = x && x.selesai;
        return {
            s,
            x,
            ok,
            nama: nm(s),
            status: ok
                ? tag('selesai', 'dinilai')
                : x
                  ? tag('sedang mengerjakan', 'terkumpul')
                  : tag(tutup ? 'tidak mengerjakan' : 'belum mengerjakan', tutup ? 'terlambat' : ''),
            benar: ok ? benarQ(q, x) + '/' + q.soal.length : '-',
            skor: ok ? String(x.skor) : '-',
            tuntas: ok ? tuntas(x.skor, k) : '',
            waktu: ok ? d(x.selesai) : '-'
        };
    });
    daftar('#hr', 't-hasil', R);
    daftar(
        '#an',
        't-an',
        q.soal.map((s, i) => {
            const p = sel.length ? Math.round((sel.filter(x => x.jawab[i] === s.a).length / sel.length) * 100) : null;
            return {
                no: i + 1 + '.',
                q: s.q,
                p: p == null ? 'belum ada jawaban' : p + '% benar',
                lebar: `width:${p || 0}%`,
                sulit: p != null && p < 50
            };
        })
    );
    $('#csvq').onclick = () =>
        unduh(
            `hasil-${q.judul}-${k.nama}.csv`.replace(/[^\w.-]+/g, '_'),
            csv([
                ['Siswa', 'Status', 'Benar', 'Skor', 'Selesai'],
                ...R.map(r => [
                    r.nama,
                    r.ok ? 'selesai' : r.x ? 'sedang mengerjakan' : 'belum/tidak mengerjakan',
                    r.benar,
                    r.skor,
                    r.waktu
                ])
            ])
        );
    scrollTo(0, 0);
};

P.kuis = () => {
    tutupModal();
    const u = me(),
        s = selK(),
        g = u.r === 'guru',
        now = new Date(),
        S = sessionStorage;
    if (!g) tutupBasi();
    tampil('daftar');
    const Q = db.kuis.filter(q => q.k === s.c).sort((a, b) => b.buka.localeCompare(a.buka)),
        k = db.classes.find(x => x.id === s.c);
    daftar(
        '#rows',
        't-kuis',
        Q.map(q => {
            const x = kuisSiswa(q, u, now),
                sel = db.kuisJ.filter(j => j.q === q.id && j.selesai).length;
            return {
                id: q.id,
                judul: q.judul,
                info: q.soal.length + ' soal' + (q.acak ? ' · urutan diacak' : ''),
                waktu: d(q.buka) + ' – ' + d(q.tutup),
                durasi: q.durasi + ' menit',
                guru: g,
                status: g ? `${sel}/${k.members.length} siswa` : x.status,
                bisaMulai: !g && x.bisaMulai,
                labelMulai: x.labelMulai,
                bisaHasil: !g && x.bisaHasil
            };
        })
    );
    $$('[data-mulai]').forEach(b => (b.onclick = () => kerjakanKuis(b.dataset.mulai, P.kuis)));
    $$('[data-h]').forEach(
        b => (b.onclick = () => (g ? hasil(db.kuis.find(x => x.id === b.dataset.h)) : hasilKuis(b.dataset.h, P.kuis)))
    );
    if (!g) return;

    // ----- Guru: buat / ubah / hapus kuis -----
    const f = $('#f'),
        sl = $('#sl'),
        soalBaru = x =>
            pola('t-soal', {
                grp: uid('g'),
                q: x ? x.q : '',
                ...Object.fromEntries(
                    [0, 1, 2, 3].flatMap(i => [
                        ['o' + i, x ? x.o[i] : ''],
                        ['a' + i, !!x && x.a === i]
                    ])
                )
            });
    const baru = () => {
        bukaModal(f, 1);
        sl.replaceChildren(soalBaru());
        $('#bk').value = dtl(new Date());
        $('#tt').value = dtl(new Date(Date.now() + 7 * 864e5));
    };
    const ubah = q => {
        if (db.kuisJ.some(x => x.q === q.id))
            return flash(
                'Kuis ini sudah mulai dikerjakan siswa, jadi soalnya tidak bisa diubah lagi. Buat kuis baru bila perlu.'
            );
        bukaModal(f, 1);
        $('#id').value = q.id;
        $('#j').value = q.judul;
        $('#bk').value = q.buka;
        $('#tt').value = q.tutup;
        $('#dr').value = q.durasi;
        $('#ac').checked = !!q.acak;
        sl.replaceChildren(...q.soal.map(soalBaru));
    };
    $('#tb').onclick = baru;
    $('#tsl').onclick = () => {
        sl.append(soalBaru());
        $('[data-q]', sl.lastElementChild).focus();
    };
    sl.onclick = e => {
        const b = e.target.closest('[data-hs]');
        if (!b) return;
        if ($$('.soal', sl).length > 1) b.closest('.soal').remove();
        else flash('Kuis minimal punya satu soal.');
    };
    $$('[data-e]').forEach(b => (b.onclick = () => ubah(db.kuis.find(x => x.id === b.dataset.e))));
    $$('[data-d]').forEach(
        b =>
            (b.onclick = async () => {
                if (
                    !(await tanya(
                        'Hapus kuis ini? Jawaban dan skor siswa ikut terhapus. Tindakan ini tidak bisa dibatalkan.'
                    ))
                )
                    return;
                db.kuis = db.kuis.filter(x => x.id !== b.dataset.d);
                db.kuisJ = db.kuisJ.filter(x => x.q !== b.dataset.d);
                save();
                P.kuis();
                flash('Kuis dihapus.', 1);
            })
    );
    f.onsubmit = e => {
        e.preventDefault();
        if (!s.c) return;
        const id = $('#id').value;
        const soal = $$('.soal', sl).map(fs => ({
            q: $('[data-q]', fs).value.trim(),
            o: $$('[data-o]', fs).map(i => i.value.trim()),
            a: ($('input[type=radio]:checked', fs) || {}).value
        }));
        const i = soal.findIndex(x => !x.q || x.o.some(o => !o) || x.a == null);
        if (i >= 0) {
            const baris = $$('.soal', sl)[i],
                kosong = soal[i].o.findIndex(o => !o);
            if (!soal[i].q) return sorotKolom($('[data-q]', baris), `Isi pertanyaan soal ${i + 1}.`);
            if (kosong >= 0)
                return sorotKolom($$('[data-o]', baris)[kosong], `Isi pilihan ${'ABCD'[kosong]} pada soal ${i + 1}.`);
            return sorotKolom($('input[type=radio]', baris), `Pilih kunci jawaban untuk soal ${i + 1}.`);
        }
        const o = {
            judul: $('#j').value.trim(),
            buka: $('#bk').value,
            tutup: $('#tt').value,
            durasi: Math.min(300, Math.max(1, +$('#dr').value || 30)),
            acak: $('#ac').checked,
            soal: soal.map(x => ({ ...x, a: +x.a }))
        };
        if (o.buka >= o.tutup) return sorotKolom($('#tt'), 'Waktu ditutup harus setelah waktu dibuka.');
        if (id)
            Object.assign(
                db.kuis.find(x => x.id === id),
                o
            );
        else {
            db.kuis.push({ id: uid('q'), k: s.c, ...o });
            k.members.forEach(m => notify(m, `Kuis baru: ${o.judul} (dibuka ${d(o.buka)})`, 'tugas', s.c));
        }
        save();
        P.kuis();
        flash(id ? 'Kuis diperbarui.' : `Kuis disimpan dengan ${soal.length} soal dan notifikasi dikirim ke siswa.`, 1);
    };
    // dibuka dari Tugas & Kuis: langsung buka form baru, form ubah, atau hasil kuis yang dipilih di sana
    const aksi = S.getItem('kqa'),
        qa = aksi && db.kuis.find(x => x.id === aksi.slice(2));
    S.removeItem('kqa');
    if (aksi === 'b:') baru();
    else if (qa && aksi[0] === 'h') hasil(qa);
    else if (qa && aksi[0] === 'e') ubah(qa);
};
