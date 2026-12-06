/* Halaman Penilaian: guru memberi nilai dan umpan balik (satu per satu atau sekaligus), membuka jawaban, dan berkomentar. Tampilannya ada di penilaian.html */
const drafPenilaian = new Map();
// N1: dicek lagi saat menyimpan, karena oninput tidak terpicu untuk isian otomatis browser
const nilaiSah = (v, t) => v !== '' && Number.isInteger(+v) && +v >= 0 && +v <= t.max;
// Simpan nilai satu jawaban lalu kabari siswa dan orang tuanya
const beriNilai = (x, t, v, fb) => {
    const baru = x.nilai !== +v,
        fbBerubah = fb !== (x.fb || ''),
        fbBaru = !!fb && fbBerubah;
    if (baru || fbBerubah) x.dinilaiPada = new Date().toISOString();
    x.nilai = +v;
    x.fb = fb;
    x.st = 'sudah dinilai';
    if (baru) {
        // nilai maksimal ikut disebut: 45 dari 50 berbeda jauh dengan 45 dari 100
        const skor = `${x.nilai}/${t.max || 100}`;
        notify(x.s, `Nilai tugas "${t.judul}": ${skor}`, 'riwayat');
        ortuDari(x.s).forEach(o => notify(o.id, `${nm(x.s)} mendapat nilai ${skor} untuk "${t.judul}"`, 'riwayat'));
    } else if (fbBaru) notify(x.s, `Umpan balik baru untuk tugas "${t.judul}"`, 'riwayat');
    return { nilai: baru, fb: !baru && fbBaru }; // fb hanya bila nilainya tetap: notifikasi nilai sudah mencakup umpan balik
};
P.penilaian = () => {
    const daftarMapel = mapelSaya(),
        tugasGuru = db.tugas.filter(t => daftarMapel.some(k => k.id === t.k)),
        pilihTugas = $('#ts'),
        kelasTugas = t => daftarMapel.find(k => k.id === t.k);
    let idTugas = sessionStorage.getItem('t');
    if (!tugasGuru.find(t => t.id === idTugas)) idTugas = tugasGuru[0] && tugasGuru[0].id;
    const t = tugasGuru.find(x => x.id === idTugas);
    // Pemilih tugas (dengan nama kelasnya, karena satu guru bisa punya tugas berjudul sama di beberapa rombel)
    pilihTugas.replaceChildren(
        ...tugasGuru.map(
            x => new Option(`${x.judul} · ${kelasTugas(x).mapel} ${kelasTugas(x).nama}`, x.id, false, x.id === idTugas)
        )
    );
    pilihTugas.hidden = !tugasGuru.length;
    $$('[data-kosong="ts"]').forEach(e => (e.hidden = tugasGuru.length > 0));
    $$('[data-berisi="ts"]').forEach(e => (e.hidden = !tugasGuru.length));
    $('#mx').textContent = t ? t.max : 100;
    if (!t) {
        daftar('#rows', 't-nilai', []);
        $('#rk').textContent = '';
        $('#blmc').hidden = true;
        return;
    }
    const k = kelasTugas(t),
        jawabanMasuk = db.kumpul.filter(x => x.t === idTugas).sort((a, b) => nm(a.s).localeCompare(nm(b.s))),
        sudahKumpul = new Set(jawabanMasuk.map(x => x.s)),
        belumKumpul = k.members.filter(s => !sudahKumpul.has(s)),
        sudahDinilai = jawabanMasuk.filter(x => x.nilai != null);
    $('#rk').textContent =
        `Tenggat ${d(t.tenggat)} · ${sudahKumpul.size} dari ${sudahKumpul.size + belumKumpul.length} siswa mengumpulkan · ${sudahDinilai.length} sudah dinilai` +
        (sudahDinilai.length ? ` · rata-rata ${rata(sudahDinilai.map(n100))} (skala 100, KKM ${kkm(k)})` : '');
    // Data tiap jawaban -> pola #t-nilai
    daftar(
        '#rows',
        't-nilai',
        jawabanMasuk.map(x => ({
            id: x.id,
            siswa: nm(x.s),
            file: x.file,
            fileId: idBerkas(x),
            teks: x.teks,
            link: x.link,
            waktu: d(x.waktu),
            status: statK(x),
            max: t.max,
            nilai: x.nilai,
            fb: x.fb,
            kkm: x.nilai != null ? tuntas(n100(x), k) : '',
            nKom: 'Komentar' + ((x.kom || []).length ? ` (${x.kom.length})` : ''),
            labelNilai: 'Nilai untuk ' + nm(x.s),
            labelFb: 'Umpan balik untuk ' + nm(x.s)
        }))
    );
    // Siswa yang belum mengumpulkan
    $('#blmc').hidden = !belumKumpul.length;
    $('#blmj').textContent =
        `Belum mengumpulkan (${belumKumpul.length})` +
        (new Date(t.tenggat) < new Date() ? ' · tenggat sudah lewat' : '');
    daftar(
        '#blm',
        't-blm',
        belumKumpul.map(s => ({ nama: nm(s) }))
    );
    $$('[data-o]').forEach(
        a =>
            (a.onclick = e => {
                e.preventDefault();
                openF(a.dataset.o, a.dataset.fn);
            })
    );
    $$('[data-km]').forEach(b => (b.onclick = () => komentar(b.dataset.km, P.penilaian)));
    // Simpan draf di halaman ini sementara guru berpindah tugas atau menyimpan baris lain.
    const inputNilai = id => $('[data-n="' + id + '"]'),
        inputFb = id => $('[data-f="' + id + '"]');
    const catatDraf = x => {
        const nilai = inputNilai(x.id).value,
            fb = inputFb(x.id).value;
        if (nilai === String(x.nilai ?? '') && fb === (x.fb || '')) drafPenilaian.delete(x.id);
        else drafPenilaian.set(x.id, { nilai, fb });
    };
    for (const x of jawabanMasuk) {
        const nilai = inputNilai(x.id),
            fb = inputFb(x.id),
            draf = drafPenilaian.get(x.id);
        if (draf) {
            nilai.value = draf.nilai;
            fb.value = draf.fb;
        }
        nilai.oninput = () => {
            // tidak dipotong diam-diam (450 menjadi 50 menyembunyikan salah ketik); kolomnya disorot
            if (nilai.value !== '' && !nilaiSah(nilai.value, t))
                sorotKolom(nilai, `Nilai harus bilangan bulat 0 sampai ${t.max}.`);
            else bersihkanSorot(nilai);
            catatDraf(x);
        };
        fb.oninput = () => catatDraf(x);
    }
    pilihTugas.onchange = e => {
        jawabanMasuk.forEach(catatDraf);
        sessionStorage.setItem('t', e.target.value);
        // mode API: jawaban tugas yang baru dipilih dimuat dulu dari server
        if (PAKAI_API) muatData.penilaian().then(P.penilaian, err => flash(err.message));
        else P.penilaian();
    };
    // Mode API: hasil simpan dari server; 409 memuat ulang data (draf tetap disimpan), 422 menyorot kolom nilai
    const hasilSimpan = (hasil, kolom, pesan) => {
        if (hasil.status === 409) return segarkanHalaman(hasil.galat, 0);
        if (!hasil.ok) return kolom && hasil.status === 422 ? sorotKolom(kolom, hasil.galat) : flash(hasil.galat);
        return segarkanHalaman(pesan);
    };
    $$('[data-s]').forEach(
        b =>
            (b.onclick = async () => {
                const x = jawabanMasuk.find(y => y.id === b.dataset.s),
                    v = inputNilai(x.id).value;
                if (!nilaiSah(v, t))
                    return sorotKolom(inputNilai(x.id), `Isi nilai bilangan bulat 0 sampai ${t.max} untuk ${nm(x.s)}.`);
                jawabanMasuk.forEach(catatDraf);
                if (PAKAI_API) {
                    const fb = inputFb(x.id).value.trim(),
                        nilaiBaru = x.nilai !== +v,
                        fbBaru = !nilaiBaru && !!fb && fb !== (x.fb || ''),
                        hasil = await api('PUT', `jawaban/${x.id}/nilai`, { nilai: +v, fb, versi: x.versi });
                    if (hasil.ok) drafPenilaian.delete(x.id);
                    return hasilSimpan(
                        hasil,
                        inputNilai(x.id),
                        nilaiBaru
                            ? `Nilai ${nm(x.s)} disimpan dan notifikasi dikirim.`
                            : fbBaru
                              ? `Umpan balik untuk ${nm(x.s)} disimpan dan notifikasi dikirim.`
                              : `Penilaian ${nm(x.s)} disimpan.`
                    );
                }
                const ubah = beriNilai(x, t, v, inputFb(x.id).value.trim());
                if (!(await save())) return;
                drafPenilaian.delete(x.id);
                P.penilaian();
                flash(
                    ubah.nilai
                        ? `Nilai ${nm(x.s)} disimpan dan notifikasi dikirim.`
                        : ubah.fb
                          ? `Umpan balik untuk ${nm(x.s)} disimpan dan notifikasi dikirim.`
                          : `Penilaian ${nm(x.s)} disimpan.`,
                    1
                );
            })
    );
    // Simpan semua baris yang nilainya terisi dan berubah
    $('#sa').onclick = async () => {
        const jawabanBerubah = jawabanMasuk.filter(x => {
            const v = inputNilai(x.id).value,
                fb = inputFb(x.id).value.trim();
            return v !== '' && (+v !== x.nilai || fb !== (x.fb || ''));
        });
        if (!jawabanBerubah.length) return flash('Tidak ada nilai baru atau perubahan untuk disimpan.');
        const salah = jawabanBerubah.find(x => !nilaiSah(inputNilai(x.id).value, t));
        if (salah)
            return sorotKolom(inputNilai(salah.id), `Isi nilai bilangan bulat 0 sampai ${t.max} untuk ${nm(salah.s)}.`);
        jawabanMasuk.forEach(catatDraf);
        let nNilai = 0,
            nFb = 0;
        if (PAKAI_API) {
            const hasil = await api('PUT', `tugas/${t.id}/nilai`, {
                nilai: jawabanBerubah.map(x => ({
                    id: x.id,
                    nilai: +inputNilai(x.id).value,
                    fb: inputFb(x.id).value.trim(),
                    versi: x.versi
                }))
            });
            if (!hasil.ok) return hasilSimpan(hasil);
            jawabanBerubah.forEach(x => drafPenilaian.delete(x.id));
            ({ nilai: nNilai, fb: nFb } = hasil.data.berubah);
        } else {
            for (const x of jawabanBerubah) {
                const ubah = beriNilai(x, t, inputNilai(x.id).value, inputFb(x.id).value.trim());
                nNilai += ubah.nilai;
                nFb += ubah.fb;
            }
            if (!(await save())) return;
            jawabanBerubah.forEach(x => drafPenilaian.delete(x.id));
        }
        const kabar = [nNilai && `${nNilai} nilai berubah`, nFb && `${nFb} umpan balik baru`]
            .filter(Boolean)
            .join(' dan ');
        const pesan =
            `Penilaian untuk ${jawabanBerubah.length} siswa disimpan.` +
            (kabar ? ` Notifikasi dikirim untuk ${kabar}.` : '');
        if (PAKAI_API) return segarkanHalaman(pesan);
        P.penilaian();
        flash(pesan, 1);
    };
    // Unduh semua berkas jawaban, diberi nama siswa agar mudah diarsip
    $('#ua').onclick = async () => {
        // mode API: server mengemas semua berkas jawaban dalam satu ZIP
        if (PAKAI_API) {
            if (!jawabanMasuk.some(x => x.file)) return flash('Belum ada berkas jawaban untuk tugas ini.');
            const a = document.createElement('a');
            a.href = `/api/tugas/${encodeURIComponent(t.id)}/berkas.zip`;
            a.download = '';
            a.click();
            return flash('Semua berkas jawaban diunduh dalam satu ZIP.', 1);
        }
        let n = 0;
        for (const x of jawabanMasuk.filter(y => y.file)) {
            const b = await fget(idBerkas(x)).catch(() => null);
            if (!b) continue;
            const a = document.createElement('a');
            a.href = URL.createObjectURL(b);
            a.download = `${nm(x.s)} - ${x.file}`;
            a.click();
            n++;
            await new Promise(r => setTimeout(r, 300));
        }
        flash(n ? `${n} berkas jawaban diunduh.` : 'Belum ada berkas jawaban yang tersimpan di browser ini.', n > 0);
    };
};
