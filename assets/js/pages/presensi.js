/* Halaman Presensi: guru mengisi kehadiran tiap pertemuan; siswa dan orang tua melihat riwayatnya. Tampilannya ada di presensi.html
   Data: db.presensi = { id, k, slot?, jam?: { mulai, selesai }, tgl: 'YYYY-MM-DD', topik, data: { idSiswa: 'H'|'S'|'I'|'A' }, ket: { idSiswa: 'keterangan' } } */
const tglIni = () => new Date().toLocaleDateString('sv'); // YYYY-MM-DD menurut jam lokal
const tglP = t =>
    new Date(t + 'T00:00').toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });
const hitungP = (L, s) => {
    const c = { H: 0, S: 0, I: 0, A: 0 };
    L.forEach(p => {
        const v = s ? p.data[s] : null;
        if (v) c[v]++;
        else if (!s) Object.values(p.data).forEach(x => c[x]++);
    });
    return c;
};
const persenP = c => {
    const t = c.H + c.S + c.I + c.A;
    return t ? Math.round((c.H / t) * 100) : null;
};
// ----- Siswa & orang tua: kartu identitas, pilihan tahun akademik, rekap per mapel (buka-tutup), dan panel detail pertemuan -----
const STATUS_KARTU = { H: ['HADIR', 'dps h'], S: ['SAKIT', 'dps s'], I: ['IZIN', 'dps s'], A: ['ALPA', 'dps a'] };
// Kartu mapel dibagi ke lajur tetap (kiri ke kanan, lalu baris berikutnya). Membuka satu kartu hanya memanjangkan lajurnya,
// jadi kartu di sebelahnya tidak menyisakan ruang kosong dan tidak ada kartu yang berpindah kolom. Dihitung ulang saat lebar berubah.
const lajur = w => {
    const kartu = $$('.pmc', w),
        n = Math.max(1, Math.floor((w.clientWidth + 12) / (420 + 12)));
    if (w.dataset.n == n && w.firstElementChild && w.firstElementChild.className === 'pmk') return;
    w.dataset.n = n;
    const L = [...Array(n)].map(() => {
        const e = document.createElement('div');
        e.className = 'pmk';
        return e;
    });
    kartu.forEach((k, i) => L[i % n].append(k));
    w.replaceChildren(...L);
    w._ro ||= new ResizeObserver(() => lajur(w));
    w._ro.observe(w);
};
const presensiSiswa = (sid, mapelTujuan, pertemuanTujuan) => {
    const S = sessionStorage,
        x = db.users.find(y => y.id === sid) || {},
        ini = `${db.set.tahun}|${db.set.sem}`,
        mapelTercatat = new Set(sid ? db.presensi.filter(p => Object.hasOwn(p.data, sid)).map(p => p.k) : []),
        mapelSiswa = db.classes.filter(k => k.members.includes(sid) || mapelTercatat.has(k.id)),
        sem = [...new Set([ini, ...mapelSiswa.map(k => periodeMapel(k).join('|'))])].sort().reverse();
    let semesterDipilih = S.getItem('psm');
    if (!sem.includes(semesterDipilih)) semesterDipilih = ini;
    const [T, SM] = semesterDipilih.split('|'),
        e = $('#psm');
    e.replaceChildren(
        ...sem.map(v => new Option(`${v.split('|')[0]} Semester ${v.split('|')[1]}`, v, false, v === semesterDipilih))
    );
    e.onchange = () => {
        S.setItem('psm', e.value);
        P.presensi();
    };
    isi($('.psv'), { nama: x.n || nm(sid), nis: x.nis || '-' });
    const K = mapelSiswa
            .filter(k => (k.tahun || db.set.tahun) === T && (k.sem || db.set.sem) === SM)
            .sort((a, b) => a.mapel.localeCompare(b.mapel)),
        data = k => {
            const anggota = k.members.includes(sid),
                L = db.presensi.filter(p => p.k === k.id && (anggota || Object.hasOwn(p.data, sid))),
                c = hitungP(L, sid),
                persenHadir = persenP(c);
            return {
                L,
                c,
                id: k.id,
                judul: k.mapel.toUpperCase(),
                sub: `${k.nama} · ${nm(k.guru)}`,
                persen: persenHadir == null ? '-' : persenHadir + '%',
                rendah: persenHadir != null && persenHadir < 80,
                hadir: c.H,
                total: c.H + c.S + c.I + c.A,
                sia: `${c.S} / ${c.I} / ${c.A}`
            };
        };
    daftar('#pml', 't-pm', K.map(data));
    lajur($('#pml'));
    // Detail pertemuan: terbaru di atas; ketuk satu pertemuan untuk melihat keterangannya
    $$('[data-dp]').forEach(
        b =>
            (b.onclick = () => {
                const k = K.find(y => y.id === b.dataset.dp),
                    x = data(k),
                    D = x.L.filter(p => p.data[sid]).sort((a, c) => c.tgl.localeCompare(a.tgl)),
                    o = document.createElement('div');
                o.className = 'qo shw';
                o.append(
                    pola('t-dpt', {
                        ...x,
                        jumlah: `Menampilkan ${D.length} dari ${x.L.length} total pertemuan`,
                        isi: D.length
                            ? D.map(p =>
                                  pola('t-dpi', {
                                      topik: (p.topik || 'Pertemuan') + ' · ' + k.mapel,
                                      terpilih: p.id === pertemuanTujuan,
                                      tanggal: new Date(p.tgl + 'T00:00').toLocaleDateString('id-ID', {
                                          day: '2-digit',
                                          month: 'short',
                                          year: 'numeric'
                                      }),
                                      status: STATUS_KARTU[p.data[sid]][0],
                                      kls: STATUS_KARTU[p.data[sid]][1],
                                      ket: (p.ket || {})[sid] || 'Tidak ada keterangan.'
                                  })
                              )
                            : 'Belum ada pertemuan yang tercatat.'
                    })
                );
                document.body.append(o);
                const tutup = () => {
                        lepas();
                        o.remove();
                    },
                    lepas = trap(o, tutup);
                o.onclick = ev => {
                    if (ev.target === o || ev.target.closest('[data-v]')) tutup();
                };
                $('[data-v]', o).focus();
            })
    );
    const tujuan = $$('[data-dp]', $('#pml')).find(b => b.dataset.dp === mapelTujuan);
    if (tujuan) {
        tujuan.closest('details').open = true;
        tujuan.focus();
        tujuan.click();
        $('.dpi[open]', document)?.scrollIntoView({ block: 'nearest' });
    }
};
let pilihanPresensi;
P.presensi = () => {
    const u = me(),
        g = u.r === 'guru';
    let sid = u.id,
        mapelTujuan,
        pertemuanTujuan;
    // orang tua: pilih anak (bila lebih dari satu), lalu kelas anak itu
    if (u.r === 'ortu') {
        const A = u.anak || [],
            e = $('#ak'),
            url = new URL(location.href),
            tujuan = new URLSearchParams(url.hash.slice(1)),
            anak = tujuan.get('anak');
        if (anak) {
            url.hash = '';
            history.replaceState(history.state, '', url);
        }
        if (A.includes(anak)) {
            sessionStorage.setItem('pa', anak);
            sessionStorage.removeItem('psm');
            const k = db.classes.find(k => k.id === tujuan.get('mapel')),
                idPertemuan = tujuan.get('pertemuan');
            if (
                k &&
                (k.members.includes(anak) ||
                    db.presensi.some(
                        p => p.k === k.id && (!idPertemuan || p.id === idPertemuan) && Object.hasOwn(p.data, anak)
                    ))
            ) {
                mapelTujuan = k.id;
                pertemuanTujuan = idPertemuan;
                sessionStorage.setItem('psm', periodeMapel(k).join('|'));
            }
        }
        sid = sessionStorage.getItem('pa');
        if (!A.includes(sid)) sid = A[0];
        e.replaceChildren(...A.map(a => new Option(nm(a), a, false, a === sid)));
        e.hidden = A.length < 2;
        e.onchange = () => {
            sessionStorage.setItem('pa', e.value);
            P.presensi();
        };
    }
    isi($('#c'), {
        ket: g
            ? 'Pilih jadwal untuk mencatat kehadiran siswa.'
            : u.r === 'ortu'
              ? `Kehadiran ${nm(sid)} di tiap mata pelajaran.`
              : 'Kehadiran Anda di tiap mata pelajaran. Buka mata pelajaran untuk melihat detail pertemuannya.'
    });
    if (!g) return presensiSiswa(sid, mapelTujuan, pertemuanTujuan);
    presensiGuru(u);
};

const presensiGuru = u => {
    const mapel = new Map(mapelSaya().map(k => [k.id, k])),
        hariIni = new Date().getDay(),
        dariHariIni = h => (h - hariIni + 7) % 7, // jadwal hari ini paling atas, lalu hari-hari berikutnya
        jadwal = jadwalKu().sort((a, b) => dariHariIni(a.hari) - dariHariIni(b.hari) || a.mulai.localeCompare(b.mulai)),
        mapelTerjadwal = new Set(jadwal.map(j => j.k)),
        mapelDenganRiwayat = new Set(db.presensi.map(p => p.k)),
        agenda = jadwal.map(j => ({ kode: 'slot:' + j.id, k: mapel.get(j.k), slot: j })),
        riwayat = [...mapel.values()]
            .filter(k => !mapelTerjadwal.has(k.id) && mapelDenganRiwayat.has(k.id))
            .map(k => ({ kode: 'riwayat:' + k.id, k }));
    const daftarAgenda = [...agenda, ...riwayat],
        pilihan = daftarAgenda.find(a => a.kode === pilihanPresensi?.kode),
        panel = $('#presensi-pilihan'),
        form = $('#pf'),
        tanggal = $('#tg'),
        judul = $('#pfj'),
        rekap = $('#presensi-rekap'),
        jamJadwal = j => j.mulai + '–' + j.selesai;
    const dataAgenda = (a, i) => ({
        i,
        buka: String(a === pilihan),
        mapel: a.k.mapel,
        nama: a.k.nama,
        hari: a.slot ? HARI[a.slot.hari] + (a.slot.hari === hariIni ? ' (hari ini)' : '') : '',
        jam: a.slot ? jamJadwal(a.slot) : 'Lihat riwayat'
    });
    const tombolAgenda = () => $$('[data-pilih]', $('#c'));
    const bolehPindah = () =>
        !form.berubah || tanya('Tinggalkan presensi ini? Perubahan yang belum disimpan akan hilang.');
    daftar('#pjl', 't-pjl', agenda.map(dataAgenda));
    daftar(
        '#pjh',
        't-pjl',
        riwayat.map((a, i) => dataAgenda(a, agenda.length + i))
    );
    tombolAgenda().forEach(b => {
        b.onclick = async () => {
            const berikut = daftarAgenda[Number(b.dataset.pilih)];
            if (berikut !== pilihan) {
                if (!(await bolehPindah())) return;
                pilihanPresensi = { kode: berikut.kode };
                rekap.open = !berikut.slot;
                P.presensi();
            }
            judul.focus();
        };
    });
    panel.hidden = !pilihan;
    if (!pilihan) return;
    const { k, slot } = pilihan;
    const L = db.presensi.filter(p => p.k === k.id).sort((a, b) => b.tgl.localeCompare(a.tgl));
    const terbaru = new Date();
    if (slot) terbaru.setDate(terbaru.getDate() - ((terbaru.getDay() - slot.hari + 7) % 7));
    const tgl = pilihanPresensi.tgl || (slot ? terbaru.toLocaleDateString('sv') : L[0].tgl);
    // Slot yang dibuat ulang punya ID baru, tetapi jam asli pertemuannya tersimpan.
    // Pencocokan jam hanya berlaku bila tanggal yang dipilih jatuh pada hari jadwal ini.
    const pertemuanTanggal = L.filter(p => p.tgl === tgl),
        hariCocok = slot && new Date(tgl + 'T00:00').getDay() === slot.hari,
        pertemuanJadwal = slot
            ? pertemuanTanggal.find(p => slotPresensi(p, jadwal) === slot.id) ||
              pertemuanTanggal.find(
                  p =>
                      hariCocok &&
                      p.slot &&
                      p.jam?.mulai === slot.mulai &&
                      p.jam.selesai === slot.selesai &&
                      !jadwal.some(j => j.id === p.slot && j.k === k.id)
              )
            : pertemuanTanggal[0],
        pertemuanIni = L.find(p => p.id === pilihanPresensi.edit) || pertemuanJadwal,
        siswaPertemuan = pertemuanIni ? Object.keys(pertemuanIni.data) : k.members;

    form.berubah = false;
    tanggal.value = tgl;
    tanggal.max = tglIni();
    tanggal.disabled = !slot;
    tanggal.closest('.tanggal-kolom').hidden = !slot;
    $('#tp').value = pertemuanIni ? pertemuanIni.topik || '' : '';
    judul.textContent = k.mapel + ' · ' + k.nama;
    const jamPertemuan = pertemuanIni ? jamPresensi(pertemuanIni, jadwal) : slot;
    $('#pfw').textContent =
        (pertemuanIni ? 'Ubah presensi' : 'Isi presensi') +
        ' · ' +
        tglP(tgl) +
        (jamPertemuan ? ' · ' + jamJadwal(jamPertemuan) : '');
    $('#pfk').textContent = pertemuanIni
        ? 'Daftar siswa mengikuti catatan pertemuan ini.'
        : 'Semua siswa diawali dengan status Hadir.';
    const dapatSimpan = pertemuanIni || (slot && siswaPertemuan.length);
    $('#simpan-presensi').disabled = !dapatSimpan;
    daftar(
        '#pl',
        't-pl',
        siswaPertemuan.map(m => {
            const v = (pertemuanIni && pertemuanIni.data[m]) || 'H';
            return {
                id: m,
                nama: nm(m),
                grp: 'p' + m,
                H: v === 'H',
                S: v === 'S',
                I: v === 'I',
                A: v === 'A',
                ket: (pertemuanIni && pertemuanIni.ket && pertemuanIni.ket[m]) || '',
                label: 'Kehadiran ' + nm(m),
                labelKet: 'Keterangan untuk ' + nm(m)
            };
        })
    );
    form.oninput = e => {
        if (e.target !== tanggal) form.berubah = true;
    };
    tanggal.onchange = async () => {
        const t = tanggal.value;
        if (!slot || !t || t > tglIni() || t === tgl) return;
        if (new Date(t + 'T00:00').getDay() !== slot.hari) {
            tanggal.value = tgl;
            return sorotKolom(
                tanggal,
                `Jadwal ini hari ${HARI[slot.hari]}. Pilih tanggal yang jatuh pada hari ${HARI[slot.hari]}.`
            );
        }
        if (!(await bolehPindah())) {
            tanggal.value = tgl;
            return;
        }
        pilihanPresensi = { kode: pilihan.kode, tgl: t };
        P.presensi();
    };
    $('#bt').onclick = async () => {
        if (!(await bolehPindah())) return;
        pilihanPresensi = null;
        P.presensi();
        tombolAgenda()
            .find(b => daftarAgenda[Number(b.dataset.pilih)] === pilihan)
            ?.focus();
    };
    form.onsubmit = async e => {
        e.preventDefault();
        const t = slot ? tanggal.value : pertemuanIni?.tgl;
        if (!dapatSimpan || !t) return;
        if (t > tglIni()) return sorotKolom(tanggal, 'Tanggal presensi tidak boleh di masa depan.');
        if (t !== tgl) return; // tunggu konfirmasi sebelum mengganti tanggal dan memuat formulirnya
        // Catatan baru harus jatuh pada hari jadwalnya; catatan lama tetap bisa diubah pada tanggal aslinya.
        if (!pertemuanIni && !hariCocok)
            return sorotKolom(
                tanggal,
                `Jadwal ini hari ${HARI[slot.hari]}. Pilih tanggal yang jatuh pada hari ${HARI[slot.hari]}.`
            );
        const isian = new FormData(form);
        const data = {},
            ket = {},
            ketApi = {}; // mode API: semua siswa dikirim agar keterangan yang dikosongkan ikut terhapus
        $$('[data-ket]', form).forEach(input => {
            const m = input.dataset.ket;
            data[m] = isian.get('p' + m) || 'H';
            ketApi[m] = input.value.trim();
            if (ketApi[m]) ket[m] = ketApi[m];
        });
        const c = hitungP([{ data }]),
            pesan = `Presensi ${tglP(t)} disimpan: hadir ${c.H}, sakit ${c.S}, izin ${c.I}, alpa ${c.A}.`;
        if (PAKAI_API) {
            const tombol = $('#simpan-presensi');
            if (tombol.disabled) return;
            // sesi tersimpan diubah lewat ID dan versinya; sesi baru dicari server dari jadwal dan tanggal (notifikasi alpa juga di server)
            const isi = { k: k.id, tgl: t, topik: $('#tp').value.trim(), data, ket: ketApi };
            if (pertemuanIni) Object.assign(isi, { pertemuan: pertemuanIni.id, versi: pertemuanIni.versi });
            else isi.jadwal = slot.id;
            tombol.disabled = true;
            const hasil = await api('PUT', 'presensi', isi);
            tombol.disabled = false;
            if (!hasil.ok)
                return hasil.status === 409 || hasil.status === 404
                    ? segarkanHalaman(hasil.galat, 0)
                    : tampilkanGalat(hasil, { tgl: '#tg', topik: '#tp' });
            pilihanPresensi.tgl = t;
            return segarkanHalaman(pesan);
        }
        pastikanTerbaru();
        let p = pertemuanIni;
        const lama = p ? { ...p.data } : {};
        if (p) {
            Object.assign(p, {
                topik: $('#tp').value.trim(),
                data,
                ket,
                slot: slotPresensi(p, jadwal) ?? null,
                jam: jamPertemuan
            });
        } else {
            p = {
                id: uid('ps'),
                k: k.id,
                slot: slot.id,
                jam: { mulai: slot.mulai, selesai: slot.selesai },
                tgl: t,
                topik: $('#tp').value.trim(),
                data,
                ket
            };
            db.presensi.push(p);
        }
        // orang tua langsung dikabari bila anaknya alpa (sekali per pertemuan)
        siswaPertemuan
            .filter(m => data[m] === 'A' && lama[m] !== 'A')
            .forEach(m =>
                ortuDari(m).forEach(o =>
                    notify(
                        o.id,
                        `${nm(m)} tercatat alpa (tidak hadir tanpa keterangan) di ${k.mapel}, ${tglP(t)}`,
                        'presensi',
                        k.id,
                        m,
                        p.id
                    )
                )
            );
        pilihanPresensi.tgl = t;
        if (!(await save())) return;
        P.presensi();
        flash(pesan, 1);
    };
    daftar(
        '#pr',
        't-pr',
        L.map(p => {
            const jam = jamPresensi(p, jadwal);
            return {
                id: p.id,
                tanggal: tglP(p.tgl),
                jam: jam ? jamJadwal(jam) : '–',
                topik: p.topik || '-',
                ...hitungP([p])
            };
        })
    );
    $$('[data-e]', $('#pr')).forEach(
        b =>
            (b.onclick = async () => {
                if (!(await bolehPindah())) return;
                const p = L.find(p => p.id === b.dataset.e);
                const asal = agenda.find(a => a.slot.id === p.slot && a.k.id === p.k);
                pilihanPresensi = { kode: asal?.kode || pilihan.kode, tgl: p.tgl, edit: p.id };
                P.presensi();
                judul.focus();
            })
    );
    $$('[data-d]', $('#pr')).forEach(
        b =>
            (b.onclick = async () => {
                if (!(await bolehPindah())) return;
                if (!(await tanya('Hapus presensi pertemuan ini?'))) return;
                if (PAKAI_API) {
                    const versi = L.find(p => p.id === b.dataset.d).versi,
                        hasil = await api('DELETE', 'presensi/' + b.dataset.d, { versi });
                    if (!hasil.ok && hasil.status !== 404)
                        return hasil.status === 409 ? segarkanHalaman(hasil.galat, 0) : flash(hasil.galat);
                    if (pilihanPresensi.edit === b.dataset.d) delete pilihanPresensi.edit;
                    if (!slot && L.length === 1) pilihanPresensi = null;
                    await segarkanHalaman(hasil.ok ? 'Presensi dihapus.' : hasil.galat, hasil.ok);
                    return (pilihanPresensi ? judul : $('#pj')).focus();
                }
                pastikanTerbaru();
                db.presensi = db.presensi.filter(p => p.id !== b.dataset.d);
                if (pilihanPresensi.edit === b.dataset.d) delete pilihanPresensi.edit;
                if (!slot && L.length === 1) pilihanPresensi = null;
                if (!(await save())) return;
                P.presensi();
                (pilihanPresensi ? judul : $('#pj')).focus();
                flash('Presensi dihapus.', 1);
            })
    );
    // rekap per siswa + tautan WhatsApp ke orang tua yang nomornya sudah diisi admin
    const R = k.members.map(m => {
        const c = hitungP(L, m),
            p = persenP(c),
            o = ortuDari(m).find(x => x.hp);
        return {
            m,
            c,
            nama: nm(m),
            ...c,
            persen: p == null ? '-' : tag(p + '%', p < 80 || c.A ? 'terlambat' : 'dinilai'),
            wa:
                o &&
                tautanWhatsApp(
                    o.hp,
                    `Yth. ${o.n}, kami sampaikan rekap kehadiran ${nm(m)} pada ${k.mapel} (${k.nama}) semester ini: hadir ${c.H}, sakit ${c.S}, izin ${c.I}, alpa ${c.A}. Terima kasih. - ${u.n}`
                ),
            labelWa: 'Kirim rekap kehadiran ' + nm(m) + ' ke orang tua lewat WhatsApp',
            tanpaWa: ortuDari(m).length ? 'nomor HP belum diisi' : 'belum terhubung'
        };
    });
    daftar('#rk', 't-rk', R);
    $('#csvp').onclick = e => {
        e.preventDefault();
        unduh(
            `presensi-${k.nama}-${k.mapel}.csv`.replace(/[^\w.-]+/g, '_'),
            csv([
                ['Siswa', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Kehadiran'],
                ...R.map(r => [r.nama, r.c.H, r.c.S, r.c.I, r.c.A, (persenP(r.c) ?? '-') + '%'])
            ])
        );
    };
};
