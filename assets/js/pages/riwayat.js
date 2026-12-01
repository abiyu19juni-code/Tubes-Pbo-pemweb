/* Halaman Riwayat & Nilai: riwayat tugas siswa (dan anak, untuk orang tua). Tampilannya ada di riwayat.html */
/* 8 Riwayat */
P.riwayat = () => {
    const rows = [];
    kids().forEach(a =>
        db.classes
            .filter(k => k.members.includes(a))
            .forEach(k =>
                db.tugas
                    .filter(t => t.k === k.id)
                    .forEach(t => rows.push({ a, k, t, x: db.kumpul.find(p => p.t === t.id && p.s === a) }))
            )
    );
    // Data tiap baris -> pola #t-riwayat
    daftar(
        '#rows',
        't-riwayat',
        rows.map(r => ({
            siswa: nm(r.a),
            mapel: r.k.mapel,
            tugas: r.t.judul,
            status: statusTugas(r.t, r.x),
            nilai: r.x && r.x.nilai != null ? r.x.nilai : '-',
            fb: (r.x && r.x.fb) || '-'
        }))
    );
    labelKolom($('#rows').closest('table'));
};
