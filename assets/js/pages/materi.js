/* Halaman Materi: unggah berkas atau tautan video (guru), buka dan tandai selesai (siswa). Tampilannya ada di materi.html */
/* 3-4 Materi */
P.materi = () => {
    tutupModal();
    const u = me(),
        s = selK(),
        g = u.r === 'guru',
        ms = db.materi.filter(m => m.k === s.c);
    // Data tiap baris tabel -> pola #t-materi
    daftar(
        '#rows',
        't-materi',
        ms.map(m => {
            const sd = m.done.includes(u.id),
                kunci = !sd && !(m.lihat || []).includes(u.id);
            return {
                id: m.id,
                fileId: idBerkas(m),
                judul: m.judul,
                jenis: m.jenis,
                src: m.src,
                tautan: m.jenis === 'tautan',
                guru: g,
                selesai: `${m.done.length}/${(db.classes.find(k => k.id === m.k) || { members: [] }).members.length} siswa`,
                sudah: sd,
                kunci,
                tip: kunci ? 'Buka materinya dulu, baru bisa ditandai selesai' : null,
                // alasan tombol terkunci ditulis di tombolnya, karena tooltip tidak muncul di HP
                labelSelesai: sd ? 'Selesai (batalkan)' : kunci ? 'Buka materi dulu' : 'Tandai selesai'
            };
        })
    );
    // Form materi: hanya kolom yang sesuai jenis yang tampil (berkas -> area unggah, tautan -> kolom URL)
    const tg = () => {
        const b = $('#jn').value === 'berkas';
        $('#dz').hidden = !b;
        $('#urw').hidden = b;
    };
    if (g) {
        dzBind($('#dz'));
        $('#jn').onchange = tg;
        $('#f').onreset = () => setTimeout(tg);
        tg();
        $('#f').onsubmit = async e => {
            e.preventDefault();
            if (!s.c) return;
            const id = $('#id').value,
                old = id && db.materi.find(x => x.id === id),
                t = $('#jn').value,
                f = $('#fl').files[0];
            let src;
            if (t === 'berkas') {
                if (f) {
                    const pesan = masalahBerkas(f);
                    if (pesan) return sorotKolom($('#fl'), pesan);
                    src = f.name;
                } else if (old && old.jenis === 'berkas') src = old.src;
                else return sorotKolom($('#fl'), 'Pilih berkas materi.');
            } else {
                src = lengkapiTautan($('#ur').value);
                if (!/^https?:\/\//i.test(src))
                    return sorotKolom($('#ur'), 'Masukkan tautan yang diawali http:// atau https://.');
            }
            if (PAKAI_API)
                return simpanMateriApi(
                    { id: old?.id, k: s.c, judul: $('#j').value.trim(), jenis: t, src, f },
                    $('button:not([type="button"])', e.currentTarget),
                    { judul: '#j', jenis: '#jn', tautan: '#ur', berkas: '#fl' }
                );
            const mid = old ? old.id : uid('m'),
                fileLama = old?.jenis === 'berkas' ? idBerkas(old) : null,
                fileBaru = f && t === 'berkas' ? uid('b') : null,
                ruang = db.ruangBerkas,
                o = {
                    judul: $('#j').value.trim(),
                    jenis: t,
                    src,
                    fileId: t === 'berkas' ? fileBaru || fileLama : null
                },
                simpan = $('button:not([type="button"])', e.currentTarget);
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
            if (old) Object.assign(old, o);
            else {
                db.materi.push({ id: mid, k: s.c, done: [], ...o });
                // M3: sama seperti tambah materi dari halaman Tugas
                (db.classes.find(k => k.id === s.c)?.members || []).forEach(m =>
                    notify(m, 'Materi baru: ' + o.judul, 'materi', s.c)
                );
            }
            if (!(await save({ batalkan: fileBaru ? () => fdel(fileBaru, ruang) : undefined }))) return;
            if (fileLama && fileLama !== o.fileId) fdel(fileLama, ruang);
            P.materi();
            flash(old ? 'Materi diperbarui.' : 'Materi ditambahkan dan siswa diberi notifikasi.', 1);
        };
        $$('[data-e]').forEach(
            b =>
                (b.onclick = () => {
                    const m = db.materi.find(x => x.id === b.dataset.e);
                    bukaModal($('#f'), 1);
                    $('#id').value = m.id;
                    $('#j').value = m.judul;
                    $('#jn').value = m.jenis;
                    $('#ur').value = m.jenis === 'tautan' ? m.src : '';
                    $('#dz').dataset.lama = m.jenis === 'berkas' ? m.src : '';
                    tg();
                })
        );
        $$('[data-d]').forEach(
            b =>
                (b.onclick = async () => {
                    if (!(await tanya('Hapus materi ini? Progres belajar siswa untuk materi ini ikut hilang.'))) return;
                    if (PAKAI_API) return hapusMateriApi(b.dataset.d);
                    const materi = db.materi.find(x => x.id === b.dataset.d);
                    db.materi = db.materi.filter(x => x.id !== b.dataset.d);
                    if (!(await save())) return;
                    if (materi?.jenis === 'berkas') fdel(idBerkas(materi));
                    P.materi();
                    flash('Materi dihapus.', 1);
                })
        );
    }
    $$('[data-o]').forEach(
        a =>
            (a.onclick = e => {
                e.preventDefault();
                openF(a.dataset.o, a.dataset.fn);
            })
    );
    $$('[data-lihat]').forEach(a => a.addEventListener('click', () => lihatM(a.dataset.lihat, P.materi)));
    $$('[data-t]').forEach(
        b =>
            (b.onclick = async () => {
                if (!(await tandaiMateri(db.materi.find(x => x.id === b.dataset.t)))) return;
                P.materi();
            })
    );
};
