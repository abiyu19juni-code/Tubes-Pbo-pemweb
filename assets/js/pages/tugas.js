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
            const filterJenis = S.getItem('tf');
            if (filterJenis && filterJenis !== (db.kuis.includes(target) ? 'kuis' : 'tugas')) S.removeItem('tf');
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
    const pilihJenis = $('#fk'),
        pilihStatus = $('#fst');
    pilihJenis.value = S.getItem('tf') || '';
    if (pilihStatus) pilihStatus.value = S.getItem('ts2') || '';
    pilihJenis.onchange = () => {
        S.setItem('tf', pilihJenis.value);
        P.tugas();
    };
    if (pilihStatus)
        pilihStatus.onchange = () => {
            S.setItem('ts2', pilihStatus.value);
            P.tugas();
        };
    const cariKelas = id => db.classes.find(k => k.id === id) || { members: [], mapel: '-' },
        idMapelTampil = s.c ? [s.c] : daftarMapel.map(k => k.id),
        semua = !g && !s.c;
    const jenis = j => !pilihJenis.value || pilihJenis.value === j;
    // ----- materi (guru; siswa tetap memakai menu Materi) -----
    const M = (g && jenis('materi') ? db.materi.filter(m => idMapelTampil.includes(m.k)) : []).map(m => ({
        tpl: 't-mt',
        urut: '',
        id: m.id,
        fileId: idBerkas(m),
        judul: m.judul,
        src: m.src,
        tautan: m.jenis === 'tautan',
        info: m.jenis === 'tautan' ? 'Tautan video' : 'Berkas · ' + m.src,
        status: `${m.done.length}/${cariKelas(m.k).members.length} siswa selesai`
    }));
    // ----- tugas -----
    const T = (!jenis('tugas') ? [] : db.tugas.filter(t => idMapelTampil.includes(t.k))).map(t => {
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
            fileId: idBerkas(t),
            mapel: semua ? mp(cariKelas(t.k).mapel) : '',
            tenggat: d(t.tenggat),
            status: g
                ? `${t.jumlahJawaban ?? db.kumpul.filter(k => k.t === t.id).length}/${cariKelas(t.k).members.length} siswa`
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
    const Q = (!jenis('kuis') ? [] : db.kuis.filter(q => idMapelTampil.includes(q.k))).map(q => {
        const x = kuisSiswa(q, u, now);
        return {
            tpl: 't-kq',
            urut: q.tutup,
            selesai: x.st === 'selesai' || x.st === 'terlewat',
            id: q.id,
            judul: q.judul,
            mapel: semua ? mp(cariKelas(q.k).mapel) : '',
            info: `${q.soal.length} soal · ${q.durasi} menit · dibuka ${d(q.buka)}`,
            tenggat: 'Ditutup ' + d(q.tutup),
            status: g
                ? `${db.kuisJ.filter(j => j.q === q.id && j.selesai).length}/${cariKelas(q.k).members.length} siswa`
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
        .filter(r => g || !pilihStatus.value || (pilihStatus.value === 'selesai') === r.selesai)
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
        const formMateri = $('#fm'),
            aturJenisMateri = () => {
                const b = $('#mjn').value === 'berkas';
                $('#mdz').hidden = !b;
                $('#murw').hidden = b;
            };
        dzBind($('#mdz'));
        $('#mjn').onchange = aturJenisMateri;
        formMateri.onreset = () => setTimeout(aturJenisMateri);
        $('#bm').onclick = () => {
            bukaModal(formMateri, 1);
            aturJenisMateri();
        };
        $$('[data-me]').forEach(
            b =>
                (b.onclick = () => {
                    const m = db.materi.find(x => x.id === b.dataset.me);
                    bukaModal(formMateri, 1);
                    $('#mid').value = m.id;
                    $('#mj').value = m.judul;
                    $('#mjn').value = m.jenis;
                    $('#mur').value = m.jenis === 'tautan' ? m.src : '';
                    $('#mdz').dataset.lama = m.jenis === 'berkas' ? m.src : '';
                    aturJenisMateri();
                })
        );
        $$('[data-md]').forEach(
            b =>
                (b.onclick = async () => {
                    if (!(await tanya('Hapus materi ini? Progres belajar siswa untuk materi ini ikut hilang.'))) return;
                    if (PAKAI_API) return hapusMateriApi(b.dataset.md);
                    const materi = db.materi.find(x => x.id === b.dataset.md);
                    db.materi = db.materi.filter(x => x.id !== b.dataset.md);
                    if (!(await save())) return;
                    if (materi?.jenis === 'berkas') fdel(idBerkas(materi));
                    P.tugas();
                    flash('Materi dihapus.', 1);
                })
        );
        formMateri.onsubmit = async e => {
            e.preventDefault();
            if (!s.c) return;
            const id = $('#mid').value,
                materiLama = id && db.materi.find(x => x.id === id),
                t = $('#mjn').value,
                f = $('#mfl').files[0];
            let src;
            if (t === 'berkas') {
                if (f) {
                    const pesan = masalahBerkas(f);
                    if (pesan) return sorotKolom($('#mfl'), pesan);
                    src = f.name;
                } else if (materiLama && materiLama.jenis === 'berkas') src = materiLama.src;
                else return sorotKolom($('#mfl'), 'Pilih berkas materi.');
            } else {
                src = lengkapiTautan($('#mur').value);
                if (!/^https?:\/\//i.test(src))
                    return sorotKolom($('#mur'), 'Masukkan tautan yang diawali http:// atau https://.');
            }
            if (PAKAI_API)
                return simpanMateriApi(
                    { id: materiLama?.id, k: s.c, judul: $('#mj').value.trim(), jenis: t, src, f },
                    $('button:not([type="button"])', formMateri),
                    { judul: '#mj', jenis: '#mjn', tautan: '#mur', berkas: '#mfl' }
                );
            const idMateri = materiLama ? materiLama.id : uid('m'),
                fileLama = materiLama?.jenis === 'berkas' ? idBerkas(materiLama) : null,
                fileBaru = f && t === 'berkas' ? uid('b') : null,
                ruang = db.ruangBerkas,
                o = {
                    judul: $('#mj').value.trim(),
                    jenis: t,
                    src,
                    fileId: t === 'berkas' ? fileBaru || fileLama : null
                };
            const simpan = $('button:not([type="button"])', formMateri);
            if (simpan.disabled) return;
            pastikanTerbaru(); // sebelum berkas lama di IndexedDB ditimpa
            simpan.disabled = true;
            try {
                if (fileBaru) await fput(fileBaru, f, ruang);
            } catch {
                return flash('Berkas materi gagal disimpan. Coba unggah lagi.');
            } finally {
                simpan.disabled = false;
            }
            if (materiLama) Object.assign(materiLama, o);
            else {
                db.materi.push({ id: idMateri, k: s.c, done: [], ...o });
                cariKelas(s.c).members.forEach(m => notify(m, 'Materi baru: ' + o.judul, 'materi', s.c));
            }
            if (!(await save({ batalkan: fileBaru ? () => fdel(fileBaru, ruang) : undefined }))) return;
            if (fileLama && fileLama !== o.fileId) fdel(fileLama, ruang);
            P.tugas();
            flash(materiLama ? 'Materi diperbarui.' : 'Materi ditambahkan dan siswa diberi notifikasi.', 1);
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
        $('#f').onsubmit = async e => {
            e.preventDefault();
            if (!s.c) return;
            const id = $('#id').value,
                tugas = db.tugas.find(t => t.id === id),
                f = $('#tf').files[0],
                o = {
                    judul: $('#j').value,
                    desk: $('#ds').value,
                    tenggat: waktuDariInput($('#tg').value, tugas?.tenggat),
                    max: +$('#mx').value
                };
            if (id && !tugas) return flash('Tugas ini tidak ditemukan. Muat ulang halaman lalu coba lagi.');
            // Tenggat baru (atau yang diubah) harus di masa depan; tugas lama yang tenggatnya tidak diubah tetap bisa disunting
            if (new Date(o.tenggat) <= new Date() && tugas?.tenggat !== o.tenggat)
                return sorotKolom($('#tg'), 'Tenggat harus setelah waktu sekarang.');
            // nilai yang sudah diberikan tidak boleh melebihi nilai maksimal baru (rapor memakai nilai/max × 100)
            const nilaiTertinggi = Math.max(
                0,
                ...db.kumpul.filter(x => id && x.t === id && x.nilai != null).map(x => x.nilai)
            );
            if (o.max < nilaiTertinggi)
                return sorotKolom(
                    $('#mx'),
                    `Nilai maksimal tidak boleh di bawah ${nilaiTertinggi}, nilai tertinggi yang sudah diberikan untuk tugas ini.`
                );
            if (f) {
                if (!berkasValid(f))
                    return sorotKolom($('#tf'), 'Format atau ukuran lampiran tidak valid (' + FMT.teks + ').');
                o.file = f.name;
            }
            if (PAKAI_API) {
                const tombol = $('button:not([type="button"])', e.currentTarget);
                if (tombol.disabled) return;
                const isi = new FormData();
                for (const [kunci, nilai] of Object.entries({ ...o, tenggat: new Date(o.tenggat).toISOString() }))
                    if (kunci !== 'file') isi.append(kunci, nilai);
                if (f) isi.append('lampiran', f);
                if (tugas) {
                    isi.append('versi', tugas.versi);
                    isi.append('_method', 'PUT');
                } else isi.append('k', s.c);
                tombol.disabled = true;
                const hasil = await api('POST', 'tugas' + (tugas ? '/' + id : ''), isi);
                tombol.disabled = false;
                if (hasil.status === 409) return segarkanHalaman(hasil.galat, 0);
                if (!hasil.ok)
                    return tampilkanGalat(hasil, {
                        judul: '#j',
                        desk: '#ds',
                        tenggat: '#tg',
                        max: '#mx',
                        lampiran: '#tf'
                    });
                return segarkanHalaman('Tugas disimpan' + (id ? '.' : ' dan notifikasi dikirim ke siswa.'));
            }
            pastikanTerbaru();
            const tombol = $('button:not([type="button"])', e.currentTarget),
                idTugas = id || uid('t'),
                fileLama = tugas?.file ? idBerkas(tugas) : null,
                fileBaru = f ? uid('b') : null,
                ruang = db.ruangBerkas;
            if (tombol.disabled) return;
            tombol.disabled = true;
            try {
                if (fileBaru) {
                    try {
                        await fput(fileBaru, f, ruang);
                    } catch {
                        return flash('Lampiran gagal disimpan, jadi tugas belum disimpan. Coba lagi.');
                    }
                    o.fileId = fileBaru;
                }
                if (tugas) Object.assign(tugas, o);
                else {
                    db.tugas.push({ id: idTugas, k: s.c, ...o });
                    db.classes
                        .find(k => k.id === s.c)
                        .members.forEach(m => notify(m, 'Tugas baru: ' + o.judul, 'tugas', s.c));
                }
                if (!(await save({ batalkan: fileBaru ? () => fdel(fileBaru, ruang) : undefined }))) return;
                if (fileBaru && fileLama) fdel(fileLama, ruang);
                P.tugas();
                flash('Tugas disimpan' + (id ? '.' : ' dan notifikasi dikirim ke siswa.'), 1);
            } finally {
                tombol.disabled = false;
            }
        };
        $$('[data-e]').forEach(
            b =>
                (b.onclick = () => {
                    const t = db.tugas.find(x => x.id === b.dataset.e);
                    bukaModal($('#f'), 1);
                    $('#id').value = t.id;
                    $('#j').value = t.judul;
                    $('#ds').value = t.desk;
                    $('#tg').value = waktuInputLokal(t.tenggat);
                    $('#mx').value = t.max;
                    $('#tz').dataset.lama = t.file || '';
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
                    const i = b.dataset.d;
                    if (PAKAI_API) {
                        const hasil = await api('DELETE', 'tugas/' + i);
                        return hasil.ok || hasil.status === 404
                            ? segarkanHalaman(hasil.ok ? 'Tugas dihapus.' : hasil.galat, hasil.ok)
                            : flash(hasil.galat);
                    }
                    const tugas = db.tugas.find(t => t.id === i),
                        berkas = db.kumpul.filter(k => k.t === i && k.file).map(idBerkas);
                    db.tugas = db.tugas.filter(t => t.id !== i);
                    db.kumpul = db.kumpul.filter(k => k.t !== i);
                    if (!(await save())) return;
                    if (tugas?.file) fdel(idBerkas(tugas));
                    berkas.forEach(id => fdel(id));
                    P.tugas();
                })
        );
    }
    // Mode API: server menghitung status terlambat dan menolak kumpul ulang setelah tenggat atau setelah dinilai
    const kirimJawaban = async (t, lama, { f, teks, link }, kirim) => {
        if (kirim.disabled) return;
        const isi = new FormData();
        isi.append('_method', 'PUT');
        if (teks) isi.append('teks', teks);
        if (link) isi.append('tautan', link);
        if (f) isi.append('berkas', f);
        if (lama) isi.append('versi', lama.versi);
        kirim.disabled = true;
        const hasil = await api('POST', `tugas/${t.id}/jawaban`, isi);
        kirim.disabled = false;
        if (hasil.status === 409) return segarkanHalaman(hasil.galat, 0);
        if (!hasil.ok) return tampilkanGalat(hasil, { teks: '#jt', tautan: '#jl', berkas: '#fl' });
        await segarkanHalaman(
            hasil.data.jawaban.st === 'terlambat'
                ? `Jawaban “${t.judul}” terkumpul setelah tenggat.`
                : `Jawaban “${t.judul}” berhasil dikumpulkan.`
        );
        $$('#rows [data-item]')
            .find(row => row.dataset.item === t.id)
            ?.focus();
    };
    // Siswa: tombol Kumpulkan menampilkan form unggah jawaban (#uf) untuk tugas itu
    $$('[data-u]').forEach(
        b =>
            (b.onclick = () => {
                const t = db.tugas.find(x => x.id === b.dataset.u),
                    formJawaban = $('#uf'),
                    lama = db.kumpul.find(k => k.t === t.id && k.s === u.id);
                const alasan = alasanKunciJawaban(t, lama);
                if (alasan) return flash(alasan);
                formJawaban.reset();
                $('#dz').dataset.lama = lama && lama.file ? 'Berkas sebelumnya: ' + lama.file : '';
                $('#jt').value = lama ? lama.teks || '' : '';
                $('#jl').value = lama ? lama.link || '' : '';
                $('#ufj').textContent = (lama ? 'Kumpulkan ulang: ' : 'Kumpulkan: ') + t.judul;
                formJawaban.hidden = false;
                dzBind($('#dz'));
                formJawaban.scrollIntoView({ block: 'nearest' });
                $('#jt').focus();
                $('#ufx').onclick = () => (formJawaban.hidden = true);
                formJawaban.onsubmit = async e => {
                    e.preventDefault();
                    pastikanTerbaru(); // "lama" dibaca saat formulir dibuka; guru bisa sudah menilainya dari tab lain
                    const now = new Date(),
                        alasan = alasanKunciJawaban(t, lama, now.getTime());
                    if (alasan) return flash(alasan);
                    const f = $('#fl').files[0],
                        teks = $('#jt').value.trim(),
                        link = lengkapiTautan($('#jl').value);
                    if (f && !berkasValid(f))
                        return sorotKolom($('#fl'), 'Format atau ukuran berkas tidak valid (' + FMT.teks + ').');
                    if (link && !/^https?:\/\//i.test(link))
                        return sorotKolom($('#jl'), 'Tautan harus diawali http:// atau https://.');
                    // berkas lama dipertahankan bila mengumpulkan ulang tanpa memilih berkas baru
                    if (!f && !teks && !link && !(lama && lama.file))
                        return sorotKolom($('#jt'), 'Isi minimal salah satu: berkas, jawaban tertulis, atau tautan.');
                    if (PAKAI_API)
                        return kirimJawaban(t, lama, { f, teks, link }, $('button[type="submit"]', formJawaban));
                    const fileLama = lama?.file ? idBerkas(lama) : null,
                        fileId = f ? uid('b') : fileLama,
                        ruang = db.ruangBerkas;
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
                        // dicatat sekali saat dikumpulkan; tidak berubah walau tenggat diubah atau jawaban dinilai
                        terlambat: now > new Date(t.tenggat),
                        st: now > new Date(t.tenggat) ? 'terlambat' : 'terkumpul',
                        nilai: null,
                        fb: ''
                    };
                    const kirim = $('button[type="submit"]', formJawaban);
                    if (kirim.disabled) return;
                    kirim.disabled = true;
                    // Tulis berkas baru dengan kunci terpisah hingga perubahan jawaban berhasil disimpan.
                    try {
                        if (f) await fput(fileId, f, ruang);
                    } catch {
                        return flash('Berkas jawaban gagal disimpan. Coba unggah lagi.');
                    } finally {
                        kirim.disabled = false;
                    }
                    const i = lama ? db.kumpul.indexOf(lama) : db.kumpul.length;
                    db.kumpul[i] = o;
                    if (!(await save({ batalkan: f ? () => fdel(fileId, ruang) : undefined }))) return;
                    if (f && fileLama) fdel(fileLama, ruang);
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
