/* Halaman Kuis (dibuka dari menu Tugas & Kuis): guru membuat soal pilihan ganda berbatas waktu dan melihat hasilnya.
   Siswa mengerjakan lewat layar penuh di core/kuis.js. Tampilannya ada di kuis.html */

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

// Mode API: simpan kuis (tambah bila kuis kosong) lalu muat ulang; isi.buka/tutup sudah berupa waktu ISO
const simpanKuisApi = async (kuis, isi, pesan) => {
    const tombol = $('#kzf-simpan');
    if (tombol.disabled) return;
    tombol.disabled = true;
    const hasil = await api(
        kuis ? 'PUT' : 'POST',
        'kuis' + (kuis ? '/' + kuis.id : ''),
        kuis ? { ...isi, versi: kuis.versi } : isi
    );
    tombol.disabled = false;
    if (hasil.ok) return segarkanHalaman(pesan);
    if (hasil.status === 409 || hasil.status === 404) return segarkanHalaman(hasil.galat, 0);
    tampilkanGalat(hasil, { judul: '#j', buka: '#bk', tutup: '#tt', durasi: '#dr' });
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
        nilai = $('#tampilkan-nilai'),
        tinjauan = $('#izinkan-tinjauan'),
        sudahDikerjakan = q => db.kuisJ.some(x => x.q === q.id),
        aturMode = (q, terkunci = false) => {
            for (const bagian of ['#kzf-jadwal', '#kzf-soal']) {
                $(bagian).hidden = terkunci;
                $(bagian).disabled = terkunci;
            }
            const ket = $('#kzf-terkunci');
            ket.hidden = !terkunci;
            ket.textContent = terkunci
                ? `Soal dan jadwal “${q.judul}” dikunci karena siswa sudah mulai mengerjakan.`
                : '';
            $('#judul-form-kuis').textContent = terkunci ? 'Ubah pengaturan hasil' : q ? 'Ubah kuis' : 'Buat kuis';
            $('#kzf-simpan').textContent = terkunci ? 'Simpan pengaturan' : 'Simpan kuis';
        },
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
        aturMode();
        bukaModal(f, 1);
        sl.replaceChildren(soalBaru());
        $('#bk').value = waktuInputLokal(new Date());
        $('#tt').value = waktuInputLokal(Date.now() + 7 * 864e5);
    };
    const ubah = q => {
        const terkunci = sudahDikerjakan(q);
        aturMode(q, terkunci);
        bukaModal(f, 1);
        $('#id').value = q.id;
        nilai.checked = nilaiKuisTerlihat(q);
        tinjauan.checked = tinjauanKuisDiizinkan(q);
        if (terkunci) {
            nilai.focus();
            return;
        }
        $('#j').value = q.judul;
        $('#bk').value = waktuInputLokal(q.buka);
        $('#tt').value = waktuInputLokal(q.tutup);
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
                if (PAKAI_API) {
                    const kuis = Q.find(x => x.id === b.dataset.d),
                        hasil = await api('DELETE', 'kuis/' + kuis.id, { versi: kuis.versi });
                    if (hasil.ok || hasil.status === 404)
                        return segarkanHalaman(hasil.ok ? 'Kuis dihapus.' : hasil.galat, hasil.ok);
                    return hasil.status === 409 ? segarkanHalaman(hasil.galat, 0) : flash(hasil.galat);
                }
                db.kuis = db.kuis.filter(x => x.id !== b.dataset.d);
                db.kuisJ = db.kuisJ.filter(x => x.q !== b.dataset.d);
                if (!(await save())) return;
                P.kuis();
                flash('Kuis dihapus.', 1);
            })
    );
    f.onsubmit = async e => {
        e.preventDefault();
        if (!s.c) return;
        const id = $('#id').value,
            kuis = Q.find(q => q.id === id),
            pengaturan = { tampilkanNilai: nilai.checked, izinkanTinjauan: tinjauan.checked };
        if (id && !kuis) return;
        if (kuis && sudahDikerjakan(kuis)) {
            if (PAKAI_API) return simpanKuisApi(kuis, pengaturan, 'Pengaturan hasil kuis disimpan.');
            pastikanTerbaru();
            Object.assign(kuis, pengaturan);
            if (!(await save())) return;
            P.kuis();
            flash('Pengaturan hasil kuis disimpan.', 1);
            return;
        }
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
        // dua pilihan yang sama membuat soal punya dua jawaban benar (atau jebakan yang tidak adil)
        const kembar = soal.findIndex(x => new Set(x.o.map(o => o.toLowerCase())).size < x.o.length);
        if (kembar >= 0) {
            const opsi = soal[kembar].o.map(o => o.toLowerCase()),
                ke = opsi.findIndex((o, j) => opsi.indexOf(o) !== j);
            return sorotKolom(
                $$('[data-o]', $$('.soal', sl)[kembar])[ke],
                `Pilihan ${'ABCD'[ke]} pada soal ${kembar + 1} sama dengan pilihan ${'ABCD'[opsi.indexOf(opsi[ke])]}. Setiap pilihan harus berbeda.`
            );
        }
        const o = {
            judul: $('#j').value.trim(),
            buka: waktuDariInput($('#bk').value, kuis?.buka),
            tutup: waktuDariInput($('#tt').value, kuis?.tutup),
            durasi: Math.min(300, Math.max(1, +$('#dr').value || 30)),
            acak: $('#ac').checked,
            ...pengaturan,
            soal: soal.map(x => ({ ...x, a: +x.a }))
        };
        if (new Date(o.buka) >= new Date(o.tutup))
            return sorotKolom($('#tt'), 'Waktu ditutup harus setelah waktu dibuka.');
        if (PAKAI_API)
            return simpanKuisApi(
                kuis,
                { ...o, k: s.c, buka: new Date(o.buka).toISOString(), tutup: new Date(o.tutup).toISOString() },
                id ? 'Kuis diperbarui.' : `Kuis disimpan dengan ${soal.length} soal dan notifikasi dikirim ke siswa.`
            );
        pastikanTerbaru();
        if (kuis) Object.assign(kuis, o);
        else {
            db.kuis.push({ id: uid('q'), k: s.c, ...o });
            k.members.forEach(m => notify(m, `Kuis baru: ${o.judul} (dibuka ${d(o.buka)})`, 'tugas', s.c));
        }
        if (!(await save())) return;
        P.kuis();
        flash(id ? 'Kuis diperbarui.' : `Kuis disimpan dengan ${soal.length} soal dan notifikasi dikirim ke siswa.`, 1);
    };
    // dibuka dari Tugas & Kuis: langsung buka form baru, form ubah, atau hasil kuis yang dipilih di sana
    const aksi = S.getItem('kqa'),
        qa = aksi && Q.find(x => x.id === aksi.slice(2));
    S.removeItem('kqa');
    if (aksi === 'b:') baru();
    else if (qa && aksi[0] === 'h') hasil(qa);
    else if (qa && aksi[0] === 'e') ubah(qa);
};
