/* Data: konfigurasi, data awal, dan fungsi bantu umum. Tempat penyimpanan diatur di core/penyimpanan.js */
document.documentElement.dataset.th = localStorage.getItem('th') || '';
const PAGE = document.body.dataset.page;
// Halaman disembunyikan (class "memuat") sampai main.js selesai; bila ada skrip yang gagal, halaman tetap ditampilkan apa adanya
addEventListener('error', () => document.body.classList.remove('memuat'));
localStorage.removeItem('lms_db_v1'); // data dummy versi lama
// Data awal kosong: hanya akun admin. Akun guru, siswa, orang tua, kelas, dan lainnya dibuat sendiri lewat website.
// Tahun ajaran & semester berjalan menurut kalender sekolah Indonesia: Juli-Desember = Ganjil, Januari-Juni = Genap
const semIni = () => {
    const n = new Date(),
        y = n.getFullYear(),
        g = n.getMonth() >= 6;
    return { tahun: g ? `${y}/${y + 1}` : `${y - 1}/${y}`, sem: g ? 'Ganjil' : 'Genap' };
};
const empty = () => ({
    users: [{ id: 'a1', u: 'admin', p: 'admin123', n: 'Admin Sekolah', r: 'admin' }],
    classes: [],
    materi: [],
    tugas: [],
    kumpul: [],
    forum: [],
    notif: [],
    pengumuman: [],
    // rombel = rombongan belajar (mis. XI IPA 1) dengan wali kelas; mata pelajaran yang terhubung ke rombel otomatis berisi siswa rombel itu
    rombel: [],
    kuis: [],
    kuisJ: [],
    presensi: [],
    jadwal: [],
    catatan: [],
    set: semIni()
});
// Format berkas yang diterima di seluruh website (materi, lampiran soal, jawaban siswa)
const FMT = {
    re: /\.(pdf|docx?|pptx?|xlsx?|jpe?g|png)$/i,
    teks: 'pdf, doc, docx, ppt, pptx, xls, xlsx, jpg, png; maks 10 MB',
    acc: '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.jpg,.jpeg,.png'
};
const berkasValid = f => FMT.re.test(f.name) && f.size <= 10 * 1048576;
const masalahBerkas = f =>
    !FMT.re.test(f.name)
        ? `Format “${f.name}” tidak didukung. Pilih berkas ${FMT.teks}.`
        : f.size > 10 * 1048576
          ? `Berkas “${f.name}” melebihi 10 MB. Pilih berkas yang lebih kecil.`
          : '';
// Cadangan lengkap disiapkan di ruang baru sebelum data utama menunjuk ke berkasnya.
const kunciBerkas = (id, ruang) => (ruang ? ruang + '|' + id : id);
const fput = (k, v, ruang = db.ruangBerkas) =>
    bukaPenyimpananBerkas().then(
        d =>
            new Promise((r, j) => {
                const t = d.transaction('f', 'readwrite');
                t.objectStore('f').put(v, kunciBerkas(k, ruang));
                t.oncomplete = r;
                t.onerror = t.onabort = j;
            })
    );
const fget = (k, ruang = db.ruangBerkas) =>
    bukaPenyimpananBerkas().then(
        d =>
            new Promise((r, j) => {
                const q = d.transaction('f').objectStore('f').get(kunciBerkas(k, ruang));
                q.onsuccess = () => r(q.result);
                q.onerror = j;
            })
    );
const fdel = (k, ruang = db.ruangBerkas) =>
    bukaPenyimpananBerkas()
        .then(
            d =>
                new Promise((r, j) => {
                    const t = d.transaction('f', 'readwrite');
                    t.objectStore('f').delete(kunciBerkas(k, ruang));
                    t.oncomplete = r;
                    t.onerror = t.onabort = j;
                })
        )
        .catch(() => {});
const idBerkas = item => item.fileId || item.id;
const openF = async (id, name) => {
    // Mode API: id = path unduhan server (tugas/{id}/lampiran, jawaban/{id}/berkas); PDF dibuka di tab baru
    if (PAKAI_API) {
        const a = document.createElement('a');
        a.href = '/api/' + id;
        if (/\.pdf$/i.test(name)) a.target = '_blank';
        else a.download = name;
        return a.click();
    }
    try {
        const b = await fget(id);
        if (!b)
            return flash(
                'Berkas ini tidak tersimpan di browser ini (misalnya data hasil impor JSON). Unggah ulang agar bisa dibuka.'
            );
        const u = URL.createObjectURL(b);
        if (/\.pdf$/i.test(name)) window.open(u, '_blank');
        else {
            const a = document.createElement('a');
            a.href = u;
            a.download = name;
            a.click();
        }
    } catch (e) {
        flash('Berkas tidak dapat dibuka.');
    }
};
const $ = (s, e = document) => e.querySelector(s),
    $$ = (s, e = document) => [...e.querySelectorAll(s)];
let dbTersimpan = Penyimpanan.baca(); // isi penyimpanan saat tab ini terakhir membaca/menulis, untuk mendeteksi perubahan dari tab lain
const db = JSON.parse(dbTersimpan || 'null') || empty();
{
    const E = empty();
    for (const k in E) db[k] ??= E[k];
} // data lama belum punya daftar fitur baru (pengumuman, rombel, kuis, presensi, dst.)
if (PAKAI_API) db.users = []; // akun berasal dari server (main.js memuat sesi), bukan akun admin bawaan prototipe
// Sesi dari GET/POST /api/sesi: profil diri dan semester aktif masuk ke db agar halaman membacanya seperti biasa
const pakaiSesi = sesi => {
    if (sesi.set) db.set = sesi.set;
    db.users = db.users.filter(x => x.id !== sesi.pengguna?.id);
    if (sesi.pengguna) {
        db.users.unshift(sesi.pengguna);
        sessionStorage.setItem('me', JSON.stringify({ id: sesi.pengguna.id }));
    } else if (sessionStorage.getItem('me')) {
        sessionStorage.removeItem('me');
        sessionStorage.setItem('msg', 'Sesi Anda sudah berakhir. Silakan masuk lagi.');
    }
};
// Mode API: data yang dibaca tiap halaman dimuat dari server sebelum halaman digambar (main.js)
const ambilSemua = async (...path) => {
    const hasil = await Promise.all(path.map(p => api('GET', p)));
    const gagal = hasil.find(r => !r.ok);
    if (gagal) throw new Error(gagal.galat);
    return hasil.map(r => r.data);
};
// Data dasar admin: akun, rombel, dan mapel semua periode
const muatDataDasar = async () => {
    const [u, r, k] = await ambilSemua('pengguna', 'rombel', 'mapel?semua=1');
    db.users = u.pengguna;
    db.rombel = r.rombel;
    db.classes = k.mapel;
};
// Nama orang di sekitar pengguna (guru, teman sekelas, anak) agar nm() bekerja tanpa daftar akun lengkap milik admin
const gabungPengguna = daftar => {
    const ada = new Set(db.users.map(x => x.id));
    db.users.push(...daftar.filter(x => !ada.has(x.id)));
};
// Bentuk server -> bentuk koleksi frontend. fileId berisi path unduhan API (lihat openF).
const dariTugas = t => ({ ...t, fileId: t.lampiranTersedia ? `tugas/${t.id}/lampiran` : null });
const dariJawaban = x => ({
    ...x,
    link: x.tautan || '',
    fileId: x.berkasTersedia ? `jawaban/${x.id}/berkas` : null,
    kom: x.kom || []
});
// Kuis dari server -> db.kuis dan db.kuisJ. Guru menerima soal, kunci, dan semua percobaan; siswa hanya jumlah soal dan
// percobaannya sendiri (soal dimuat saat mengerjakan, lihat kerjakanKuisApi); orang tua jumlah soal dan percobaan anaknya.
const muatKuis = daftar => {
    const u = me();
    // shortcut: soal siswa berupa slot kosong agar q.soal.length tetap benar; isinya hanya dari POST kuis/{id}/mulai
    db.kuis = daftar.map(q => (q.soal ? q : { ...q, soal: Array.from({ length: q.jumlahSoal }) }));
    db.kuisJ = daftar.flatMap(q =>
        Array.isArray(q.percobaan)
            ? q.percobaan.map(p => ({ id: q.id + ':' + p.s, q: q.id, ...p }))
            : q.percobaan
              ? [{ id: q.id + ':' + u.id, q: q.id, s: u.id, ...q.percobaan, skor: q.skor ?? null }]
              : []
    );
};
// Guru/siswa: mapel semester aktif beserta tugas, materi, dan kuisnya; siswa juga menerima jawabannya sendiri
const muatTugas = async () => {
    const [k, t, m, q] = await ambilSemua('mapel', 'tugas', 'materi', 'kuis');
    db.classes = k.mapel;
    gabungPengguna(k.pengguna);
    db.tugas = t.tugas.map(dariTugas);
    db.kumpul = t.tugas.filter(x => x.jawaban).map(x => dariJawaban(x.jawaban));
    db.materi = m.materi;
    muatKuis(q.kuis);
};
// Semua jawaban di mapel-mapel ini (guru pengampu atau admin), untuk antrean penilaian dan laporan
const muatJawabanMapel = async daftarMapel =>
    (await ambilSemua(...daftarMapel.map(k => `mapel/${encodeURIComponent(k.id)}/jawaban?ringkas=1`))).flatMap(x =>
        x.jawaban.map(dariJawaban)
    );
// Orang tua: mapel, tugas, jawaban, presensi, materi, dan kuis anak-anaknya; hasil endpoint tambahan dikembalikan
const muatAnak = async (...lain) => {
    const [r, p, m, q, ...sisa] = await ambilSemua('riwayat', 'presensi', 'materi', 'kuis', ...lain);
    db.classes = p.mapel;
    gabungPengguna(p.pengguna);
    db.tugas = r.tugas.map(dariTugas);
    db.kumpul = r.jawaban.map(dariJawaban);
    db.presensi = p.presensi;
    db.materi = m.materi;
    muatKuis(q.kuis);
    return sisa;
};
const muatData = {
    pengguna: muatDataDasar,
    rombel: muatDataDasar,
    // Kelola Data: seluruh data server dalam bentuk cadangan (tanpa isi berkas) untuk jumlah dan editor JSON
    data: async () => {
        [db.cadangan] = await ambilSemua('cadangan');
    },
    // Admin: kelola mapel. Guru/siswa: kartu dan ruang kelas; ruang kelas guru juga memuat semua jawaban mapel itu.
    kelas: async () => {
        if (me()?.r === 'admin') return muatDataDasar();
        await muatTugas();
        const k = new URLSearchParams(location.search).get('k');
        if (me()?.r === 'guru' && k && db.classes.some(x => x.id === k))
            db.kumpul = (await ambilSemua(`mapel/${encodeURIComponent(k)}/jawaban`))[0].jawaban.map(dariJawaban);
    },
    tugas: muatTugas,
    materi: muatTugas,
    kuis: muatTugas,
    // Penilaian: jawaban hanya untuk tugas yang sedang dipilih (sessionStorage 't', sama dengan P.penilaian)
    penilaian: async () => {
        await muatTugas();
        const ada = db.tugas.map(t => t.id),
            id = ada.includes(sessionStorage.getItem('t')) ? sessionStorage.getItem('t') : ada[0];
        if (!id) return;
        const [j] = await ambilSemua(`tugas/${id}/jawaban`);
        db.kumpul = j.jawaban.map(dariJawaban);
    },
    // Jadwal: admin memakai data dasar (rombel, mapel); peran lain menerima mapel dan nama guru/anak dari endpoint jadwal
    jadwal: async () => {
        const [j] = await ambilSemua('jadwal');
        if (me()?.r === 'admin') await muatDataDasar();
        else {
            db.classes = j.mapel;
            gabungPengguna(j.pengguna);
        }
        db.jadwal = j.jadwal;
    },
    // Presensi: pertemuan dalam bentuk db.presensi (dengan versi), mapelnya, nama siswa/guru, dan orang tua untuk rekap guru
    presensi: async () => {
        const [p, j] = await ambilSemua('presensi', 'jadwal');
        db.classes = p.mapel;
        gabungPengguna(p.pengguna);
        db.presensi = p.presensi;
        db.jadwal = j.jadwal;
    },
    // Beranda: tiap peran memakai endpoint halaman yang sudah ada; admin cukup data dasar dan ringkasan jumlah
    dashboard: async () => {
        const u = me();
        if (u?.r === 'admin') {
            const [[b]] = await Promise.all([ambilSemua('beranda'), muatDataDasar()]);
            db.materi = b.materi;
            db.tugas = b.tugas;
            db.jumlah = { jawaban: b.jumlahJawaban, post: b.jumlahPost };
            return;
        }
        let jadwal, forum;
        if (u?.r === 'ortu') [jadwal, forum] = await muatAnak('jadwal', 'forum');
        else {
            [[jadwal, forum]] = await Promise.all([ambilSemua('jadwal', 'forum'), muatTugas()]);
            // guru: semua jawaban di mapel yang diampu untuk antrean penilaian dan pemantauan kelas
            if (u?.r === 'guru') db.kumpul = await muatJawabanMapel(db.classes.filter(k => k.guru === u.id));
        }
        gabungPengguna(forum.pengguna);
        db.jadwal = jadwal.jadwal;
        db.forum = forum.forum;
        db.pengumuman = forum.pengumuman;
    },
    laporan: async (pilihan = sessionStorage.getItem('laporan-periode:' + me().id) || '') => {
        const [tahun, semester] = pilihan.split('|'),
            query = /^\d{4}\/\d{4}\|(Ganjil|Genap)$/.test(pilihan)
                ? '?' + new URLSearchParams({ tahun, semester })
                : '',
            [laporan] = await ambilSemua('laporan' + query);
        db.classes = laporan.mapel;
        db.tugas = laporan.tugas;
        db.kumpul = laporan.jawaban;
        db.materi = laporan.materi;
        db.kuis = laporan.kuis;
        db.kuisJ = laporan.percobaan;
        db.laporan = { pilihan: laporan.pilihan, periode: laporan.periode };
        gabungPengguna(laporan.pengguna);
    },
    // Rapor: pilihan periode/kelas/siswa, lalu rapor siswa terpilih (sessionStorage rs, rr, rw sama dengan P.rapor)
    rapor: async () => {
        const S = sessionStorage,
            u = me(),
            rs = S.getItem('rs') || '',
            [T, SM] = rs.split('|'),
            periode = /^\d{4}\/\d{4}\|(Ganjil|Genap)$/.test(rs) ? `tahun=${encodeURIComponent(T)}&semester=${SM}` : '';
        const [p] = await ambilSemua('rapor/pilihan' + (periode ? '?' + periode : ''));
        const rombel =
                u.r === 'guru' || u.r === 'admin'
                    ? p.rombel.find(r => r.id === S.getItem('rr')) || p.rombel[0] || null
                    : null,
            L = rombel ? rombel.siswa : u.r === 'ortu' ? p.siswa.map(x => x.id) : u.r === 'siswa' ? [u.id] : [],
            sid = L.includes(S.getItem('rw')) ? S.getItem('rw') : L[0],
            [lihat] = sid
                ? await ambilSemua(`rapor?siswa=${encodeURIComponent(sid)}${periode ? '&' + periode : ''}`)
                : [null];
        gabungPengguna(p.siswa.map(x => ({ id: x.id, n: x.nama, r: 'siswa' })));
        db.rapor = { pilihan: p, rombel, sid, lihat };
    },
    // Pengumuman & Forum: pengumuman sekolah sesuai sasaran, postingan mapel semester aktif, dan nama penulisnya
    forum: async () => {
        const [f] = await ambilSemua('forum');
        db.classes = f.mapel;
        gabungPengguna(f.pengguna);
        db.forum = f.forum;
        db.pengumuman = f.pengumuman;
    },
    riwayat: async () => {
        const [r] = await ambilSemua('riwayat');
        db.classes = r.mapel;
        db.tugas = r.tugas.map(dariTugas);
        db.kumpul = r.jawaban.map(dariJawaban);
        gabungPengguna(r.anak.map(a => ({ id: a.id, n: a.nama, r: 'siswa' })));
    }
};
// Lonceng notifikasi tiap halaman; untuk siswa server sekaligus membuat pengingat tenggat tugas
const muatNotifikasi = async () => {
    const [n] = await ambilSemua('notifikasi');
    db.notif = n.notifikasi;
};
// Setelah menyimpan ke server: muat ulang data halaman ini lalu gambar ulang. Dipakai juga saat data sudah diubah (409).
const segarkanHalaman = async (pesan, berhasil = 1) => {
    try {
        await Promise.all([muatData[PAGE]?.(), muatNotifikasi()]);
    } catch (e) {
        return flash(e.message);
    }
    P[PAGE]();
    flash(pesan, berhasil);
};
// Galat 422 dari server: sorot kolom formulirnya (peta: kolom server -> selektor), atau tampilkan pesannya saja
const tampilkanGalat = (hasil, peta = {}) => {
    const kolom = hasil.kolom && peta[hasil.kolom] && $(peta[hasil.kolom]);
    return kolom && !kolom.closest('[hidden]') ? sorotKolom(kolom, hasil.galat) : flash(hasil.galat);
};
// Mata pelajaran milik semester aktif. Kelas lama tanpa tahun/semester dianggap aktif.
const aktif = k => (k.tahun || db.set.tahun) === db.set.tahun && (k.sem || db.set.sem) === db.set.sem;
const nilaiKuisTerlihat = q => q.tampilkanNilai !== false; // kuis lama menampilkan nilai
const benarQ = (kuis, jawaban) => kuis.soal.filter((s, i) => jawaban.jawab[i] === s.a).length;
const skorKuis = (kuis, jawaban) => Math.round((benarQ(kuis, jawaban) / kuis.soal.length) * 100);
// Tiap tab memegang salinan data sendiri. Bila tab lain sudah menyimpan perubahan, salinan ini basi: menyimpannya akan
// menghapus perubahan tab lain (mis. nilai dari guru). Jadi penyimpanan dibatalkan, halaman dimuat ulang dengan data terbaru.
// shortcut: seluruh data ditolak, bukan digabung per baris; backend nanti wajib memeriksa versi data di server
const dataTerbaru = () => Penyimpanan.baca() === dbTersimpan;
const pesanDataUsang =
    'Data baru saja diubah di tab atau jendela lain, jadi perubahan terakhir Anda belum disimpan. Halaman sudah memuat data terbaru; silakan ulangi.';
const muatUlangDenganPesan = pesan => {
    sessionStorage.setItem('msg', pesan);
    location.reload();
};
const pastikanTerbaru = () => {
    if (dataTerbaru()) return;
    muatUlangDenganPesan(pesanDataUsang);
    throw new Error('Penyimpanan dibatalkan: data di tab ini sudah usang');
};
let simpanTertunda;
const save = ({ batalkan, pesanGagal } = {}) => {
    const baru = JSON.stringify(db);
    const gagal = async pesan => {
        if (batalkan) await batalkan();
        return pesan;
    };
    const terima = () => {
        dbTersimpan = baru;
        return true;
    };
    const tolak = err => gagal(pesanGagal || err?.message || 'Perubahan belum disimpan. Silakan coba lagi.');
    const tulis = () => {
        if (!dataTerbaru()) return gagal(pesanDataUsang);
        const lama = dbTersimpan;
        try {
            const hasil = Penyimpanan.tulis(baru, () => hitungPerubahan(JSON.parse(lama || '{}'), JSON.parse(baru)));
            if (hasil?.then) return Promise.resolve(hasil).then(terima, tolak);
            return terima();
        } catch (err) {
            return tolak(err);
        }
    };
    // Setiap salinan dikirim setelah simpanan sebelumnya diterima. Jika ditolak, batalkan juga simpanan yang bergantung padanya.
    const hasil = simpanTertunda
        ? simpanTertunda.then(hasilSebelumnya => (hasilSebelumnya === true ? tulis() : gagal(hasilSebelumnya)))
        : tulis();
    if (hasil === true) return Promise.resolve(true);
    simpanTertunda = hasil;
    return hasil.then(hasilSimpan => {
        if (simpanTertunda === hasil) {
            if (hasilSimpan === true) simpanTertunda = undefined;
            else muatUlangDenganPesan(hasilSimpan);
        }
        return hasilSimpan === true;
    });
};
const me = () => {
    const sesi = JSON.parse(sessionStorage.getItem('me') || 'null');
    const akun = sesi && db.users.find(x => x.id === sesi.id);
    if (!akun) return null;
    const { p: _, ...profil } = akun;
    return profil;
};
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
// Nama pengguna dari id. Postingan, balasan, dan komentar milik akun yang sudah dihapus tetap disimpan dengan label ini.
const nm = id => (!id ? '-' : (db.users.find(u => u.id === id) || { n: 'Akun dihapus' }).n || '-');
const esc = s =>
    String(s ?? '').replace(
        /[&<>"']/g,
        c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
const d = x => (x ? new Date(x).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const waktuInputLokal = x => {
    const t = new Date(x);
    if (!Number.isFinite(t.getTime())) return '';
    return new Date(t.getTime() - t.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const waktuDariInput = (nilai, asal) => (asal && nilai === waktuInputLokal(asal) ? asal : nilai);
