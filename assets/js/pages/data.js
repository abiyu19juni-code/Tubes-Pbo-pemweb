/* Halaman Kelola Data (admin): kosongkan, ekspor/impor, edit JSON */
const KEYS = ['users', 'classes', 'materi', 'tugas', 'kumpul', 'forum', 'notif', 'pengumuman'];
// berkas ekspor lama belum punya "pengumuman": dianggap daftar kosong, bukan ditolak
const okDB = o => !!o && typeof o === 'object' && (o.pengumuman ??= [], true) && KEYS.every(k => Array.isArray(o[k])) && o.users.some(x => x && x.r === 'admin' && x.u && x.p);
const fclr = () => IDB().then(d => d.transaction('f', 'readwrite').objectStore('f').clear()).catch(() => { });
const putDB = o => { KEYS.forEach(k => db[k] = o[k]); save(); if (!db.users.find(x => x.id === me().id)) { sessionStorage.clear(); sessionStorage.setItem('msg', 'Data sudah diganti. Silakan masuk lagi.'); location.replace('index.html'); return false } shell(); P.data(); return true };
P.data = () => {
    const L = { users: 'Pengguna', classes: 'Kelas', materi: 'Materi', tugas: 'Tugas', kumpul: 'Pengumpulan', forum: 'Postingan', notif: 'Notifikasi', pengumuman: 'Pengumuman sekolah' };
    // Jumlah tiap jenis data -> pola #t-jml; isi editor JSON = seluruh data saat ini. Tampilannya ada di data.html
    daftar('#jml', 't-jml', KEYS.map(k => ({ label: L[k], n: db[k].length }))); $('#js').value = JSON.stringify(db, null, 2);
    $('#kos').onclick = async () => { if (!await tanya('Kosongkan semua data? Kelas, materi, tugas, nilai, forum, notifikasi, dan semua akun selain admin akan dihapus. Unduh JSON dulu jika masih perlu.')) return; fclr(); if (putDB({ ...empty(), users: db.users.filter(x => x.r === 'admin') })) flash('Semua data dikosongkan.', 1) };
    $('#exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' })); a.download = 'lms-data-' + new Date().toISOString().slice(0, 10) + '.json'; a.click() };
    const sv = () => { let o; try { o = JSON.parse($('#js').value) } catch (e) { return flash('JSON tidak valid: ' + e.message) } if (!okDB(o)) return flash('Struktur tidak sesuai. Wajib ada ' + KEYS.join(', ') + ' (semuanya array) dan minimal satu akun admin.'); if (putDB(o)) flash('Data disimpan.', 1) };
    $('#sv').onclick = sv; $('#impb').onclick = () => $('#imp').click();
    $('#imp').onchange = async () => { const f = $('#imp').files[0]; if (!f || !await tanya(`Ganti semua data dengan isi "${f.name}"?`)) return; $('#js').value = await f.text(); sv() }
};
