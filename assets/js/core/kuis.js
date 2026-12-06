/* Kuis untuk siswa: mengerjakan dan melihat hasil dalam layar penuh yang bisa dibuka dari Beranda, Tugas & Kuis, atau halaman Kuis.
   Tampilannya dibangun di sini (bukan dari <template> halaman) karena dipakai beberapa halaman sekaligus.
   Data: db.kuis  = { id, k, judul, buka, tutup, durasi (menit), acak, tampilkanNilai?, izinkanTinjauan?, soal: [{ q, o: [4 pilihan], a: indeks kunci }] }
         db.kuisJ = { id, q, s, mulai, selesai, jawab: [indeks per soal asli], urut: [urutan tampil], skor 0-100 } */
const ABCD = 'ABCD';
const kelasQ = q => db.classes.find(k => k.id === q.k) || { mapel: '-', nama: '-', members: [] };
const tinjauanKuisDiizinkan = q => q.izinkanTinjauan !== false; // kuis lama mengizinkan tinjauan setelah ditutup
// waktu habis = mulai + durasi, tetapi tidak melewati jam tutup kuis
const batas = (q, j) => Math.min(new Date(j.mulai).getTime() + q.durasi * 6e4, new Date(q.tutup).getTime());
const akhiri = (q, j) => {
    j.selesai = new Date(Math.min(Date.now(), batas(q, j))).toISOString();
    j.skor = skorKuis(q, j);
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
    if (PAKAI_API) return; // server menutupnya saat daftar kuis dimuat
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
    if (PAKAI_API) return kerjakanKuisApi(qid, segar);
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
        if (!(await save())) return;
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
    f.onchange = async e => {
        j.jawab[+e.target.name.slice(1)] = +e.target.value;
        if (!(await save())) return;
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
        if (!(await save())) return;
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
    if (PAKAI_API) return hasilKuisApi(qid, segar);
    const u = me(),
        q = db.kuis.find(x => x.id === qid),
        x = db.kuisJ.find(y => y.q === qid && y.s === u.id && y.selesai);
    if (!q || !x) return;
    const tinjau = tinjauanKuisDiizinkan(q) && new Date() >= new Date(q.tutup);
    tampilkanHasil(
        q,
        {
            selesai: x.selesai,
            skor: x.skor,
            benar: benarQ(q, x),
            jumlah: q.soal.length,
            soal: tinjau ? q.soal.map((s, i) => ({ ...s, pilihan: x.jawab[i] })) : null
        },
        segar
    );
};
// Mode API: skor, jumlah benar, dan soal tinjauan (dengan kunci) hanya dikirim server bila boleh dilihat
const hasilKuisApi = async (qid, segar) => {
    const q = db.kuis.find(x => x.id === qid);
    if (!q) return;
    const r = await api('GET', `kuis/${qid}/hasil`);
    if (!r.ok) return flash(r.galat);
    const x = r.data;
    tampilkanHasil(
        q,
        {
            selesai: x.selesai,
            skor: x.skor,
            benar: x.benar,
            jumlah: x.jumlahSoal,
            soal: x.soal?.every(s => 'a' in s) ? [...x.soal].sort((a, b) => a.urutan - b.urutan) : null
        },
        segar
    );
};
// h = { selesai, skor, benar, jumlah, soal: [{ q, o, a, pilihan }] | null bila tinjauan belum/tidak dibuka }
const tampilkanHasil = (q, h, segar) => {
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
                        `Jawaban terkumpul pada ${d(h.selesai)}` +
                        (lihatNilai ? ` · ${h.benar} dari ${h.jumlah} soal benar` : '')
                })
            ),
            tutupB
        ),
        lihatNilai
            ? el(
                  'div',
                  { class: 'kzs card' },
                  el('b', { text: String(h.skor) }),
                  el('small', { text: 'Skor Anda' }),
                  tuntas(h.skor, k)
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
    if (bolehTinjau && selesai && h.soal)
        h.soal.forEach((s, i) => {
            const b = s.pilihan === s.a;
            L.w.append(
                el(
                    'div',
                    { class: 'soal rv' + (b ? ' ok' : '') },
                    el('b', { text: i + 1 + '. ' }),
                    el('span', { text: s.q }),
                    el('small', {
                        text:
                            'Jawaban Anda: ' +
                            (s.pilihan == null ? 'tidak dijawab' : ABCD[s.pilihan] + '. ' + s.o[s.pilihan])
                    }),
                    el('small', { text: 'Kunci: ' + ABCD[s.a] + '. ' + s.o[s.a] })
                )
            );
        });
    tutupB.focus();
};

// Mode API: percobaan, urutan soal, jawaban, dan batas waktu dipegang server. Jawaban dikirim setiap memilih dengan versi
// percobaan; bila tab lain sudah mengubahnya (409), layar dibuka ulang dengan jawaban terbaru dari server.
const kerjakanKuisApi = async (qid, segar) => {
    const u = me(),
        q = db.kuis.find(x => x.id === qid),
        j = db.kuisJ.find(x => x.q === qid && x.s === u.id);
    if (!q) return;
    if (j?.selesai) return hasilKuis(qid, segar);
    if (!j) {
        const status = statusKuis(q, null, new Date());
        if (status !== 'tersedia') {
            if (segar) segar();
            return flash(status === 'terlewat' ? 'Kuis sudah ditutup. Percobaan tidak dimulai.' : 'Kuis belum dibuka.');
        }
        if (
            !(await tanya(
                `Mulai kuis "${q.judul}"? Anda punya ${q.durasi} menit sejak sekarang (paling lambat ${d(q.tutup)}). Waktu tetap berjalan walau halaman ditutup.`
            ))
        )
            return;
    }
    const r = await api('POST', `kuis/${qid}/mulai`);
    if (!r.ok) return flash(r.galat);
    const catat = data => {
        const x = db.kuisJ.find(y => y.q === qid && y.s === u.id);
        const isi = { selesai: data.selesai, skor: data.skor ?? null };
        if (x) Object.assign(x, isi);
        else db.kuisJ.push({ id: qid + ':' + u.id, q: qid, s: u.id, mulai: new Date().toISOString(), ...isi });
    };
    catat(r.data);
    if (r.data.status === 'selesai') return hasilKuis(qid, segar);
    let versi = r.data.versi,
        sibuk = false;
    const soal = r.data.soal,
        n = soal.length,
        jawab = Object.fromEntries(soal.map(s => [s.urutan, s.pilihan])),
        // jam perangkat bisa berbeda dengan server; batas dihitung ulang dengan selisihnya
        akhir = new Date(r.data.batas).getTime() - (new Date(r.data.waktuServer).getTime() - Date.now()),
        k = kelasQ(q),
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
    soal.forEach((s, no) =>
        f.append(
            el(
                'fieldset',
                { class: 'soal bukaPencarianCepat' },
                el('legend', {}, el('b', { text: no + 1 + '.' }), ' ', el('span', { text: s.q })),
                el(
                    'div',
                    { class: 'opsi' },
                    ...s.o.map((t, v) => {
                        const radio = el('input', { type: 'radio', name: 'q' + s.urutan, value: v });
                        radio.checked = s.pilihan === v;
                        return el('label', { class: 'op' }, radio, el('span', { text: ABCD[v] + '. ' + t }));
                    })
                )
            )
        )
    );
    f.append(el('div', { class: 'kzk' }, el('button', { text: 'Kumpulkan jawaban' }), prog));
    L.w.append(f);
    const hit = () =>
        (prog.textContent = `${Object.values(jawab).filter(x => x != null).length} dari ${n} soal terjawab`);
    hit();
    onbeforeunload = () => true;
    const tutup = () => {
        clearInterval(window._kz);
        onbeforeunload = null;
        lepas();
        L.tutup();
    };
    const selesai = (data, pesan) => {
        tutup();
        catat(data);
        if (segar) segar();
        flash(pesan + (data.skor != null ? ` Skor Anda: ${data.skor}` : ''), 1);
        hasilKuisApi(qid, segar);
    };
    // 409: waktu habis (server sudah menutupnya) atau jawaban diubah di tab lain (buka ulang dengan data terbaru)
    const konflik = h => {
        if (h.data?.status === 'selesai') return selesai(h.data, h.galat);
        tutup();
        flash(h.galat);
        kerjakanKuisApi(qid, segar);
    };
    f.onchange = async e => {
        const urutan = +e.target.name.slice(1),
            pilihan = +e.target.value;
        sibuk = true;
        const h = await api('PUT', `kuis/${qid}/jawaban`, { soal: urutan, pilihan, versi });
        sibuk = false;
        if (h.ok) {
            versi = h.data.versi;
            jawab[urutan] = pilihan;
            return hit();
        }
        if (h.status === 409) return konflik(h);
        e.target.checked = false;
        flash(h.galat);
    };
    const kumpul = async otomatis => {
        if (!otomatis) {
            const sisa = Object.values(jawab).filter(x => x == null).length;
            if (
                !(await tanya(
                    sisa
                        ? `Kumpulkan sekarang? Masih ada ${sisa} soal yang belum dijawab.`
                        : 'Kumpulkan jawaban sekarang? Jawaban tidak bisa diubah lagi.'
                ))
            )
                return;
        }
        if (sibuk) return flash('Jawaban terakhir masih disimpan. Coba lagi sebentar.');
        const h = await api('POST', `kuis/${qid}/kumpul`, { versi });
        if (h.ok) return selesai(h.data, otomatis ? 'Waktu habis, jawaban terkumpul otomatis.' : 'Jawaban terkumpul.');
        if (h.status === 409) return konflik(h);
        flash(h.galat);
    };
    keluar.onclick = async () => {
        if (
            await tanya(
                'Keluar dari kuis? Waktu tetap berjalan. Jawaban yang sudah dipilih tersimpan dan Anda bisa melanjutkan sebelum waktu habis.'
            )
        ) {
            tutup();
            if (segar) segar();
        }
    };
    const lepas = trap(L.o, () => keluar.click()),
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
    f.querySelector('input')?.focus();
};
