/* Kuis untuk siswa: mengerjakan dan melihat hasil dalam layar penuh yang bisa dibuka dari Beranda, Tugas & Kuis, atau halaman Kuis.
   Tampilannya dibangun di sini (bukan dari <template> halaman) karena dipakai beberapa halaman sekaligus.
   Data: db.kuis  = { id, k, judul, buka, tutup, durasi (menit), acak, tampilkanNilai?, izinkanTinjauan?, soal: [{ q, o: [4 pilihan], a: indeks kunci }] }
         db.kuisJ = { id, q, s, mulai, selesai, jawab: [indeks per soal asli], urut: [urutan tampil], skor 0-100 } */
const ABCD = 'ABCD';
const kelasQ = q => db.classes.find(k => k.id === q.k) || { mapel: '-', nama: '-', members: [] };
const tinjauanKuisDiizinkan = q => q.izinkanTinjauan !== false; // kuis lama mengizinkan tinjauan setelah ditutup
// waktu habis = mulai + durasi, tetapi tidak melewati jam tutup kuis
const batas = (q, j) => Math.min(new Date(j.mulai).getTime() + q.durasi * 6e4, new Date(q.tutup).getTime());
const benarQ = (q, j) => q.soal.filter((s, i) => j.jawab[i] === s.a).length;
const akhiri = (q, j) => {
    j.selesai = new Date(Math.min(Date.now(), batas(q, j))).toISOString();
    j.skor = Math.round((benarQ(q, j) / q.soal.length) * 100);
};
const statusKuis = (q, j, now) =>
    j && j.selesai
        ? 'selesai'
        : now < new Date(q.buka)
          ? 'belum dibuka'
          : now >= new Date(q.tutup) || (j && now >= batas(q, j))
            ? j
                ? 'selesai'
                : 'terlewat'
            : j
              ? 'sedang dikerjakan'
              : 'tersedia';
const TAGQ = {
    selesai: 'dinilai',
    'belum dibuka': 'terlambat-soft',
    terlewat: 'terlambat',
    'sedang dikerjakan': 'terkumpul',
    tersedia: ''
};
// kuis yang waktunya habis saat siswa meninggalkan halaman ditutup dengan jawaban terakhir yang tersimpan
const tutupBasi = () => {
    const u = me();
    let ub = 0;
    db.kuisJ
        .filter(j => j.s === u.id && !j.selesai)
        .forEach(j => {
            const q = db.kuis.find(x => x.id === j.q);
            if (q && Date.now() >= batas(q, j)) {
                akhiri(q, j);
                ub = 1;
            }
        });
    if (ub) save();
};
// Data baris kuis untuk siswa (dipakai Beranda dan Tugas & Kuis)
const kuisSiswa = (q, u = me(), now = new Date()) => {
    const j = db.kuisJ.find(x => x.q === q.id && x.s === u.id),
        st = statusKuis(q, j, now);
    return {
        j,
        st,
        status:
            j?.selesai && nilaiKuisTerlihat(q) ? [tag(st, TAGQ[st]), ' ', tag('skor ' + j.skor)] : tag(st, TAGQ[st]),
        bisaMulai: st === 'tersedia' || st === 'sedang dikerjakan',
        labelMulai: st === 'tersedia' ? 'Mulai kuis' : 'Lanjutkan',
        bisaHasil: st === 'selesai'
    };
};

// elemen kecil: el('b', { class: 'x', text: 'isi' }, anak...)
const el = (t, a = {}, ...anak) => {
    const e = document.createElement(t);
    for (const [k, v] of Object.entries(a))
        if (k === 'text') e.textContent = v;
        else e.setAttribute(k, v);
    e.append(...anak.filter(x => x != null));
    return e;
};
const lapisKuis = label => {
    const o = el('div', { class: 'kzo', role: 'dialog', 'aria-modal': 'true', 'aria-label': label }),
        w = el('div', { class: 'kzi' });
    o.append(w);
    document.body.append(o);
    document.body.classList.add('kzbuka');
    return {
        o,
        w,
        tutup: () => {
            o.remove();
            document.body.classList.remove('kzbuka');
        }
    };
};

// Mengerjakan kuis: konfirmasi mulai (sekali), timer, jawaban tersimpan setiap memilih, kumpul otomatis saat waktu habis
const kerjakanKuis = async (qid, segar) => {
    const u = me(),
        q = db.kuis.find(x => x.id === qid);
    let j = db.kuisJ.find(x => x.q === qid && x.s === u.id);
    if (!q) return;
    if (j && j.selesai) return hasilKuis(qid, segar);
    if (!j) {
        const masihBisaMulai = () => {
            const status = statusKuis(q, null, new Date());
            if (status === 'tersedia') return true;
            if (segar) segar();
            flash(status === 'terlewat' ? 'Kuis sudah ditutup. Percobaan tidak dimulai.' : 'Kuis belum dibuka.');
            return false;
        };
        if (!masihBisaMulai()) return;
        if (
            !(await tanya(
                `Mulai kuis "${q.judul}"? Anda punya ${q.durasi} menit sejak sekarang (paling lambat ${d(q.tutup)}). Waktu tetap berjalan walau halaman ditutup.`
            ))
        )
            return;
        if (!masihBisaMulai()) return;
        const urut = q.soal.map((_, i) => i);
        if (q.acak)
            for (let i = urut.length - 1; i > 0; i--) {
                const r = Math.floor(Math.random() * (i + 1));
                [urut[i], urut[r]] = [urut[r], urut[i]];
            }
        db.kuisJ.push(
            (j = {
                id: uid('j'),
                q: q.id,
                s: u.id,
                mulai: new Date().toISOString(),
                selesai: null,
                jawab: q.soal.map(() => null),
                urut,
                skor: null
            })
        );
        save();
    }
    const k = kelasQ(q),
        n = q.soal.length,
        L = lapisKuis('Mengerjakan ' + q.judul),
        tm = el('b', { text: '--:--' }),
        timer = el('div', { class: 'kzt', role: 'timer' }, tm, el('small', { text: 'sisa waktu' })),
        keluar = el('button', { type: 'button', class: 's', text: 'Keluar' });
    L.w.append(
        el(
            'div',
            { class: 'kzh card' },
            el(
                'div',
                {},
                el('small', { text: k.mapel + ' · ' + k.nama }),
                el('h1', { text: q.judul }),
                el('small', { text: `${n} soal · ${q.durasi} menit · jawaban tersimpan otomatis setiap Anda memilih` })
            ),
            el('div', { class: 'kzhk' }, timer, keluar)
        )
    );
    const f = el('form'),
        prog = el('small', { class: 'mut', 'aria-live': 'polite' });
    j.urut.forEach((i, no) => {
        const s = q.soal[i];
        f.append(
            el(
                'fieldset',
                { class: 'soal bukaPencarianCepat' },
                el('legend', {}, el('b', { text: no + 1 + '.' }), ' ', el('span', { text: s.q })),
                el(
                    'div',
                    { class: 'opsi' },
                    ...s.o.map((t, v) => {
                        const r = el('input', { type: 'radio', name: 'q' + i, value: v });
                        r.checked = j.jawab[i] === v;
                        return el('label', { class: 'op' }, r, el('span', { text: ABCD[v] + '. ' + t }));
                    })
                )
            )
        );
    });
    f.append(el('div', { class: 'kzk' }, el('button', { text: 'Kumpulkan jawaban' }), prog));
    L.w.append(f);
    const hit = () => (prog.textContent = `${j.jawab.filter(x => x != null).length} dari ${n} soal terjawab`);
    hit();
    f.onchange = e => {
        j.jawab[+e.target.name.slice(1)] = +e.target.value;
        save();
        hit();
    };
    onbeforeunload = () => true; // menutup tab saat mengerjakan perlu konfirmasi browser
    const tutup = () => {
        clearInterval(window._kz);
        onbeforeunload = null;
        lepas();
        L.tutup();
        if (segar) segar();
    };
    const kumpul = async otomatis => {
        if (!otomatis) {
            const sisa = j.jawab.filter(x => x == null).length;
            if (
                !(await tanya(
                    sisa
                        ? `Kumpulkan sekarang? Masih ada ${sisa} soal yang belum dijawab.`
                        : 'Kumpulkan jawaban sekarang? Jawaban tidak bisa diubah lagi.'
                ))
            )
                return;
        }
        if (j.selesai) return;
        akhiri(q, j);
        save();
        tutup();
        const pesan = otomatis ? 'Waktu habis, jawaban terkumpul otomatis.' : 'Jawaban terkumpul.';
        flash(pesan + (nilaiKuisTerlihat(q) ? ` Skor Anda: ${j.skor}` : ''), 1);
        hasilKuis(qid, segar);
    };
    keluar.onclick = async () => {
        if (
            await tanya(
                'Keluar dari kuis? Waktu tetap berjalan. Jawaban yang sudah dipilih tersimpan dan Anda bisa melanjutkan sebelum waktu habis.'
            )
        )
            tutup();
    };
    const lepas = trap(L.o, () => keluar.click()),
        akhir = batas(q, j),
        tick = () => {
            const s = Math.max(0, Math.ceil((akhir - Date.now()) / 1000));
            tm.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
            timer.classList.toggle('mepet', s <= 60);
            if (!s) {
                clearInterval(window._kz);
                kumpul(true);
            }
        };
    clearInterval(window._kz);
    window._kz = setInterval(tick, 1000);
    tick();
    f.onsubmit = e => {
        e.preventDefault();
        kumpul();
    };
    const r1 = f.querySelector('input');
    if (r1) r1.focus();
};

// Hasil siswa menampilkan skor sesuai pengaturan. Tinjauan hanya dibuka setelah kuis ditutup.
const hasilKuis = (qid, segar) => {
    const u = me(),
        q = db.kuis.find(x => x.id === qid),
        x = db.kuisJ.find(y => y.q === qid && y.s === u.id && y.selesai);
    if (!q || !x) return;
    const k = kelasQ(q),
        lihatNilai = nilaiKuisTerlihat(q),
        bolehTinjau = tinjauanKuisDiizinkan(q),
        selesai = new Date() >= new Date(q.tutup),
        L = lapisKuis('Hasil ' + q.judul);
    const tutupB = el('button', { type: 'button', text: 'Tutup' }),
        tutup = () => {
            lepas();
            L.tutup();
            if (segar) segar();
        },
        lepas = trap(L.o, tutup);
    tutupB.onclick = tutup;
    L.w.append(
        el(
            'div',
            { class: 'kzh card' },
            el(
                'div',
                {},
                el('small', { text: k.mapel + ' · ' + k.nama }),
                el('h1', { text: q.judul }),
                el('small', {
                    text:
                        `Jawaban terkumpul pada ${d(x.selesai)}` +
                        (lihatNilai ? ` · ${benarQ(q, x)} dari ${q.soal.length} soal benar` : '')
                })
            ),
            tutupB
        ),
        lihatNilai
            ? el(
                  'div',
                  { class: 'kzs card' },
                  el('b', { text: String(x.skor) }),
                  el('small', { text: 'Skor Anda' }),
                  tuntas(x.skor, k)
              )
            : el('p', { class: 'mut', text: 'Guru menyembunyikan nilai kuis ini.' }),
        el('p', {
            class: 'mut',
            text: !bolehTinjau
                ? 'Guru menonaktifkan tinjauan soal dan kunci jawaban.'
                : selesai
                  ? 'Bandingkan jawaban Anda dengan kunci jawaban.'
                  : `Tinjauan soal dan kunci jawaban tersedia setelah kuis ditutup pada ${d(q.tutup)}.`
        })
    );
    if (bolehTinjau && selesai)
        q.soal.forEach((s, i) => {
            const b = x.jawab[i] === s.a;
            L.w.append(
                el(
                    'div',
                    { class: 'soal rv' + (b ? ' ok' : '') },
                    el('b', { text: i + 1 + '. ' }),
                    el('span', { text: s.q }),
                    el('small', {
                        text:
                            'Jawaban Anda: ' +
                            (x.jawab[i] == null ? 'tidak dijawab' : ABCD[x.jawab[i]] + '. ' + s.o[x.jawab[i]])
                    }),
                    el('small', { text: 'Kunci: ' + ABCD[s.a] + '. ' + s.o[s.a] })
                )
            );
        });
    tutupB.focus();
};
