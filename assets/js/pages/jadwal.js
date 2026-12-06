/* Halaman Jadwal Pelajaran: admin mengatur jam pelajaran tiap rombel; siswa, guru, dan orang tua melihat jadwal mingguannya. Tampilannya ada di jadwal.html */
// jadwalKu() dan slotData() ada di core/layout.js karena juga dipakai Beranda
P.jadwal = () => {
    tutupModal();
    const u = me(),
        adm = u.r === 'admin',
        hari = new Date().getDay();
    const mapelAktif = new Map((adm ? db.classes.filter(aktif) : []).map(k => [k.id, k]));
    const jadwal = adm ? db.jadwal.filter(j => mapelAktif.has(j.k)) : jadwalKu();
    let L = jadwal,
        r;
    if (adm) {
        const R = db.rombel.filter(x => x.tahun === db.set.tahun),
            e = $('#rs');
        r = sessionStorage.getItem('jr');
        if (!R.find(x => x.id === r)) r = R[0] && R[0].id;
        e.replaceChildren(...R.map(x => new Option(x.nama, x.id, false, x.id === r)));
        e.hidden = $('#tb').hidden = !R.length;
        $$('[data-kosong="rs"]').forEach(p => (p.hidden = R.length > 0));
        e.onchange = () => {
            sessionStorage.setItem('jr', e.value);
            P.jadwal();
        };
        L = jadwal.filter(j => rombelJadwal(j, mapelAktif.get(j.k)) === r);
    }
    isi($('#c'), {
        ket: adm
            ? 'Atur jam pelajaran tiap kelas. Jadwal langsung tampil untuk siswa, guru, dan orang tua, serta dicek agar tidak bentrok.'
            : u.r === 'guru'
              ? 'Jadwal mengajar Anda minggu ini.'
              : u.r === 'ortu'
                ? 'Jadwal pelajaran anak Anda minggu ini.'
                : 'Jadwal pelajaran Anda minggu ini.'
    });
    // Senin-Jumat selalu tampil; Sabtu hanya bila ada pelajaran
    const hs = [1, 2, 3, 4, 5, 6].filter(h => h < 6 || L.some(j => j.hari === h));
    daftar(
        '#jd',
        't-hari',
        hs.map(h => {
            const s = L.filter(j => j.hari === h).sort((a, b) => a.mulai.localeCompare(b.mulai));
            return {
                hari: HARI[h],
                hariIni: h === hari,
                kosong: !s.length,
                slot: s.map(j => pola('t-slot', slotData(j, u)))
            };
        })
    );
    $('#jd').hidden = !adm && !L.length;
    $('#jk').hidden = adm || L.length > 0;
    if (!adm) return;

    const f = $('#f'),
        kls = id => mapelAktif.get(id) || {},
        // mapel kelas ini: yang dibuat lewat tombol + Mapel (terhubung ke kelas), ditambah mapel yang dibuat sendiri di menu Mata Pelajaran
        // tanpa kelas, asalkan namanya sama dengan kelas ini atau siswanya berasal dari kelas ini
        R0 = cariRombel(r) || { nama: '', members: [] },
        opsK = pilih => [
            new Option('Pilih mata pelajaran', ''),
            ...[...mapelAktif.values()]
                .filter(k => mapelUntukRombel(k, R0))
                .sort((a, b) => a.mapel.localeCompare(b.mapel))
                .map(
                    k =>
                        new Option(
                            k.mapel + ' · ' + nm(k.guru) + (k.rombel ? '' : ' (dibuat sendiri)'),
                            k.id,
                            false,
                            k.id === pilih
                        )
                )
        ];
    $('#tb').onclick = () => {
        bukaModal(f, 1);
        $('#kk').replaceChildren(...opsK());
        if ($('#kk').options.length < 2)
            flash(
                'Kelas ini belum punya mata pelajaran semester ini. Tambahkan lewat tombol + Mapel di menu Kelas & Wali Kelas.'
            );
    };
    $$('[data-e]').forEach(
        b =>
            (b.onclick = () => {
                const j = db.jadwal.find(x => x.id === b.dataset.e);
                bukaModal(f, 1);
                $('#id').value = j.id;
                $('#hr').value = j.hari;
                $('#jm').value = j.mulai;
                $('#sl').value = j.selesai;
                $('#kk').replaceChildren(...opsK(j.k));
            })
    );
    $$('[data-d]').forEach(
        b =>
            (b.onclick = async () => {
                if (!(await tanya('Hapus jam pelajaran ini dari jadwal?'))) return;
                if (PAKAI_API) {
                    const hasil = await api('DELETE', 'jadwal/' + b.dataset.d);
                    return hasil.ok || hasil.status === 404
                        ? segarkanHalaman(hasil.ok ? 'Jam pelajaran dihapus.' : hasil.galat, hasil.ok)
                        : flash(hasil.galat);
                }
                pastikanTerbaru();
                tetapkanJadwalPresensi();
                db.jadwal = db.jadwal.filter(x => x.id !== b.dataset.d);
                if (!(await save())) return;
                P.jadwal();
                flash('Jam pelajaran dihapus.', 1);
            })
    );
    f.onsubmit = async e => {
        e.preventDefault();
        const id = $('#id').value,
            o = { r, hari: +$('#hr').value, mulai: $('#jm').value, selesai: $('#sl').value, k: $('#kk').value };
        if (!waktuJadwalValid(o)) return sorotKolom($('#sl'), 'Jam selesai harus setelah jam mulai.');
        const bentrok = bentrokJadwal({ id, ...o }, kls(o.k), mapelAktif);
        if (bentrok) {
            const { slot, mapel, sekelas } = bentrok;
            return sorotKolom(
                $('#jm'),
                sekelas
                    ? `Bentrok dengan ${mapel.mapel} (${slot.mulai}–${slot.selesai}) di kelas ini.`
                    : `${nm(mapel.guru)} sudah mengajar ${mapel.mapel} di ${mapel.nama} pada jam itu.`
            );
        }
        if (PAKAI_API) {
            const tombol = $('button:not([type="button"])', f);
            if (tombol.disabled) return;
            tombol.disabled = true;
            const hasil = await api(id ? 'PUT' : 'POST', 'jadwal' + (id ? '/' + id : ''), o);
            tombol.disabled = false;
            if (hasil.ok) return segarkanHalaman('Jadwal disimpan.');
            return hasil.status === 404
                ? segarkanHalaman(hasil.galat, 0)
                : tampilkanGalat(hasil, { k: '#kk', hari: '#hr', mulai: '#jm', selesai: '#sl' });
        }
        pastikanTerbaru();
        tetapkanJadwalPresensi();
        if (id)
            Object.assign(
                db.jadwal.find(x => x.id === id),
                o
            );
        else db.jadwal.push({ id: uid('j'), ...o });
        if (!(await save())) return;
        P.jadwal();
        flash('Jadwal disimpan.', 1);
    };
};
