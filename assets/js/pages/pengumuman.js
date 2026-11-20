/* Halaman Pengumuman Sekolah: admin membuat pengumuman untuk siswa, guru, orang tua, atau semua role; role lain hanya membaca. Tampilannya ada di pengumuman.html */
const UNTUK = { semua: 'Semua', siswa: 'Siswa', guru: 'Guru', ortu: 'Orang tua' };
P.pengumuman = () => {
    tutupModal(); const u = me(), adm = u.r === 'admin';
    // Data tiap pengumuman -> pola #t-umum; siapa yang boleh membaca diatur umum() di core/layout.js
    daftar('#pl', 't-umum', umum().map(p => ({ id: p.id, judul: p.judul, isi: p.isi, untuk: 'Untuk: ' + UNTUK[p.untuk], info: nm(p.dari) + ' · ' + d(p.t), adm })));
    if (!adm) return;// form & tombol hapus hanya ada untuk admin
    $('#f').onsubmit = e => {
        e.preventDefault(); const judul = $('#j').value.trim(), isi = $('#i').value.trim(), untuk = $('#un').value; if (!judul || !isi || !UNTUK[untuk]) return;
        db.pengumuman.push({ id: uid('p'), dari: u.id, judul, isi, untuk, t: new Date().toISOString() });
        db.users.filter(x => x.r !== 'admin' && (untuk === 'semua' || x.r === untuk)).forEach(x => notify(x.id, 'Pengumuman sekolah: ' + judul, 'pengumuman'));
        save(); P.pengumuman(); flash('Pengumuman diterbitkan.', 1)
    };
    $$('[data-d]').forEach(b => b.onclick = async () => { if (!await tanya('Hapus pengumuman ini? Pengumuman tidak akan terlihat lagi oleh siapa pun.')) return; db.pengumuman = db.pengumuman.filter(x => x.id !== b.dataset.d); save(); P.pengumuman(); flash('Pengumuman dihapus.', 1) })
};
