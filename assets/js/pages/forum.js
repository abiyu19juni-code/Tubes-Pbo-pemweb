/* Halaman Pengumuman & Forum: postingan, balasan, dan notifikasi pengumuman. Tampilannya ada di forum.html */
/* 5 Forum */
P.forum = () => {
    tutupModal(); const u = me(), s = selK(), ps = db.forum.filter(p => p.k === s.c).sort((a, b) => b.t.localeCompare(a.t));
    // 3 pengumuman sekolah terbaru dari admin (tidak terikat kelas, tampil walau belum punya kelas) -> pola #t-umum
    daftar('#ums', 't-umum', umum().slice(0, 3).map(p => ({ judul: p.judul, isi: p.isi, info: nm(p.dari) + ' · ' + d(p.t) })));
    // Data tiap postingan -> pola #t-post; balasannya -> pola #t-balas
    // Hak hapus: siswa hanya postingan & balasannya sendiri; guru dan admin semua isi forum ini, karena yang tampil hanya kelas yang boleh
    // mereka kelola (myK: guru = kelas yang diampunya, admin = semua kelas)
    const mod = u.r !== 'siswa';
    daftar('#posts', 't-post', ps.map(p => ({ id: p.id, judul: p.judul, tipe: p.tipe, isi: p.isi, info: nm(p.dari) + ' · ' + d(p.t), labelBalas: 'Balasan untuk ' + p.judul, bisaHapus: mod || p.dari === u.id, balasan: (p.balas || []).map((b, i) => pola('t-balas', { nama: nm(b.dari), isi: b.isi, waktu: d(b.t), p: p.id, i, bisaHapus: mod || b.dari === u.id, labelHapus: 'Hapus balasan dari ' + nm(b.dari) })) })));
    $$('[data-d]').forEach(b => b.onclick = async () => { if (!await tanya('Hapus postingan ini? Semua balasannya ikut terhapus.')) return; db.forum = db.forum.filter(x => x.id !== b.dataset.d); save(); P.forum(); flash('Postingan dihapus.', 1) });
    // balasan tidak punya id: dikenali dari id postingan + urutannya
    $$('[data-di]').forEach(b => b.onclick = async () => { if (!await tanya('Hapus balasan ini?')) return; db.forum.find(x => x.id === b.dataset.dp).balas.splice(+b.dataset.di, 1); save(); P.forum(); flash('Balasan dihapus.', 1) });
    $$('.rf').forEach(f => f.onsubmit = e => { e.preventDefault(); const p = db.forum.find(x => x.id === f.dataset.p), v = f.querySelector('input').value.trim(); if (!v) return; (p.balas = p.balas || []).push({ dari: u.id, isi: v, t: new Date().toISOString() }); if (p.dari !== u.id) notify(p.dari, `${nm(u.id)} membalas "${p.judul}"`, 'forum', p.k); save(); P.forum() });
    $('#f').onsubmit = e => {
        e.preventDefault(); if (!s.c) return; const tp = $('#tp') ? $('#tp').value : 'diskusi';// kolom jenis hanya ada untuk guru
        db.forum.push({ id: uid('f'), k: s.c, dari: u.id, tipe: tp, judul: $('#j').value, isi: $('#i').value, t: new Date().toISOString(), balas: [] });
        if (tp === 'pengumuman') { const mem = db.classes.find(k => k.id === s.c).members, j = $('#j').value; mem.forEach(m => notify(m, 'Pengumuman baru: ' + j, 'forum', s.c)); db.users.filter(o => o.r === 'ortu' && (o.anak || []).some(a => mem.includes(a))).forEach(o => notify(o.id, 'Pengumuman baru di kelas anak Anda: ' + j, 'dashboard')) } save(); P.forum()
    }
};
