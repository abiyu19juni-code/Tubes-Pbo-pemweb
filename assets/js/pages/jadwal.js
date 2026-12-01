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
        L = jadwal.filter(j => j.r === r);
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
        milik = k =>
            k.rombel === r ||
            (!k.rombel &&
                (k.nama.trim().toLowerCase() === R0.nama.toLowerCase() || k.members.some(m => R0.members.includes(m)))),
        opsK = pilih => [
            new Option('Pilih mata pelajaran', ''),
            ...[...mapelAktif.values()]
                .filter(milik)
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
                db.jadwal = db.jadwal.filter(x => x.id !== b.dataset.d);
                save();
                P.jadwal();
                flash('Jam pelajaran dihapus.', 1);
            })
    );
    f.onsubmit = e => {
        e.preventDefault();
        const id = $('#id').value,
            o = { r, hari: +$('#hr').value, mulai: $('#jm').value, selesai: $('#sl').value, k: $('#kk').value };
        if (o.mulai >= o.selesai) return sorotKolom($('#sl'), 'Jam selesai harus setelah jam mulai.');
        // Bentrok pada semester aktif: jam yang beririsan di hari yang sama untuk rombel atau guru yang sama
        const irisan = x => x.id !== id && x.hari === o.hari && x.mulai < o.selesai && o.mulai < x.selesai,
            g = kls(o.k).guru;
        const sama = jadwal.find(x => x.r === r && irisan(x));
        if (sama)
            return sorotKolom(
                $('#jm'),
                `Bentrok dengan ${kls(sama.k).mapel} (${sama.mulai}–${sama.selesai}) di kelas ini.`
            );
        const lain = jadwal.find(x => x.r !== r && irisan(x) && kls(x.k).guru === g);
        if (lain)
            return sorotKolom(
                $('#jm'),
                `${nm(g)} sudah mengajar ${kls(lain.k).mapel} di ${kls(lain.k).nama} pada jam itu.`
            );
        if (id)
            Object.assign(
                db.jadwal.find(x => x.id === id),
                o
            );
        else db.jadwal.push({ id: uid('j'), ...o });
        save();
        P.jadwal();
        flash('Jadwal disimpan.', 1);
    };
};
