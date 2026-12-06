/* Halaman Pengumuman & Forum: pengumuman sekolah (admin) dan postingan tiap mata pelajaran dalam satu daftar, dengan filter
   sumber, jenis, dan kata kunci. Orang tua hanya membaca. Tampilannya ada di forum.html */
const UNTUK = { semua: 'Semua', siswa: 'Siswa', guru: 'Guru', ortu: 'Orang tua' };
P.forum = () => {
    tutupModal();
    const u = me(),
        adm = u.r === 'admin',
        mod = u.r === 'guru' || adm,
        daftarMapel = mapelSaya().filter(aktif),
        S = sessionStorage;
    isi($('#c'), {
        ket:
            u.r === 'ortu'
                ? 'Pengumuman sekolah dan kabar dari guru di mata pelajaran anak Anda.'
                : 'Pengumuman sekolah dan diskusi tiap mata pelajaran. Gunakan filter untuk menyaring.'
    });
    // ----- filter -----
    const fs = $('#fs'),
        fj = $('#fj'),
        fq = $('#fq');
    let sv = S.getItem('fs') || '';
    const sumber = [
        ['', 'Semua sumber'],
        ['sekolah', 'Pengumuman sekolah'],
        ...daftarMapel.map(k => [k.id, k.mapel + ' · ' + k.nama])
    ];
    if (!sumber.some(x => x[0] === sv)) sv = '';
    fs.replaceChildren(...sumber.map(([v, t]) => new Option(t, v, false, v === sv)));
    fj.value = S.getItem('fj') || '';
    fs.onchange = () => {
        S.setItem('fs', fs.value);
        P.forum();
    };
    fj.onchange = () => {
        S.setItem('fj', fj.value);
        P.forum();
    };
    fq.oninput = () => P.forum();
    const q = fq.value.trim().toLowerCase(),
        kls = id => daftarMapel.find(k => k.id === id);
    // ----- daftar gabungan -----
    const L = [...umum().map(p => ({ ...p, sekolah: true, tipe: 'pengumuman' })), ...db.forum.filter(p => kls(p.k))]
        .filter(
            p =>
                (!sv || (sv === 'sekolah' ? p.sekolah : p.k === sv)) &&
                (!fj.value || p.tipe === fj.value) &&
                (!q || (p.judul + ' ' + p.isi).toLowerCase().includes(q))
        )
        .sort((a, b) => b.t.localeCompare(a.t));
    daftar(
        '#posts',
        't-post',
        L.map(p => ({
            id: p.id,
            skId: p.sekolah ? '1' : null,
            sekolah: !!p.sekolah,
            judul: p.judul,
            isi: p.isi,
            info: nm(p.dari) + ' · ' + d(p.t),
            label: p.sekolah
                ? [tag('Sekolah', 'terlambat-soft'), ' ', tag('Untuk: ' + UNTUK[p.untuk])]
                : [
                      mp(kls(p.k).mapel),
                      ' ',
                      tag(kls(p.k).nama),
                      ' ',
                      // postingan lama/hasil impor bisa tanpa tipe: dianggap diskusi agar tidak muncul label kosong
                      tag(p.tipe || 'diskusi', p.tipe === 'pengumuman' ? 'terkumpul' : '')
                  ],
            bisaHapus: p.sekolah ? adm : mod || p.dari === u.id,
            bisaBalas: !p.sekolah && u.r !== 'ortu',
            labelBalas: 'Balasan untuk ' + p.judul,
            balasan: (p.balas || []).map((b, i) =>
                pola('t-balas', {
                    nama: nm(b.dari),
                    isi: b.isi,
                    waktu: d(b.t),
                    p: p.id,
                    i,
                    bisaHapus: u.r !== 'ortu' && (mod || b.dari === u.id),
                    labelHapus: 'Hapus balasan dari ' + nm(b.dari)
                })
            )
        }))
    );
    // ----- hapus & balas -----
    $$('[data-d]', $('#posts')).forEach(
        b =>
            (b.onclick = async () => {
                if (
                    !(await tanya(
                        b.dataset.sk
                            ? 'Hapus pengumuman sekolah ini? Pengumuman tidak akan terlihat lagi oleh siapa pun.'
                            : 'Hapus postingan ini? Semua balasannya ikut terhapus.'
                    ))
                )
                    return;
                if (PAKAI_API) {
                    const r = await api(
                        'DELETE',
                        (b.dataset.sk ? 'pengumuman/' : 'forum/') + encodeURIComponent(b.dataset.d)
                    );
                    return r.ok || r.status === 404
                        ? segarkanHalaman(r.ok ? 'Postingan dihapus.' : r.galat, r.ok ? 1 : 0)
                        : flash(r.galat);
                }
                if (b.dataset.sk) db.pengumuman = db.pengumuman.filter(x => x.id !== b.dataset.d);
                else db.forum = db.forum.filter(x => x.id !== b.dataset.d);
                if (!(await save())) return;
                P.forum();
                flash('Postingan dihapus.', 1);
            })
    );
    // balasan tidak punya id: dikenali dari id postingan + urutannya
    $$('[data-di]').forEach(
        b =>
            (b.onclick = async () => {
                if (!(await tanya('Hapus balasan ini?'))) return;
                if (PAKAI_API) {
                    const balasan = db.forum.find(x => x.id === b.dataset.dp).balas[+b.dataset.di],
                        r = await api('DELETE', `forum/${encodeURIComponent(b.dataset.dp)}/balasan/${balasan.id}`);
                    return r.ok || r.status === 404
                        ? segarkanHalaman(r.ok ? 'Balasan dihapus.' : r.galat, r.ok ? 1 : 0)
                        : flash(r.galat);
                }
                db.forum.find(x => x.id === b.dataset.dp).balas.splice(+b.dataset.di, 1);
                if (!(await save())) return;
                P.forum();
                flash('Balasan dihapus.', 1);
            })
    );
    $$('.rf').forEach(
        f =>
            (f.onsubmit = async e => {
                e.preventDefault();
                const p = db.forum.find(x => x.id === f.dataset.p),
                    v = f.querySelector('input').value.trim();
                if (!v) return;
                if (PAKAI_API) {
                    const r = await api('POST', `forum/${encodeURIComponent(p.id)}/balasan`, { isi: v });
                    if (r.ok) return segarkanHalaman('Balasan dikirim.');
                    return r.status === 404 ? segarkanHalaman(r.galat, 0) : flash(r.galat);
                }
                (p.balas = p.balas || []).push({ dari: u.id, isi: v, t: new Date().toISOString() });
                if (p.dari !== u.id) notify(p.dari, `${nm(u.id)} membalas "${p.judul}"`, 'forum', p.k);
                if (!(await save())) return;
                P.forum();
            })
    );
    if (u.r === 'ortu') return;

    // ----- buat postingan: tujuan = pengumuman sekolah (admin) atau satu mata pelajaran -----
    const f = $('#f'),
        tj = $('#tj');
    const tog = () => {
        const sk = tj.value === 'sekolah';
        $('#unw').hidden = !sk;
        $('#tpw').hidden = sk || !mod;
    };
    $('#tb').hidden = !adm && !daftarMapel.length;
    $('#tb').onclick = () => {
        bukaModal(f, 1);
        tj.replaceChildren(
            ...[
                ...(adm ? [['sekolah', 'Pengumuman sekolah (semua kelas)']] : []),
                ...daftarMapel.map(k => [k.id, k.mapel + ' · ' + k.nama])
            ].map(([v, t]) => new Option(t, v))
        );
        if (sv && [...tj.options].some(o => o.value === sv)) tj.value = sv;
        $('#tp').value = u.r === 'guru' ? 'pengumuman' : 'diskusi';
        tog();
    };
    tj.onchange = tog;
    f.onsubmit = async e => {
        e.preventDefault();
        const judul = $('#j').value.trim(),
            isiP = $('#i').value.trim(),
            t = new Date().toISOString();
        if (!judul || !isiP) return;
        if (PAKAI_API) {
            const sk = tj.value === 'sekolah',
                r = await api('POST', 'forum', {
                    tujuan: tj.value,
                    judul,
                    isi: isiP,
                    ...(sk ? { untuk: $('#un').value } : { tipe: mod ? $('#tp').value : 'diskusi' })
                });
            if (!r.ok) return tampilkanGalat(r, { tujuan: '#tj', judul: '#j', isi: '#i' });
            return segarkanHalaman(sk ? 'Pengumuman sekolah diterbitkan.' : 'Postingan dikirim.');
        }
        if (tj.value === 'sekolah') {
            const untuk = $('#un').value;
            db.pengumuman.push({ id: uid('p'), dari: u.id, judul, isi: isiP, untuk, t });
            db.users
                .filter(x => x.r !== 'admin' && (untuk === 'semua' || x.r === untuk))
                .forEach(x => notify(x.id, 'Pengumuman sekolah: ' + judul, 'forum'));
            if (!(await save())) return;
            P.forum();
            return flash('Pengumuman sekolah diterbitkan.', 1);
        }
        const k = kls(tj.value),
            tp = mod ? $('#tp').value : 'diskusi';
        db.forum.push({ id: uid('f'), k: k.id, dari: u.id, tipe: tp, judul, isi: isiP, t, balas: [] });
        if (tp === 'pengumuman') {
            k.members.forEach(m => notify(m, 'Pengumuman baru: ' + judul, 'forum', k.id));
            db.users
                .filter(o => o.r === 'ortu' && (o.anak || []).some(a => k.members.includes(a)))
                .forEach(o => notify(o.id, `Pengumuman baru di ${k.mapel}: ${judul}`, 'forum', k.id));
        }
        if (!(await save())) return;
        P.forum();
        flash('Postingan dikirim.', 1);
    };
};
