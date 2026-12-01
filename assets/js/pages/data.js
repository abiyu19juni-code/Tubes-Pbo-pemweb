/* Halaman Kelola Data (admin): semester aktif, kosongkan, ekspor/impor, edit JSON */
const KEYS = [
    'users',
    'classes',
    'materi',
    'tugas',
    'kumpul',
    'forum',
    'notif',
    'pengumuman',
    'rombel',
    'kuis',
    'kuisJ',
    'presensi',
    'jadwal',
    'catatan'
];
const BARU = ['pengumuman', 'rombel', 'kuis', 'kuisJ', 'presensi', 'jadwal', 'catatan']; // fitur yang lebih baru: boleh tidak ada di berkas cadangan lama
const okDB = o =>
    !!o &&
    typeof o === 'object' &&
    (BARU.forEach(k => (o[k] ??= [])), (o.set ??= semIni()), true) &&
    KEYS.every(k => Array.isArray(o[k]) && o[k].every(x => x && typeof x === 'object' && !Array.isArray(x))) &&
    // tiap akun wajib punya id, username, password, dan peran yang dikenal agar login & menu tidak rusak
    o.users.every(
        x => [x.id, x.u, x.p].every(s => typeof s === 'string' && s) && ['admin', 'guru', 'siswa', 'ortu'].includes(x.r)
    ) &&
    o.users.some(x => x.r === 'admin');
const fclr = () =>
    bukaPenyimpananBerkas()
        .then(d => d.transaction('f', 'readwrite').objectStore('f').clear())
        .catch(() => {});
const putDB = o => {
    KEYS.forEach(k => (db[k] = o[k]));
    db.set = o.set || semIni();
    save();
    if (!db.users.find(x => x.id === me().id)) {
        sessionStorage.clear();
        sessionStorage.setItem('msg', 'Data sudah diganti. Silakan masuk lagi.');
        location.replace('index.html');
        return false;
    }
    shell();
    P.data();
    return true;
};
P.data = () => {
    const L = {
        users: 'Pengguna',
        classes: 'Mata pelajaran',
        materi: 'Materi',
        tugas: 'Tugas',
        kumpul: 'Pengumpulan',
        forum: 'Postingan',
        notif: 'Notifikasi',
        pengumuman: 'Pengumuman sekolah',
        rombel: 'Kelas (rombel)',
        kuis: 'Kuis',
        kuisJ: 'Jawaban kuis',
        presensi: 'Pertemuan presensi',
        jadwal: 'Jam pelajaran',
        catatan: 'Catatan wali kelas'
    };
    // Jumlah tiap jenis data -> pola #t-jml; isi editor JSON = seluruh data saat ini. Tampilannya ada di data.html
    daftar(
        '#jml',
        't-jml',
        KEYS.filter(k => k !== 'notif').map(k => ({ label: L[k], n: db[k].length }))
    );
    $('#js').value = JSON.stringify(db, null, 2);
    // Semester aktif: menentukan kelas yang tampil untuk guru, siswa, dan orang tua; kelas semester lain tetap tersimpan untuk rapor
    const nAktif = db.classes.filter(aktif).length;
    $('#st').value = db.set.tahun;
    $('#ss').value = db.set.sem;
    $('#sk').textContent =
        `${nAktif} mata pelajaran di semester aktif, ${db.classes.length - nAktif} di semester lain (arsip).`;
    $('#sf').onsubmit = async e => {
        e.preventDefault();
        const o = { tahun: $('#st').value.trim(), sem: $('#ss').value };
        if (o.tahun === db.set.tahun && o.sem === db.set.sem) return flash('Semester aktif tidak berubah.');
        if (
            !(await tanya(
                `Ganti semester aktif ke ${o.sem} ${o.tahun}? Guru, siswa, dan orang tua hanya akan melihat kelas semester itu. Kelas semester sebelumnya tetap tersimpan dan rapornya tetap bisa dibuka.`
            ))
        )
            return;
        db.set = o;
        save();
        shell();
        P.data();
        flash(`Semester aktif sekarang ${o.sem} ${o.tahun}. Buat mata pelajarannya lewat menu Kelas & Wali Kelas.`, 1);
    };
    $('#kos').onclick = async () => {
        if (
            !(await tanya(
                'Kosongkan semua data? Kelas, mata pelajaran, materi, tugas, kuis, presensi, nilai, forum, notifikasi, dan semua akun selain admin akan dihapus. Unduh JSON dulu jika masih perlu.'
            ))
        )
            return;
        fclr();
        if (putDB({ ...empty(), users: db.users.filter(x => x.r === 'admin') })) flash('Semua data dikosongkan.', 1);
    };
    $('#exp').onclick = () =>
        unduh(
            'lms-data-' + new Date().toISOString().slice(0, 10) + '.json',
            JSON.stringify(db, null, 2),
            'application/json'
        );
    const sv = () => {
        let o;
        try {
            o = JSON.parse($('#js').value);
        } catch (e) {
            return flash('JSON tidak valid: ' + e.message);
        }
        if (!okDB(o))
            return flash(
                'Struktur tidak sesuai. Wajib ada ' + KEYS.join(', ') + ' (semuanya array) dan minimal satu akun admin.'
            );
        if (putDB(o)) flash('Data disimpan.', 1);
    };
    $('#sv').onclick = sv;
    $('#impb').onclick = () => $('#imp').click();
    $('#imp').onchange = async () => {
        const f = $('#imp').files[0];
        if (!f || !(await tanya(`Ganti semua data dengan isi "${f.name}"?`))) return;
        $('#js').value = await f.text();
        sv();
    };
};
