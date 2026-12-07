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
    // Form tugas dan Penilaian hanya menerima bilangan bulat; cadangan wajib sama agar nilai tetap bisa disunting
    const bulat = (min, max) => x => Number.isInteger(x) && x >= min && x <= max;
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
            fileId: opsional(id),
            done: anggota,
            lihat: opsional(anggota)
        },
        tugas: {
            id,
            k: id,
            judul: teks,
            tenggat: waktu,
            max: bulat(1, 100),
            file: opsional(teks),
            fileId: opsional(id)
        },
        kumpul: {
            id,
            t: id,
            s: id,
            waktu,
            dinilaiPada: opsional(waktu),
            st: opsi('terkumpul', 'terlambat', 'sudah dinilai'),
            terlambat: opsional(opsi(true, false)),
            nilai: opsional(bulat(0, 100)),
            file: opsional(teks),
            fileId: opsional(x => x === '' || id(x)),
            kom: opsional(daftarDari(pesan))
        },
        forum: { id, k: id, dari: id, judul: teks, isi: teks, t: waktu, balas: opsional(daftarDari(pesan)) },
        notif: {
            id,
            to: id,
            pesan: teks,
            t: waktu,
            pertemuan: opsional(id),
            ke: opsional(x => teks(x) && (x === '' || x === 'pengumuman' || Object.hasOwn(MENU, x)))
        },
        pengumuman: { id, dari: id, judul: teks, isi: teks, untuk: opsi('semua', 'guru', 'siswa', 'ortu'), t: waktu },
        rombel: {
            id,
            nama: teks,
            tingkat: teks,
            tahun,
            members: anggota,
            anggotaSemester: opsional(
                x => objek(x) && Object.entries(x).every(([sem, daftar]) => semester(sem) && anggota(daftar))
            ),
            wali: opsional(x => x === '' || id(x)),
            waliSemester: opsional(
                x =>
                    objek(x) &&
                    Object.entries(x).every(
                        ([sem, wali]) =>
                            semester(sem) && (wali === null || (objek(wali) && id(wali.id) && teks(wali.nama)))
                    )
            )
        },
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
            jam: opsional(x => objek(x) && jam(x.mulai) && jam(x.selesai) && waktuJadwalValid(x)),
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
    const jamTerbalik = o.jadwal.findIndex(j => !waktuJadwalValid(j));
    if (jamTerbalik >= 0) return `Periksa jadwal[${jamTerbalik}]. Jam selesai harus setelah jam mulai.`;
    const mapelJadwal = new Map(o.classes.map(k => [k.id, k]));
    for (const [i, slot] of o.jadwal.entries()) {
        const bentrok = bentrokJadwal(slot, mapelJadwal.get(slot.k), mapelJadwal, o);
        if (bentrok) {
            const j = o.jadwal.indexOf(bentrok.slot);
            return `Periksa jadwal[${i}] dan jadwal[${j}]. Jadwal bentrok untuk ${bentrok.sekelas ? 'rombel' : 'guru'} yang sama.`;
        }
    }
    const rombelPerSiswa = new Map();
    for (const r of o.rombel) {
        const daftarPerSemester = [['daftar anggota saat ini', r.members]];
        for (const sem of ['Ganjil', 'Genap']) {
            // Anggota semester aktif ada di members. Salinan dari penutupan sebelumnya bisa berbeda.
            if (r.tahun === o.set.tahun && sem === o.set.sem) continue;
            daftarPerSemester.push(['semester ' + sem, anggotaTercatat(r, sem, o) || []]);
        }
        for (const [periode, daftar] of daftarPerSemester) {
            for (const sid of daftar) {
                const kunci = r.tahun + '|' + periode + '|' + sid;
                const rombelLama = rombelPerSiswa.get(kunci);
                if (rombelLama)
                    return rombelLama.id === r.id
                        ? `Siswa ${sid} tercatat lebih dari sekali di rombel ${r.nama} pada ${periode} ${r.tahun}.`
                        : `Siswa ${sid} tercatat di rombel ${rombelLama.nama} dan ${r.nama} pada ${periode} ${r.tahun}.`;
                rombelPerSiswa.set(kunci, r);
            }
        }
    }
    const maksTugas = new Map(o.tugas.map(x => [x.id, x.max]));
    const nilaiLebih = o.kumpul.findIndex(x => x.nilai != null && x.nilai > maksTugas.get(x.t));
    if (nilaiLebih >= 0) return 'Periksa kumpul[' + nilaiLebih + '].nilai. Nilai melebihi nilai maksimal tugasnya.';
    const jawabanPerTugas = new Map();
    for (const [i, x] of o.kumpul.entries()) {
        const pasangan = x.t + '|' + x.s;
        if (jawabanPerTugas.has(pasangan))
            return `Periksa kumpul[${i}] dan kumpul[${jawabanPerTugas.get(pasangan)}]. Satu siswa hanya boleh memiliki satu jawaban untuk tugas yang sama.`;
        jawabanPerTugas.set(pasangan, i);
    }
    const kuis = new Map(o.kuis.map(x => [x.id, x])),
        percobaanPerKuis = new Map();
    for (const [i, jawaban] of o.kuisJ.entries()) {
        const q = kuis.get(jawaban.q),
            n = q?.soal.length;
        if (
            n == null ||
            jawaban.jawab.length !== n ||
            jawaban.urut.length !== n ||
            new Set(jawaban.urut).size !== n ||
            jawaban.urut.some(urutan => urutan >= n)
        )
            return 'Periksa kuisJ[' + i + ']. Jawaban dan urutan harus cocok dengan soal kuis.';
        const pasangan = jawaban.q + '|' + jawaban.s;
        if (percobaanPerKuis.has(pasangan))
            return `Periksa kuisJ[${i}] dan kuisJ[${percobaanPerKuis.get(pasangan)}]. Satu siswa hanya boleh memiliki satu percobaan untuk kuis yang sama.`;
        percobaanPerKuis.set(pasangan, i);
        if (jawaban.selesai) {
            const skor = skorKuis(q, jawaban);
            if (jawaban.skor != null && jawaban.skor !== skor)
                return `Periksa kuisJ[${i}].skor. Jawaban dan kunci menghasilkan skor ${skor}.`;
            jawaban.skor = skor;
        }
    }
    const sesiTercatat = new Map();
    for (const [i, p] of o.presensi.entries()) {
        const kunci = p.k + '|' + p.tgl + '|' + (slotPresensi(p, o.jadwal) || '');
        if (sesiTercatat.has(kunci))
            return `Periksa presensi[${i}] dan presensi[${sesiTercatat.get(kunci)}]. Presensi ganda untuk mapel, tanggal, dan sesi yang sama.`;
        sesiTercatat.set(kunci, i);
    }
    const daftarBerkas = referensiBerkas(o);
    if (new Set(daftarBerkas.map(([id]) => id)).size !== daftarBerkas.length)
        return 'Periksa lampiran dalam cadangan. Satu kunci berkas dipakai oleh beberapa entri.';
    o.users.filter(x => x.r === 'ortu').forEach(x => (x.anak ??= []));
    return '';
};
const formatCadangan = 'elma-cadangan';
const dataCadangan = () => Object.fromEntries([...KEYS, 'set'].map(k => [k, db[k]]));
const referensiBerkas = o => [
    ...o.users.map(x => ['av:' + x.id, null]),
    ...o.materi.filter(x => x.jenis === 'berkas').map(x => [idBerkas(x), x.src]),
    ...o.tugas.filter(x => x.file).map(x => [idBerkas(x), x.file]),
    ...o.kumpul.filter(x => x.file).map(x => [idBerkas(x), x.file])
];
const bacaBase64 = blob =>
    new Promise((resolve, reject) => {
        const pembaca = new FileReader();
        pembaca.onload = () => resolve(pembaca.result.split(',')[1]);
        pembaca.onerror = reject;
        pembaca.readAsDataURL(blob);
    });
const eksporCadangan = async () => {
    if (PAKAI_API) {
        if (
            !(await tanya(
                'Unduh cadangan lengkap beserta hash password semua akun? Simpan berkas ini di tempat yang hanya bisa diakses admin.'
            ))
        )
            return;
        const hasil = await api('GET', 'cadangan?berkas=1&kredensial=1');
        if (!hasil.ok) throw new Error(hasil.galat);
        unduh(
            'elma-cadangan-' + new Date().toISOString().slice(0, 10) + '.json',
            JSON.stringify(hasil.data),
            'application/json'
        );
        return flash('Cadangan data dan berkas diunduh.', 1);
    }
    const sumber = dbTersimpan,
        data = JSON.parse(JSON.stringify(dataCadangan())),
        berkas = [];
    let tidakAda = 0;
    for (const [id, nama] of referensiBerkas(data)) {
        const blob = await fget(id);
        if (blob) berkas.push({ id, mime: blob.type, isi: await bacaBase64(blob) });
        else if (nama) tidakAda++;
    }
    if (Penyimpanan.baca() !== sumber) throw new Error('Data berubah saat dicadangkan. Coba unduh lagi.');
    unduh(
        'elma-cadangan-' + new Date().toISOString().slice(0, 10) + '.json',
        JSON.stringify({ format: formatCadangan, versi: 1, data, berkas }),
        'application/json'
    );
    if (tidakAda) flash(`${tidakAda} lampiran tidak tersedia di browser ini. Cadangan memuat berkas yang tersedia.`);
    else flash('Cadangan data dan berkas diunduh.', 1);
};
const bacaBerkasCadangan = (paket, data) => {
    if (paket.versi !== 1 || !Array.isArray(paket.berkas))
        throw new Error('Format cadangan lengkap ELMA tidak didukung.');
    const referensi = new Map(referensiBerkas(data)),
        berkas = new Map();
    for (const entri of paket.berkas) {
        const id = entri?.id,
            nama = referensi.get(id),
            foto = nama === null;
        if (!referensi.has(id) || berkas.has(id) || typeof entri.isi !== 'string')
            throw new Error('Periksa daftar berkas di dalam cadangan.');
        const maks = foto ? 2 * 1048576 : 10 * 1048576;
        if (entri.isi.length > Math.ceil(maks / 3) * 4)
            throw new Error('Ukuran berkas di dalam cadangan melebihi batas.');
        let biner;
        try {
            biner = atob(entri.isi);
        } catch {
            throw new Error('Isi berkas di dalam cadangan tidak dapat dibaca.');
        }
        if (biner.length > maks || (foto && !/^image\/(png|jpeg|webp)$/.test(entri.mime)))
            throw new Error('Format atau ukuran berkas di dalam cadangan tidak sesuai.');
        const tipe = foto ? entri.mime : /\.pdf$/i.test(nama) ? 'application/pdf' : 'application/octet-stream',
            byte = new Uint8Array(biner.length);
        for (let i = 0; i < biner.length; i++) byte[i] = biner.charCodeAt(i);
        berkas.set(id, new Blob([byte], { type: tipe }));
    }
    return berkas;
};
const transaksiBerkas = async aksi => {
    const penyimpanan = await bukaPenyimpananBerkas();
    try {
        await new Promise((resolve, reject) => {
            const t = penyimpanan.transaction('f', 'readwrite');
            t.oncomplete = resolve;
            t.onabort = () => reject(t.error);
            aksi(t.objectStore('f'));
        });
    } finally {
        penyimpanan.close();
    }
};
const bersihkanRuang = ruang =>
    transaksiBerkas(store => {
        const q = store.openKeyCursor();
        q.onsuccess = () => {
            const k = q.result;
            if (!k) return;
            if (typeof k.key === 'string' && (ruang ? k.key.startsWith(ruang + '|') : !k.key.includes('|')))
                store.delete(k.key);
            k.continue();
        };
    }).catch(() => {});
// Mode API: server mengganti seluruh data; admin yang akunnya tidak ada lagi di data baru dikeluarkan
const selesaiGantiData = async (hasil, pesan) => {
    if (!hasil.ok) return flash(hasil.galat + ' Data sebelumnya tetap tersimpan.');
    if (hasil.data.keluar) {
        sessionStorage.clear();
        sessionStorage.setItem('msg', 'Data sudah diganti. Silakan masuk lagi.');
        return location.replace('index.html');
    }
    await segarkanHalaman(pesan);
};
const pulihkanData = async (data, berkas, pesan) => {
    const sebelumnya = db.ruangBerkas,
        ruang = berkas ? uid('cad') : sebelumnya;
    try {
        pastikanTerbaru();
        if (berkas?.size)
            await transaksiBerkas(store => {
                for (const [id, blob] of berkas) store.put(blob, kunciBerkas(id, ruang));
            });
    } catch {
        if (berkas) bersihkanRuang(ruang);
        if (dataTerbaru()) flash('Data gagal disimpan. Data sebelumnya tetap tersimpan.');
        return;
    }
    for (const k of KEYS) db[k] = data[k];
    db.set = data.set || semIni();
    db.ruangBerkas = ruang;
    if (
        !(await save({
            batalkan: berkas ? () => bersihkanRuang(ruang) : undefined,
            pesanGagal: 'Data gagal disimpan. Data sebelumnya tetap tersimpan.'
        }))
    )
        return;
    if (berkas) bersihkanRuang(sebelumnya);
    if (me()?.r !== 'admin') {
        sessionStorage.clear();
        sessionStorage.setItem('msg', 'Data sudah diganti. Silakan masuk lagi.');
        location.replace('index.html');
        return;
    }
    shell();
    P.data();
    flash(pesan, 1);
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
    const isi = PAKAI_API ? db.cadangan.data : dataCadangan();
    daftar(
        '#jml',
        't-jml',
        KEYS.filter(k => k !== 'notif').map(k => ({ label: L[k], n: isi[k].length }))
    );
    $('#js').value = JSON.stringify(isi, null, 2);
    // Semester aktif: menentukan kelas yang tampil untuk guru, siswa, dan orang tua; kelas semester lain tetap tersimpan untuk rapor
    const nAktif = isi.classes.filter(aktif).length;
    $('#st').value = db.set.tahun;
    $('#ss').value = db.set.sem;
    $('#sk').textContent =
        `${nAktif} mata pelajaran di semester aktif, ${isi.classes.length - nAktif} di semester lain (arsip).`;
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
        const pesan = `Semester aktif sekarang ${o.sem} ${o.tahun}. Buat mata pelajarannya lewat menu Kelas & Wali Kelas.`;
        if (PAKAI_API) {
            const hasil = await api('PUT', 'pengaturan', o);
            if (!hasil.ok) return tampilkanGalat(hasil, { tahun: '#st', sem: '#ss' });
            db.set = hasil.data.set;
            shell();
            return segarkanHalaman(pesan);
        }
        pastikanTerbaru();
        for (const k of db.classes) {
            k.tahun ||= db.set.tahun;
            k.sem ||= db.set.sem;
        }
        for (const r of db.rombel) {
            if (r.tahun === db.set.tahun) {
                simpanWaliSemester(r, db.set.sem);
                (r.anggotaSemester ??= {})[db.set.sem] = [...r.members];
            }
            if (r.tahun === o.tahun) {
                r.members = [...anggotaPerSemester(r, o.sem)];
                if (r.waliSemester && Object.hasOwn(r.waliSemester, o.sem)) r.wali = r.waliSemester[o.sem]?.id || '';
            }
        }
        db.set = o;
        if (!(await save())) return;
        shell();
        P.data();
        flash(pesan, 1);
    };
    const prosesCadangan = async aksi => {
        const tombol = $$('#kos,#exp,#impb,#sv');
        if (tombol.some(b => b.disabled)) return flash('Tunggu proses data sebelumnya selesai.');
        tombol.forEach(b => (b.disabled = true));
        try {
            await aksi();
        } finally {
            tombol.forEach(b => (b.disabled = false));
        }
    };
    $('#kos').onclick = () =>
        prosesCadangan(async () => {
            if (
                !(await tanya(
                    'Kosongkan semua data? Semua data dan berkas, termasuk foto profil, akan dihapus. Akun admin tetap tersedia. Unduh cadangan lengkap jika data masih diperlukan.'
                ))
            )
                return;
            if (PAKAI_API) return selesaiGantiData(await api('DELETE', 'cadangan'), 'Semua data dikosongkan.');
            await pulihkanData(
                { ...empty(), users: db.users.filter(x => x.r === 'admin') },
                new Map(),
                'Semua data dikosongkan.'
            );
        });
    $('#exp').onclick = () =>
        prosesCadangan(async () => {
            try {
                await eksporCadangan();
            } catch (err) {
                flash(err instanceof Error ? err.message : 'Cadangan gagal dibuat. Coba unduh lagi.');
            }
        });
    const sv = async (teks, dariBerkas) => {
        let o;
        try {
            o = JSON.parse(teks);
        } catch {
            return flash('JSON tidak valid. Data sebelumnya tetap tersimpan.');
        }
        const paket = dariBerkas && o?.format === formatCadangan,
            data = paket ? o.data : o;
        if (PAKAI_API) {
            // server memeriksa isinya; editor JSON tanpa daftar berkas = lampiran tersimpan dipertahankan
            if (!data || typeof data !== 'object' || Array.isArray(data)) return flash('Data JSON harus berupa objek.');
            const hasil = await api(
                'PUT',
                'cadangan',
                paket
                    ? { data, berkas: o.berkas }
                    : dariBerkas
                      ? { data, berkas: [] }
                      : { data, versiData: db.cadangan.versiData }
            );
            const r = hasil.data || {};
            let pesan = 'Data disimpan.';
            if (paket) pesan += ` ${r.berkas} berkas dipulihkan.`;
            if (r.lampiranHilang) pesan += ` ${r.lampiranHilang} lampiran tidak tersedia di cadangan.`;
            return selesaiGantiData(hasil, pesan);
        }
        const masalah = validasiCadangan(data);
        if (masalah) return flash(masalah + ' Data sebelumnya tetap tersimpan.');
        let berkas;
        try {
            if (paket) berkas = bacaBerkasCadangan(o, data);
        } catch (err) {
            return flash(err.message + ' Data sebelumnya tetap tersimpan.');
        }
        let pesan = 'Data disimpan.';
        if (paket) {
            const hilang = [...referensiBerkas(data)].filter(([id, nama]) => nama && !berkas.has(id)).length;
            pesan += ` ${berkas.size} berkas dipulihkan.`;
            if (hilang) pesan += ` ${hilang} lampiran tidak tersedia di cadangan.`;
        } else if (dariBerkas) pesan += ' Cadangan JSON lama tidak berisi lampiran.';
        await pulihkanData(data, berkas, pesan);
    };
    $('#sv').onclick = () => prosesCadangan(() => sv($('#js').value, false));
    $('#impb').onclick = () => $('#imp').click();
    $('#imp').onchange = () =>
        prosesCadangan(async () => {
            const f = $('#imp').files[0];
            $('#imp').value = '';
            if (!f || !(await tanya(`Ganti semua data dengan isi "${f.name}"?`))) return;
            let teks;
            try {
                teks = await f.text();
            } catch {
                return flash('Berkas cadangan tidak dapat dibaca. Pilih berkas lain.');
            }
            await sv(teks, true);
        });
};
