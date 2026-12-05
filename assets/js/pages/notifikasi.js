/* Halaman Notifikasi (dibuka lewat tombol lonceng > "Lihat semua", tidak ada di menu sidebar). Tampilannya ada di notifikasi.html */
P.notifikasi = () => {
    const u = me(),
        n = db.notif.filter(x => x.to === u.id).sort((a, b) => b.t.localeCompare(a.t));
    // Data tiap notifikasi -> pola #t-notif-hal; klik membuka halaman terkait (nBind di core/layout.js)
    daftar(
        '#nl',
        't-notif-hal',
        n.map(x => ({ id: x.id, pesan: x.pesan, waktu: d(x.t), baru: !x.baca }))
    );
    nBind();
    $('#r').onclick = async () => {
        n.forEach(x => (x.baca = true));
        if (!(await save())) return;
        shell();
        P.notifikasi();
    };
};
