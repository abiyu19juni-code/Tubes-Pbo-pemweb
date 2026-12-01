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
const validasiCadangan = o => {
    const objek = x => !!x && typeof x === 'object' && !Array.isArray(x);
    const teks = x => typeof x === 'string';
    const id = x => teks(x) && /^[\w-]+$/.test(x);
    const waktu = x => teks(x) && Number.isFinite(Date.parse(x));
    const tanggal = x => waktu(x) && /^\d{4}-\d{2}-\d{2}$/.test(x);
    const tahun = x => teks(x) && /^\d{4}\/\d{4}$/.test(x);
    const jam = x => teks(x) && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
    const opsi =
        (...nilai) =>
        x =>
            nilai.includes(x);
    const opsional = valid => x => x == null || valid(x);
    const daftarDari = valid => x => Array.isArray(x) && x.every(valid);
    const batasAngka = (min, max) => x => Number.isFinite(x) && x >= min && x <= max;
    const indeks = x => Number.isInteger(x) && x >= 0;
    const pilihan = opsi(0, 1, 2, 3);
    const semester = opsi('Ganjil', 'Genap');
    const peran = opsi('admin', 'guru', 'siswa', 'ortu');
    const anggota = daftarDari(id);
    const pesan = x => objek(x) && id(x.dari) && teks(x.isi) && waktu(x.t);
    const soal = x => objek(x) && teks(x.q) && daftarDari(teks)(x.o) && x.o.length === 4 && pilihan(x.a);
    const bentuk = {
        users: {
            id,
            u: x => teks(x) && !!x.trim(),
            p: x => teks(x) && !!x,
            n: teks,
            r: peran,
            anak: opsional(anggota)
        },
        classes: {
            id,
            nama: teks,
            mapel: teks,
            guru: id,
            members: anggota,
            rombel: opsional(x => x === '' || id(x)),
            tahun: opsional(x => x === '' || tahun(x)),
            sem: opsional(x => x === '' || semester(x)),
            kkm: opsional(batasAngka(1, 100))
        },
        materi: {
            id,
            k: id,
            judul: teks,
            jenis: opsi('berkas', 'tautan'),
            src: teks,
            done: anggota,
            lihat: opsional(anggota)
        },
        tugas: { id, k: id, judul: teks, tenggat: waktu, max: batasAngka(1, 100) },
        kumpul: {
            id,
            t: id,
            s: id,
            waktu,
            st: opsi('terkumpul', 'terlambat', 'sudah dinilai'),
            terlambat: opsional(opsi(true, false)),
            nilai: opsional(batasAngka(0, 100)),
            kom: opsional(daftarDari(pesan))
        },
        forum: { id, k: id, dari: id, judul: teks, isi: teks, t: waktu, balas: opsional(daftarDari(pesan)) },
        notif: {
            id,
            to: id,
            pesan: teks,
            t: waktu,
            ke: opsional(x => teks(x) && (x === '' || x === 'pengumuman' || Object.hasOwn(MENU, x)))
        },
        pengumuman: { id, dari: id, judul: teks, isi: teks, untuk: opsi('semua', 'guru', 'siswa', 'ortu'), t: waktu },
        rombel: { id, nama: teks, tingkat: teks, tahun, members: anggota, wali: opsional(x => x === '' || id(x)) },
        kuis: {
            id,
            k: id,
            judul: teks,
            buka: waktu,
            tutup: waktu,
            durasi: batasAngka(1, 300),
            tampilkanNilai: opsional(opsi(true, false)),
            izinkanTinjauan: opsional(opsi(true, false)),
            soal: x => daftarDari(soal)(x) && x.length > 0
        },
        kuisJ: {
            id,
            q: id,
            s: id,
            mulai: waktu,
            selesai: opsional(waktu),
            jawab: daftarDari(opsional(pilihan)),
            urut: daftarDari(indeks),
            skor: opsional(batasAngka(0, 100))
        },
        presensi: {
            id,
            k: id,
            slot: opsional(id),
            tgl: tanggal,
            data: x => objek(x) && Object.values(x).every(opsi('H', 'S', 'I', 'A'))
        },
        jadwal: { id, k: id, r: id, hari: opsi(1, 2, 3, 4, 5, 6), mulai: jam, selesai: jam },
        catatan: { s: id, tahun, sem: semester, isi: teks }
    };
    if (!objek(o)) return 'Data JSON harus berupa objek.';
    BARU.forEach(k => (o[k] ??= []));
    o.set ??= semIni();
    if (!objek(o.set) || !tahun(o.set.tahun) || !semester(o.set.sem))
        return 'Periksa set.tahun dan set.sem pada pengaturan semester.';
    for (const [bagian, kolom] of Object.entries(bentuk)) {
        if (!Array.isArray(o[bagian])) return 'Bagian ' + bagian + ' harus berupa daftar.';
        const ids = new Set();
        for (const [i, baris] of o[bagian].entries()) {
            const lokasi = bagian + '[' + i + ']';
            if (!objek(baris)) return 'Periksa ' + lokasi + '. Entri harus berupa objek.';
            for (const [nama, valid] of Object.entries(kolom))
                if (!valid(baris[nama]))
                    return 'Periksa ' + lokasi + '.' + nama + '. Nilai wajib ada dan sesuai format.';
            if (kolom.id) {
                if (ids.has(baris.id)) return 'Periksa ' + lokasi + '. ID sudah dipakai dalam daftar ini.';
                ids.add(baris.id);
            }
        }
    }
    if (!o.users.some(x => x.r === 'admin')) return 'Cadangan harus memiliki minimal satu akun admin.';
    const ids = bagian => new Set(o[bagian].map(x => x.id));
    const kelas = ids('classes'),
        rombel = ids('rombel'),
        tugas = ids('tugas');
    for (const [bagian, kolom, referensi] of [
        ['classes', 'rombel', rombel],
        ['materi', 'k', kelas],
        ['tugas', 'k', kelas],
        ['kumpul', 't', tugas],
        ['forum', 'k', kelas],
        ['kuis', 'k', kelas],
        ['presensi', 'k', kelas],
        ['jadwal', 'k', kelas],
        ['jadwal', 'r', rombel]
    ]) {
        const i = o[bagian].findIndex(x => x[kolom] && !referensi.has(x[kolom]));
        if (i >= 0) return 'Periksa ' + bagian + '[' + i + '].' + kolom + '. Data yang dirujuk tidak ditemukan.';
    }
    const maksTugas = new Map(o.tugas.map(x => [x.id, x.max]));
    const nilaiLebih = o.kumpul.findIndex(x => x.nilai != null && x.nilai > maksTugas.get(x.t));
    if (nilaiLebih >= 0) return 'Periksa kumpul[' + nilaiLebih + '].nilai. Nilai melebihi nilai maksimal tugasnya.';
    const kuis = new Map(o.kuis.map(x => [x.id, x.soal.length]));
    for (const [i, jawaban] of o.kuisJ.entries()) {
        const n = kuis.get(jawaban.q);
        if (
            n == null ||
            jawaban.jawab.length !== n ||
            jawaban.urut.length !== n ||
            new Set(jawaban.urut).size !== n ||
            jawaban.urut.some(urutan => urutan >= n)
        )
            return 'Periksa kuisJ[' + i + ']. Jawaban dan urutan harus cocok dengan soal kuis.';
    }
    o.users.filter(x => x.r === 'ortu').forEach(x => (x.anak ??= []));
    return '';
};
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
        const masalah = validasiCadangan(o);
        if (masalah) return flash(masalah + ' Data sebelumnya tetap tersimpan.');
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
