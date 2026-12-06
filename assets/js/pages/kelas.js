/* Halaman Kelas: kelola kelas (admin/guru), ruang kelas siswa, dan ruang kelas guru. Tampilannya ada di kelas.html */
/* 2 Kelola kelas */
// Data bersama ruang kelas (kelas.html?k=ID): kepala berwarna dan kartu "Tentang kelas"
const rkData = (k, materiMapel) => ({
    gaya: '--h:' + hueMapel(k.mapel),
    sub: k.nama + ' · ' + k.tahun,
    mapel: k.mapel,
    guru: nm(k.guru),
    tahun: k.tahun,
    nSiswa: k.members.length,
    nMateri: materiMapel.length
});
// Ruang kelas guru: pantau progres tiap siswa dan buka jawaban yang perlu dinilai (penilaian tetap di halaman Penilaian)
const ruangGuru = k => {
    const materiMapel = db.materi.filter(m => m.k === k.id),
        tugasMapel = db.tugas.filter(t => t.k === k.id),
        idTugas = tugasMapel.map(t => t.id),
        sub = db.kumpul.filter(x => idTugas.includes(x.t)),
        pend = sub.filter(x => x.st !== 'sudah dinilai').sort((a, b) => String(a.waktu).localeCompare(String(b.waktu)));
    tampil('ruang');
    isi($('#rg'), {
        ...rkData(k, materiMapel),
        ringkas: `${k.members.length} siswa · ${materiMapel.length} materi · ${tugasMapel.length} tugas`,
        nPend: pend.length,
        ketPend: pend.length ? 'jawaban perlu dinilai' : 'Semua jawaban sudah dinilai',
        adaPend: pend.length > 0,
        tugasPertama: pend[0] ? pend[0].t : null,
        adaSiswa: k.members.length > 0
    });
    // Progres tiap siswa -> pola #t-gprogres
    daftar(
        '#gp',
        't-gprogres',
        k.members.map(s => {
            const md = materiMapel.filter(m => m.done.includes(s)).length,
                mine = sub.filter(x => x.s === s),
                jawabanDinilai = mine.filter(x => x.nilai != null),
                jumlahTelat = mine.filter(telat).length;
            return {
                inisial: nm(s)[0],
                nama: nm(s),
                lebar: `width:${materiMapel.length ? (md / materiMapel.length) * 100 : 0}%`,
                materi: `${md}/${materiMapel.length}`,
                tugas: `${mine.length}/${tugasMapel.length}`,
                telat: jumlahTelat ? jumlahTelat + ' terlambat' : '',
                rata: jawabanDinilai.length
                    ? String(Math.round(jawabanDinilai.reduce((a, b) => a + b.nilai, 0) / jawabanDinilai.length))
                    : ''
            };
        })
    );
    // Jawaban yang menunggu nilai -> pola #t-antre
    daftar(
        '#gn',
        't-antre',
        pend.map(x => ({
            nama: nm(x.s),
            info: `${tugasMapel.find(t => t.id === x.t).judul} · dikumpulkan ${d(x.waktu)}`,
            status: stat(x.st),
            tugas: x.t
        }))
    );
    $$('[data-go]').forEach(a => (a.onclick = () => sessionStorage.setItem('k', k.id)));
    $$('[data-pt]').forEach(a => (a.onclick = () => sessionStorage.setItem('t', a.dataset.pt)));
};
// Ruang kelas siswa: materi + semua tugas kelas (status, lampiran soal, tombol kumpulkan); tampilan kosong bila belum ada keduanya
const ruang = k => {
    const u = me(),
        materiMapel = db.materi.filter(m => m.k === k.id),
        dn = materiMapel.filter(m => m.done.includes(u.id)).length,
        pr = materiMapel.length ? Math.round((dn / materiMapel.length) * 100) : 0,
        g = nm(k.guru),
        tugasMapel = db.tugas.filter(t => t.k === k.id).sort((a, b) => a.tenggat.localeCompare(b.tenggat)),
        jawabanSaya = t => db.kumpul.find(x => x.t === t.id && x.s === u.id);
    tampil('ruang');
    isi($('#rs'), {
        ...rkData(k, materiMapel),
        inisial: g[0],
        guruInfo: g + ' · Guru pengampu',
        adaMateri: materiMapel.length > 0,
        persen: pr + '%',
        progres: `${dn} dari ${materiMapel.length} materi selesai`,
        lebar: `width:${pr}%`,
        adaIsi: materiMapel.length + tugasMapel.length > 0
    });
    // Materi kelas -> pola #t-rmateri
    daftar(
        '#rm',
        't-rmateri',
        materiMapel.map(m => {
            const ok = m.done.includes(u.id),
                jenisTautan = m.jenis === 'tautan';
            return {
                id: m.id,
                fileId: idBerkas(m),
                ok,
                ikon: ok ? 'cek' : jenisTautan ? 'tautan' : 'materi',
                judul: m.judul,
                ket: jenisTautan ? 'Tautan video' : 'Berkas · ' + m.src,
                tautan: jenisTautan,
                src: m.src,
                kunci: !ok && !(m.lihat || []).includes(u.id),
                tip: ok
                    ? 'Batalkan tanda selesai'
                    : (m.lihat || []).includes(u.id)
                      ? 'Tandai materi ini selesai'
                      : 'Buka materinya dulu, baru bisa ditandai selesai',
                label: ok ? 'Selesai' : 'Tandai selesai'
            };
        })
    );
    // Tugas kelas -> pola #t-rtugas
    daftar(
        '#rt',
        't-rtugas',
        tugasMapel.map(t => {
            const x = jawabanSaya(t),
                jawabanDinilai = x && x.st === 'sudah dinilai';
            return {
                id: t.id,
                sudah: !!x,
                ikon: x ? 'cek' : 'tugas',
                judul: t.judul,
                info: `Tenggat ${d(t.tenggat)}${jawabanDinilai ? ` · Nilai ${x.nilai}/${t.max}` : ''}`,
                desk: t.desk,
                file: t.file,
                fileId: idBerkas(t),
                status: statusTugas(t, x),
                bisaKumpul: !alasanKunciJawaban(t, x),
                batasUlang: x ? t.tenggat : null,
                link: 'tugas.html#item=' + encodeURIComponent(t.id),
                label: x ? 'Kumpulkan ulang' : 'Kumpulkan'
            };
        })
    );
    pantauTenggatUlang($('#rt'));
    $$('[data-o]').forEach(
        a =>
            (a.onclick = e => {
                e.preventDefault();
                openF(a.dataset.o, a.dataset.fn);
            })
    );
    $$('[data-lihat]').forEach(a => a.addEventListener('click', () => lihatM(a.dataset.lihat, () => ruang(k))));
    $$('[data-t]').forEach(
        b =>
            (b.onclick = async () => {
                const m = db.materi.find(x => x.id === b.dataset.t);
                m.done = m.done.includes(u.id) ? m.done.filter(x => x !== u.id) : [...m.done, u.id];
                if (!(await save())) return;
                ruang(k);
            })
    );
};
P.kelas = () => {
    tutupModal();
    const u = me(),
        daftarMapel = mapelSaya(),
        semuaSiswa = db.users.filter(x => x.r === 'siswa');
    const q = u.r !== 'admin' && new URLSearchParams(location.search).get('k'),
        mapelDibuka = q && daftarMapel.find(x => x.id === q);
    if (mapelDibuka) return u.r === 'guru' ? ruangGuru(mapelDibuka) : ruang(mapelDibuka);
    if (q) flash('Kelas itu tidak ditemukan atau Anda tidak punya akses ke sana.');
    // Siswa: kartu kelas yang diikuti -> pola #t-kcard
    if (u.r === 'siswa') {
        tampil('kartu');
        daftar('#kg', 't-kcard', daftarMapel.map(kcard));
        return;
    }
    // Admin & guru: tabel kelola kelas -> pola #t-kelas, tiap siswa di dalamnya -> pola #t-chip
    tampil('kelola');
    const pilihGuru = $('#gr');
    if (pilihGuru) {
        const G = db.users.filter(x => x.r === 'guru');
        pilihGuru.replaceChildren(
            new Option(G.length ? 'Pilih guru pengampu' : 'Belum ada akun guru. Buat dulu di Data Pengguna', ''),
            ...G.map(g => new Option(g.n, g.id))
        );
    }
    const pilihRombel = $('#rb');
    if (pilihRombel)
        pilihRombel.replaceChildren(
            new Option('Tanpa kelas (siswa diatur manual, mis. peminatan)', ''),
            ...db.rombel.map(
                r =>
                    new Option(
                        r.nama +
                            ' · ' +
                            r.members.length +
                            ' siswa' +
                            (r.tahun === db.set.tahun ? '' : ' · ' + r.tahun),
                        r.id
                    )
            )
        );
    // kelas semester aktif dulu, lalu kelas semester lain (arsip). Guru hanya melihat dan masuk; membuat/mengubah/menghapus khusus admin.
    const isAdmin = u.r === 'admin';
    // Filter admin (pilihan disimpan selama sesi): kelas, guru, semester (bawaan: semester aktif), dan kata kunci mapel
    let V = daftarMapel;
    if (isAdmin) {
        const S = sessionStorage,
            isiSel = (id, ops, key, awal = '') => {
                const e = $('#' + id);
                let v = S.getItem(key) ?? awal;
                if (!ops.some(o => o[0] === v)) v = '';
                e.replaceChildren(...ops.map(([x, t]) => new Option(t, x, false, x === v)));
                e.value = v;
                e.onchange = () => {
                    S.setItem(key, e.value);
                    P.kelas();
                };
                return v;
            };
        const sem = `${db.set.sem} ${db.set.tahun}`,
            semua = [...new Set(daftarMapel.map(k => `${k.sem || db.set.sem} ${k.tahun}`))];
        const filterKelas = isiSel(
                'fkl',
                [['', 'Semua kelas'], ...[...new Set(daftarMapel.map(k => k.nama))].sort().map(n => [n, n])],
                'fkl'
            ),
            filterGuru = isiSel(
                'fgr',
                [
                    ['', 'Semua guru'],
                    ...db.users
                        .filter(x => x.r === 'guru')
                        .sort((a, b) => a.n.localeCompare(b.n))
                        .map(g => [g.id, g.n])
                ],
                'fgr'
            ),
            filterSemester = isiSel(
                'fsm',
                [
                    ['', 'Semua semester'],
                    ...semua
                        .sort()
                        .reverse()
                        .map(x => [x, 'Semester ' + x + (x === sem ? ' (aktif)' : '')])
                ],
                'fsm',
                sem
            ),
            q = $('#fq').value.trim().toLowerCase();
        $('#fq').oninput = () => P.kelas();
        V = daftarMapel.filter(
            k =>
                (!filterKelas || k.nama === filterKelas) &&
                (!filterGuru || k.guru === filterGuru) &&
                (!filterSemester || `${k.sem || db.set.sem} ${k.tahun}` === filterSemester) &&
                (!q || k.mapel.toLowerCase().includes(q))
        );
        $('#fjm').textContent = `${V.length} dari ${daftarMapel.length} mata pelajaran`;
    }
    daftar(
        '#rows',
        't-kelas',
        [...V]
            .sort((a, b) => aktif(b) - aktif(a) || a.nama.localeCompare(b.nama) || a.mapel.localeCompare(b.mapel))
            .map(k => ({
                id: k.id,
                nama: k.nama,
                link: u.r === 'guru' ? 'kelas.html?k=' + encodeURIComponent(k.id) : null,
                mapel: k.mapel,
                guru: nm(k.guru),
                tahun: `${k.sem || db.set.sem} ${k.tahun}`,
                aktif: aktif(k),
                kkm: 'KKM ' + kkm(k),
                admin: isAdmin,
                labelPilih: `Pilih ${k.mapel} ${k.nama}`,
                // kelas rombel: anggota mengikuti rombel, jadi cukup ditampilkan jumlahnya (bukan 36 chip nama)
                anggota:
                    k.rombel && cariRombel(k.rombel)
                        ? `${k.members.length} siswa · semua siswa kelas ${cariRombel(k.rombel).nama}`
                        : !isAdmin
                          ? k.members.length + ' siswa'
                          : k.members.length
                            ? k.members.map(m =>
                                  pola('t-chip', {
                                      id: m,
                                      kelas: k.id,
                                      nama: nm(m),
                                      admin: isAdmin,
                                      labelKeluar: 'Keluarkan ' + nm(m)
                                  })
                              )
                            : '-',
                bisaDaftar: isAdmin && !(k.rombel && cariRombel(k.rombel)),
                calon: [
                    new Option('+ Daftarkan siswa', ''),
                    ...semuaSiswa.filter(x => !k.members.includes(x.id)).map(x => new Option(x.n, x.id))
                ]
            }))
    );
    if (!isAdmin) return;
    // nilai bawaan form mata pelajaran baru (dipulihkan oleh form.reset()): semester aktif dan KKM 75
    $('#th').defaultValue = db.set.tahun;
    $('#kk').defaultValue = 75;
    $$('#sm option').forEach(o => (o.defaultSelected = o.value === db.set.sem));
    if ($('#mdz')) dzBind($('#mdz'));
    $('#f').onsubmit = async e => {
        e.preventDefault();
        const id = $('#id').value,
            o = {
                nama: $('#nama').value.trim(),
                mapel: $('#mapel').value.trim(),
                tahun: $('#th').value.trim(),
                sem: $('#sm').value,
                kkm: Math.min(100, Math.max(1, +$('#kk').value || 75))
            };
        if (u.r === 'admin') {
            o.guru = $('#gr').value;
            o.rombel = $('#rb').value || undefined;
        }
        const mapelLama = db.classes.find(k => k.id === id);
        // Pada mapel baru, nama kelas yang cocok dapat mengisi rombel secara otomatis.
        if (!o.rombel && !mapelLama) {
            const r = db.rombel.find(r => r.tahun === o.tahun && r.nama.toLowerCase() === o.nama.toLowerCase());
            if (r) o.rombel = r.id;
        }
        const ganda = cariMapelGanda(o, id);
        if (ganda)
            return sorotKolom(
                $('#mapel'),
                `${ganda.mapel} untuk ${ganda.nama} sudah ada pada semester ${periodeMapel(ganda).reverse().join(' ')}. Ubah mata pelajaran yang sudah ada bila ingin mengganti guru.`
            );
        const guruLama = mapelLama?.guru;
        const [tahunLama, semLama] = periodeMapel(mapelLama || o),
            pindahPeriode = o.tahun !== tahunLama || o.sem !== semLama,
            pindahRombel = mapelLama && o.rombel !== (mapelLama.rombel || undefined);
        if (mapelLama && (pindahPeriode || pindahRombel)) {
            const tugasMapel = new Set(db.tugas.filter(t => t.k === id).map(t => t.id)),
                kuisMapel = new Set(db.kuis.filter(q => q.k === id).map(q => q.id));
            if (
                db.kumpul.some(x => tugasMapel.has(x.t)) ||
                db.kuisJ.some(x => kuisMapel.has(x.q)) ||
                db.presensi.some(p => p.k === id) ||
                db.materi.some(m => m.k === id && (m.done?.length || m.lihat?.length))
            )
                return sorotKolom(
                    $(pindahRombel ? '#rb' : o.tahun !== tahunLama ? '#th' : '#sm'),
                    'Mata pelajaran ini sudah punya riwayat belajar. Buat mata pelajaran baru untuk kelas atau periode tujuan.'
                );
        }
        if (o.rombel && cariRombel(o.rombel)?.tahun !== o.tahun)
            return sorotKolom($('#rb'), 'Pilih kelas dengan tahun ajaran yang sama dengan mata pelajaran.');
        // Materi awal (admin): divalidasi dulu dengan aturan yang sama seperti menu Materi, agar kelas tidak tersimpan setengah jadi
        const berkasMateri = $('#mf') && $('#mf').files[0],
            tautanMateri = $('#mu') ? lengkapiTautan($('#mu').value) : '';
        if (berkasMateri && !berkasValid(berkasMateri))
            return sorotKolom($('#mf'), 'Format atau ukuran berkas materi tidak valid (' + FMT.teks + ').');
        if (tautanMateri && !/^https?:\/\//i.test(tautanMateri))
            return sorotKolom($('#mu'), 'Tautan video harus diawali http:// atau https://.');
        if (PAKAI_API) {
            // riwayat belajar, jadwal, dan bentrok diperiksa server; berkas materi ikut dalam satu permintaan
            const isi = new FormData();
            const kolom = { ...o, guru: o.guru || '', rombel: o.rombel || '', tautan: tautanMateri };
            for (const [k, v] of Object.entries(kolom)) isi.append(k, v);
            if (berkasMateri) isi.append('materi', berkasMateri);
            if (mapelLama) {
                isi.append('versi', mapelLama.versi);
                isi.append('_method', 'PUT');
            }
            const hasil = await api('POST', 'mapel' + (mapelLama ? '/' + id : ''), isi);
            if (hasil.status === 409) return segarkanHalaman(hasil.galat, 0);
            if (!hasil.ok)
                return tampilkanGalat(hasil, {
                    nama: '#nama',
                    mapel: '#mapel',
                    tahun: '#th',
                    sem: '#sm',
                    guru: '#gr',
                    rombel: '#rb',
                    tautan: '#mu',
                    materi: '#mf'
                });
            const { materi, rombel } = hasil.data;
            return segarkanHalaman(
                (materi ? `Mata pelajaran disimpan dengan ${materi} materi awal.` : 'Mata pelajaran disimpan.') +
                    (rombel ? ` Siswa kelas ${rombel} otomatis terdaftar.` : '')
            );
        }
        const jadwalMapel = db.jadwal.filter(j => j.k === id);
        if (mapelLama && jadwalMapel.length) {
            let kolom = '';
            if (pindahRombel || jadwalMapel.some(j => j.r !== rombelJadwal(j, o))) kolom = '#rb';
            else if (o.tahun !== tahunLama) kolom = '#th';
            else if (o.sem !== semLama) kolom = '#sm';
            else if (o.guru !== mapelLama.guru) kolom = '#gr';
            const mapel = new Map(db.classes.map(k => [k.id, k]));
            mapel.set(id, o);
            for (const j of jadwalMapel) {
                const r = cariRombel(rombelJadwal(j, o));
                if (r?.tahun !== o.tahun || !mapelUntukRombel({ ...o, members: mapelLama.members }, r))
                    return sorotKolom($('#rb'), 'Pilih kelas yang sesuai untuk jadwal mata pelajaran ini.');
                if (!kolom) continue;
                const bentrok = bentrokJadwal(j, o, mapel);
                if (bentrok) {
                    const { slot, mapel: k, sekelas } = bentrok;
                    return sorotKolom(
                        $(kolom),
                        `${sekelas ? 'Kelas ini sudah dijadwalkan untuk ' : nm(o.guru) + ' sudah mengajar '}${k.mapel} di ${k.nama} pada ${HARI[slot.hari]} ${slot.mulai}–${slot.selesai}, bentrok dengan jadwal mata pelajaran ini.`
                    );
                }
            }
        }
        if (o.rombel && (!mapelLama || pindahRombel || pindahPeriode))
            o.members = [...anggotaPerSemester(cariRombel(o.rombel), o.sem)];
        // berkas disimpan dulu: kalau gagal, data belum diubah sama sekali
        const idMateri = berkasMateri && uid('m'),
            ruangBerkas = db.ruangBerkas;
        if (berkasMateri)
            try {
                await fput(idMateri, berkasMateri, ruangBerkas);
            } catch {
                return flash('Berkas materi gagal disimpan, jadi mata pelajaran belum disimpan. Coba lagi.');
            }
        const idMapel = id || uid('k');
        if (mapelLama) Object.assign(mapelLama, o);
        else db.classes.push({ id: idMapel, guru: u.r === 'guru' ? u.id : o.guru, members: [], ...o });
        if (o.rombel) jadwalMapel.forEach(j => (j.r = o.rombel));
        const guruBaru = db.classes.find(k => k.id === idMapel).guru;
        if (guruBaru && guruBaru !== guruLama && guruBaru !== u.id)
            notify(guruBaru, `Anda mengampu ${o.mapel} di ${o.nama}`, 'kelas');
        let nm2 = 0;
        if (berkasMateri) {
            db.materi.push({
                id: idMateri,
                k: idMapel,
                done: [],
                judul: berkasMateri.name.replace(/\.[^.]+$/, ''),
                jenis: 'berkas',
                src: berkasMateri.name
            });
            nm2++;
        }
        if (tautanMateri) {
            db.materi.push({
                id: uid('m'),
                k: idMapel,
                done: [],
                judul: 'Video pembelajaran',
                jenis: 'tautan',
                src: tautanMateri
            });
            nm2++;
        }
        if (!(await save({ batalkan: idMateri ? () => fdel(idMateri, ruangBerkas) : undefined }))) return;
        P.kelas();
        flash(
            (nm2 ? `Mata pelajaran disimpan dengan ${nm2} materi awal.` : 'Mata pelajaran disimpan.') +
                (o.rombel ? ` Siswa kelas ${cariRombel(o.rombel).nama} otomatis terdaftar.` : ''),
            1
        );
    };
    $$('[data-e]').forEach(
        b =>
            (b.onclick = () => {
                const k = db.classes.find(x => x.id === b.dataset.e);
                bukaModal($('#f'), 1);
                $('#id').value = k.id;
                $('#nama').value = k.nama;
                $('#mapel').value = k.mapel;
                const [tahun, semester] = periodeMapel(k);
                $('#th').value = tahun;
                $('#sm').value = semester;
                $('#kk').value = kkm(k);
                if ($('#gr')) $('#gr').value = k.guru;
                if ($('#rb')) $('#rb').value = k.rombel || '';
            })
    );
    // memilih rombel mengisi nama kelas dengan nama rombel
    if (pilihRombel)
        pilihRombel.onchange = () => {
            const r = cariRombel(pilihRombel.value);
            if (r) $('#nama').value = r.nama;
        };
    // Hapus satu mata pelajaran beserta isinya: jawaban siswa, berkas (materi, lampiran soal, jawaban), kuis, presensi, jadwal,
    // dan notifikasinya ikut dibersihkan agar tidak jadi data yatim
    const hapusMapel = k => {
        const idTugas = db.tugas.filter(t => t.k === k).map(t => t.id),
            idKuis = db.kuis.filter(q => q.k === k).map(q => q.id);
        const berkas = [
            ...db.materi.filter(m => m.k === k && m.jenis === 'berkas').map(idBerkas),
            ...db.tugas.filter(t => t.k === k && t.file).map(idBerkas),
            ...db.kumpul.filter(x => x.file && idTugas.includes(x.t)).map(idBerkas)
        ];
        db.classes = db.classes.filter(x => x.id !== k);
        ['materi', 'tugas', 'forum', 'kuis', 'presensi', 'jadwal'].forEach(t => (db[t] = db[t].filter(x => x.k !== k)));
        db.kumpul = db.kumpul.filter(x => !idTugas.includes(x.t));
        db.kuisJ = db.kuisJ.filter(x => !idKuis.includes(x.q));
        db.notif = db.notif.filter(n => n.k !== k);
        return berkas;
    };
    const ISI =
        'Materi, tugas, kuis, presensi, jadwal, jawaban dan nilai siswa, serta postingannya ikut terhapus. Tindakan ini tidak bisa dibatalkan.';
    // Hapus banyak sekaligus: centang baris (atau "pilih semua" di kepala tabel untuk semua yang sedang tampil)
    // Kolom centang hanya muncul setelah admin menekan "Pilih untuk dihapus", agar tidak ada yang tercentang tanpa sengaja
    const pk = () => $$('[data-pk]'),
        dipilih = () => pk().filter(c => c.checked),
        tombolHapusBanyak = $('#hb'),
        pilihSemua = $('#pa'),
        tombolModePilih = $('#mp'),
        tabelMapel = $('.kt');
    const segarPilih = () => {
        const n = dipilih().length,
            on = !!P.kelas.pilih;
        tabelMapel.classList.toggle('pilih', on);
        tombolModePilih.textContent = on ? 'Batal' : 'Hapus mata pelajaran';
        tombolHapusBanyak.hidden = !on;
        tombolHapusBanyak.disabled = !n;
        tombolHapusBanyak.textContent = n ? `Hapus (${n})` : 'Centang mapel di tabel';
        pilihSemua.checked = n > 0 && n === pk().length;
        pilihSemua.indeterminate = n > 0 && n < pk().length;
    };
    tombolModePilih.onclick = () => {
        P.kelas.pilih = !P.kelas.pilih;
        pk().forEach(c => (c.checked = false));
        segarPilih();
        if (P.kelas.pilih && pk()[0]) pk()[0].focus();
    };
    pk().forEach(c => (c.onchange = segarPilih));
    pilihSemua.onchange = () => {
        pk().forEach(c => (c.checked = pilihSemua.checked));
        segarPilih();
    };
    segarPilih();
    tombolHapusBanyak.onclick = async () => {
        const D = dipilih().map(c => db.classes.find(x => x.id === c.dataset.pk)),
            daftarNama =
                D.slice(0, 5)
                    .map(k => `${k.mapel} ${k.nama}`)
                    .join(', ') + (D.length > 5 ? `, dan ${D.length - 5} lainnya` : '');
        if (
            !(await tanya(
                D.length === 1
                    ? `Hapus mata pelajaran ${daftarNama}? ${ISI}`
                    : `Hapus ${D.length} mata pelajaran? ${daftarNama}. ${ISI}`
            ))
        )
            return;
        if (PAKAI_API) {
            const hasil = await api('DELETE', 'mapel', { id: D.map(k => k.id) });
            if (!hasil.ok) return flash(hasil.galat);
            P.kelas.pilih = false;
            return segarkanHalaman(`${D.length} mata pelajaran dihapus.`);
        }
        const berkas = D.flatMap(k => hapusMapel(k.id));
        P.kelas.pilih = false;
        if (!(await save())) return;
        berkas.forEach(id => fdel(id));
        P.kelas();
        flash(`${D.length} mata pelajaran dihapus.`, 1);
    };
    $$('[data-a]').forEach(
        s =>
            (s.onchange = async () => {
                if (!s.value) return;
                const k = db.classes.find(x => x.id === s.dataset.a);
                if (PAKAI_API) {
                    const hasil = await api('POST', `mapel/${k.id}/anggota/${s.value}`);
                    return hasil.ok ? segarkanHalaman('Siswa didaftarkan.') : flash(hasil.galat);
                }
                k.members.push(s.value);
                if (!(await save())) return;
                P.kelas();
                flash('Siswa didaftarkan.', 1);
            })
    );
    $$('[data-m]').forEach(
        b =>
            (b.onclick = async () => {
                if (!(await tanya(`Keluarkan ${nm(b.dataset.m)} dari kelas ini?`))) return;
                const k = db.classes.find(x => x.id === b.dataset.k);
                if (PAKAI_API) {
                    const hasil = await api('DELETE', `mapel/${k.id}/anggota/${b.dataset.m}`);
                    return hasil.ok ? segarkanHalaman('Siswa dikeluarkan dari kelas.') : flash(hasil.galat);
                }
                k.members = k.members.filter(m => m !== b.dataset.m);
                if (!(await save())) return;
                P.kelas();
                flash('Siswa dikeluarkan dari kelas.', 1);
            })
    );
    // Admin: pindahkan siswa ke kelas lain (mis. salah input). Tombol "Pindah" berubah jadi pilihan kelas tujuan.
    $$('[data-mv]').forEach(
        b =>
            (b.onclick = () => {
                const s = b.dataset.mv,
                    from = db.classes.find(x => x.id === b.dataset.k),
                    mapelTujuan = db.classes.filter(x => x.id !== from.id && !x.rombel && !x.members.includes(s));
                if (!mapelTujuan.length)
                    return flash(
                        `Tidak ada kelas tujuan: ${nm(s)} sudah terdaftar di semua kelas lain, atau belum ada kelas lain.`
                    );
                const pilihTujuan = document.createElement('select');
                pilihTujuan.setAttribute('aria-label', `Kelas tujuan untuk ${nm(s)}`);
                pilihTujuan.append(
                    new Option('Pindahkan ke...', ''),
                    ...mapelTujuan.map(x => new Option(x.nama + ' - ' + x.mapel, x.id))
                );
                b.replaceWith(pilihTujuan);
                pilihTujuan.focus();
                pilihTujuan.onchange = async () => {
                    const mapelTerpilih = db.classes.find(x => x.id === pilihTujuan.value);
                    if (
                        !mapelTerpilih ||
                        !(await tanya(
                            `Pindahkan ${nm(s)} dari ${from.nama} - ${from.mapel} ke ${mapelTerpilih.nama} - ${mapelTerpilih.mapel}?`
                        ))
                    )
                        return P.kelas();
                    const pesan = `${nm(s)} dipindahkan ke ${mapelTerpilih.nama} - ${mapelTerpilih.mapel}.`;
                    if (PAKAI_API) {
                        const hasil = await api('POST', `mapel/${from.id}/anggota/${s}/pindah`, {
                            ke: mapelTerpilih.id
                        });
                        if (hasil.ok) return segarkanHalaman(pesan);
                        P.kelas();
                        return flash(hasil.galat);
                    }
                    from.members = from.members.filter(m => m !== s);
                    mapelTerpilih.members.push(s);
                    if (!(await save())) return;
                    P.kelas();
                    flash(pesan, 1);
                };
            })
    );
};
