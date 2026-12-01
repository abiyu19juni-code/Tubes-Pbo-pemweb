/* Halaman Riwayat & Nilai: riwayat tugas siswa (dan anak, untuk orang tua). Tampilannya ada di riwayat.html */
/* 8 Riwayat */
P.riwayat = () => {
    const rows = [];
    const tugasPerMapel = new Map();
    for (const t of db.tugas) {
        if (!tugasPerMapel.has(t.k)) tugasPerMapel.set(t.k, []);
        tugasPerMapel.get(t.k).push(t);
    }
    for (const a of kids()) {
        const jawaban = new Map();
        for (const x of db.kumpul) if (x.s === a && !jawaban.has(x.t)) jawaban.set(x.t, x);
        for (const k of db.classes) {
            const anggota = k.members.includes(a);
            for (const t of tugasPerMapel.get(k.id) || []) {
                const x = jawaban.get(t.id);
                if (anggota || x) rows.push({ a, k, t, x });
            }
        }
    }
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
