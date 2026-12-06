/* Halaman Data Pengguna (admin): tambah, ubah, hapus, cari, dan impor akun (CSV); hubungkan orang tua & rombel. Tampilannya ada di pengguna.html */
const ROLE = { siswa: 'siswa', guru: 'guru', ortu: 'orang tua', admin: 'admin' };
// CSV dari Excel: mendukung tanda kutip dan pemisah koma atau titik koma (Excel berbahasa Indonesia memakai titik koma)
const bacaCSV = t => {
    t = t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const h = t.split('\n')[0],
        sep = (h.match(/;/g) || []).length > (h.match(/,/g) || []).length ? ';' : ',',
        rows = [];
    let r = [],
        f = '',
        q = false,
        baris = 1,
        no = 1;
    const selesai = () => {
        r.push(f);
        if (r.some(x => x.trim())) rows.push({ r, no });
        r = [];
        f = '';
        no = baris;
    };
    for (let i = 0; i < t.length; i++) {
        const c = t[i];
        if (c === '\n') baris++;
        if (q) {
            if (c === '"' && t[i + 1] === '"') {
                f += '"';
                i++;
            } else if (c === '"') q = false;
            else f += c;
        } else if (c === '"' && !f) q = true;
        else if (c === sep) {
            r.push(f);
            f = '';
        } else if (c === '\n') selesai();
        else f += c;
    }
    if (!q) selesai();
    return { rows, rusak: q ? no : null };
};
// shortcut: password acak dibuat di browser; backend nanti wajib menyimpan hash-nya, bukan teks asli
const sandi = () => Math.random().toString(36).slice(2, 6) + (1000 + Math.floor(Math.random() * 9000));
const pesanSimpan = (id, p, un) =>
    id
        ? p
            ? 'Data dan password baru disimpan. Sampaikan password baru ke pemilik akun.'
            : 'Data pengguna disimpan.'
        : `Akun dibuat. Login dengan username "${un}" dan password yang Anda isi.`;
// Mode API: kolom galat 422 dari server -> kolom formulir yang disorot
const KOLOM_SERVER = {
    n: '#n',
    u: '#u',
    p: '#p',
    r: '#r',
    nis: '#ni',
    jk: '#jk',
    tmp: '#tl',
    tgl: '#tg',
    hp: '#hp',
    email: '#em',
    alamat: '#al',
    hub: '#hb',
    anak: '#ca',
    rombel: '#rbs',
    kelas: '#kll input'
};
// Mode API: muat ulang data dari server lalu gambar ulang halaman; dipakai juga saat data ternyata sudah diubah (409)
const segarkanDariServer = async (pesan, berhasil = 1) => {
    try {
        await muatData.pengguna();
    } catch (e) {
        return flash(e.message);
    }
    P.pengguna();
    flash(pesan, berhasil);
};
const hapusAkun = x => {
    const berkas = ['av:' + x.id, ...db.kumpul.filter(k => k.s === x.id && k.file).map(idBerkas)];
    db.users = db.users.filter(y => y.id !== x.id);
    db.users.forEach(o => {
        if (o.anak) o.anak = o.anak.filter(a => a !== x.id);
    });
    db.rombel.forEach(r => {
        for (const [sem, anggota] of Object.entries(r.anggotaSemester || {}))
            r.anggotaSemester[sem] = anggota.filter(m => m !== x.id);
        if (r.members.includes(x.id)) {
            r.members = r.members.filter(m => m !== x.id);
            syncR(r);
        }
        if (r.wali === x.id) r.wali = '';
    });
    db.classes.forEach(k => (k.members = k.members.filter(m => m !== x.id)));
    db.materi.forEach(m => {
        m.done = m.done.filter(s => s !== x.id);
        if (m.lihat) m.lihat = m.lihat.filter(s => s !== x.id);
    });
    db.kumpul = db.kumpul.filter(k => k.s !== x.id);
    db.kuisJ = db.kuisJ.filter(j => j.s !== x.id);
    db.catatan = db.catatan.filter(c => c.s !== x.id);
    db.notif = db.notif.filter(n => n.to !== x.id);
    // catatan presensi siswa ini dibuang; postingan/balasan/komentarnya sengaja disimpan agar diskusi tidak bolong
    db.presensi.forEach(p => {
        delete p.data[x.id];
        if (p.ket) delete p.ket[x.id];
    });
    return berkas;
};
P.pengguna = () => {
    tutupModal();
    const L = db.users,
        R = db.rombel.filter(r => r.tahun === db.set.tahun),
        lain = db.classes.filter(k => aktif(k) && !k.rombel),
        q = $('#cari').value.trim().toLowerCase(),
        filterPeran = $('#fr').value;
    const rombelS = id => (R.find(r => r.members.includes(id)) || {}).nama;
    // Pilihan di form: anak (orang tua), rombel dan kelas di luar rombel (siswa)
    daftar(
        '#anl',
        't-cek',
        L.filter(x => x.r === 'siswa')
            .sort((a, b) => a.n.localeCompare(b.n))
            .map(x => ({
                id: x.id,
                teks: x.n + (x.nis ? ' · NIS ' + x.nis : '') + (rombelS(x.id) ? ' · ' + rombelS(x.id) : ''),
                cari: (x.n + ' ' + (x.nis || '') + ' ' + x.u).toLowerCase()
            }))
    );
    // Cari siswa untuk dihubungkan ke orang tua (nama, NIS, atau username); centang yang tersembunyi tetap tersimpan
    $('#ca').oninput = () => {
        const v = $('#ca').value.trim().toLowerCase(),
            labelAnak = $$('#anl label');
        labelAnak.forEach(l => (l.hidden = !!v && !l.dataset.cari.includes(v)));
        $('#ank').hidden = !v || labelAnak.some(l => !l.hidden);
    };
    daftar(
        '#kll',
        't-cek',
        lain.map(k => ({ id: k.id, teks: k.nama + ' · ' + k.mapel }))
    );
    $('#rbs').replaceChildren(new Option('Belum masuk kelas', ''), ...R.map(r => new Option(r.nama, r.id)));
    // Daftar akun, bisa dicari dan disaring per peran
    const V = L.filter(
        x =>
            (!filterPeran || x.r === filterPeran) &&
            (!q || (x.n + ' ' + x.u + ' ' + (x.nis || '')).toLowerCase().includes(q))
    );
    $('#jmlU').textContent = `${V.length} dari ${L.length} akun`;
    const jumlahMintaReset = L.filter(x => x.minta).length;
    $('#rst').hidden = !jumlahMintaReset;
    $('#rstj').textContent = jumlahMintaReset + ' pengguna meminta reset password.';
    daftar(
        '#rows',
        't-user',
        V.map(x => ({
            id: x.id,
            nama: x.n,
            nis: x.nis ? (x.r === 'guru' ? 'NIP ' : x.r === 'siswa' ? 'NIS ' : '') + x.nis : '',
            minta: !!x.minta,
            username: x.u,
            role: ROLE[x.r],
            anak: (x.anak || []).map(nm).join(', ') || '-',
            hub: x.hub,
            kelas:
                x.r === 'siswa'
                    ? [rombelS(x.id), ...lain.filter(k => k.members.includes(x.id)).map(k => k.mapel)]
                          .filter(Boolean)
                          .join(', ') || '-'
                    : x.r === 'guru'
                      ? R.filter(r => r.wali === x.id)
                            .map(r => 'Wali ' + r.nama)
                            .join(', ') || '-'
                      : '-',
            login: d(x.last),
            bisaUbah: x.r !== 'admin'
        }))
    );
    $('#cari').oninput = $('#fr').onchange = () => P.pengguna();

    // Hapus akun. Guru yang masih mengampu kelas ditolak agar kelas tidak tanpa pemilik; data milik siswa ikut dibersihkan.
    $$('[data-d]').forEach(
        b =>
            (b.onclick = async () => {
                const x = L.find(y => y.id === b.dataset.d),
                    nk = db.classes.filter(k => k.guru === x.id).length,
                    ortuTunggal =
                        x.r === 'siswa'
                            ? L.filter(o => o.r === 'ortu' && (o.anak || []).length === 1 && o.anak[0] === x.id)
                            : [];
                if (nk)
                    return flash(
                        `${x.n} masih mengampu ${nk} mata pelajaran. Ganti guru pengampu atau hapus mata pelajarannya dulu di menu Mata Pelajaran.`
                    );
                const kelasWali = db.rombel.filter(r => pernahWali(r, x.id));
                if (kelasWali.length)
                    return flash(
                        `${x.n} masih tercatat sebagai wali kelas ${kelasWali.map(r => `${r.nama} (${r.tahun})`).join(', ')}. Akun ini diperlukan untuk rapor kelas tersebut.`
                    );
                if (
                    !(await tanya(
                        `Hapus akun ${x.n} (${ROLE[x.r]})?${x.r === 'siswa' ? ' Keanggotaan kelas dan mata pelajaran, progres materi, jawaban tugas, skor kuis, dan catatan presensinya ikut terhapus.' : ''} Postingan, balasan, dan komentarnya tetap ada dengan nama "Akun dihapus".${ortuTunggal.length ? ` Akun orang tua ${ortuTunggal.map(o => o.n).join(', ')} tidak akan terhubung ke siswa mana pun.` : ''} Tindakan ini tidak bisa dibatalkan.`
                    ))
                )
                    return;
                if (PAKAI_API) {
                    const hasil = await api('DELETE', 'pengguna/' + x.id);
                    if (!hasil.ok) return flash(hasil.galat);
                    return segarkanDariServer(`Akun ${x.n} dihapus.`);
                }
                const berkas = hapusAkun(x);
                if (!(await save())) return;
                berkas.forEach(id => fdel(id));
                P.pengguna();
                flash(`Akun ${x.n} dihapus.`, 1);
            })
    );

    // Form tambah / ubah
    const f = $('#f'),
        peran = $('#r'),
        bantuanPeran = $('#rp');
    const alasanUbahPeran = id => {
        if (!L.some(x => x.id === id && x.r === 'guru')) return '';
        const langkah = [];
        if (db.classes.some(k => k.guru === id && aktif(k)))
            langkah.push('Alihkan guru pengampu di menu Mata Pelajaran.');
        if (R.some(rombelCocok => rombelCocok.wali === id))
            langkah.push('Alihkan wali kelas di menu Kelas & Wali Kelas.');
        if (langkah.length) return 'Peran masih terkunci karena guru ini punya penugasan aktif. ' + langkah.join(' ');
        // wali kelas tahun ajaran lalu tetap tercantum di rapor arsip, jadi akunnya harus tetap berperan guru
        const waliLama = db.rombel.filter(rb => pernahWali(rb, id));
        return waliLama.length
            ? `Peran terkunci karena guru ini tercatat sebagai wali kelas ${waliLama.map(rb => `${rb.nama} (${rb.tahun})`).join(', ')} di rapor arsip. Buat akun baru bila peran akun ini memang salah.`
            : '';
    };
    const segarkanForm = () => {
        const r = peran.value,
            pesan = alasanUbahPeran($('#id').value),
            show = (e, on) => {
                e.hidden = !on;
                if (!on) $$('input', e).forEach(i => (i.checked = false));
            };
        peran.disabled = !!pesan;
        bantuanPeran.textContent = pesan;
        bantuanPeran.hidden = !pesan;
        show($('#an'), r === 'ortu' && $('#anl').children.length > 0);
        show($('#kl'), r === 'siswa' && $('#kll').children.length > 0);
        $('#hbw').hidden = r !== 'ortu';
        if (r !== 'ortu') $('#hb').value = '';
        $('#rbw').hidden = r !== 'siswa' || !R.length;
        $('#nil').textContent = r === 'guru' ? 'NIP' : r === 'siswa' ? 'NIS / NISN' : 'NIK (opsional)';
    };
    $('#tb').onclick = () => {
        bukaModal(f, 1);
        $('#pk').textContent = 'Wajib untuk akun baru, minimal 6 karakter.';
        segarkanForm();
        $('#ca').dispatchEvent(new Event('input'));
    };
    $$('[data-e]').forEach(
        b =>
            (b.onclick = () => {
                const x = L.find(y => y.id === b.dataset.e);
                bukaModal(f, 1);
                [
                    ['id', x.id],
                    ['n', x.n],
                    ['u', x.u],
                    ['r', x.r],
                    ['hb', x.hub || ''],
                    ['ni', x.nis || ''],
                    ['jk', x.jk || ''],
                    ['tl', x.tmp ?? (x.ttl || '').split(',')[0]],
                    ['tg', x.tgl || ''],
                    ['ca', ''],
                    ['hp', x.hp || ''],
                    ['em', x.email || ''],
                    ['al', x.alamat || ''],
                    ['rbs', (R.find(r => r.members.includes(x.id)) || {}).id || '']
                ].forEach(([k, v]) => ($('#' + k).value = v));
                $('#pk').textContent = x.minta
                    ? `Meminta reset sejak ${d(x.minta)}. Isi password baru (minimal 6 karakter).`
                    : 'Minimal 6 karakter. Kosongkan jika tidak diubah.';
                segarkanForm();
                $('#ca').dispatchEvent(new Event('input'));
                $$('#anl input').forEach(i => (i.checked = (x.anak || []).includes(i.value)));
                $$('#kl input').forEach(i => (i.checked = lain.find(k => k.id === i.value).members.includes(x.id)));
            })
    );
    peran.onchange = segarkanForm;
    f.onreset = () => setTimeout(segarkanForm);
    f.onsubmit = async e => {
        e.preventDefault();
        const id = $('#id').value,
            r = $('#r').value,
            p = $('#p').value,
            anakDipilih = $$('#an input:checked').map(i => i.value),
            hub = $('#hb').value,
            un = $('#u').value.trim();
        const alasan = r !== 'guru' && alasanUbahPeran(id);
        if (alasan) return flash(alasan);
        if (r === 'ortu' && !anakDipilih.length)
            return sorotKolom($('#an').hidden ? peran : $('#ca'), 'Hubungkan akun orang tua ke minimal satu siswa.');
        if (r === 'ortu' && !hub) return sorotKolom($('#hb'), 'Pilih ayah, ibu, atau wali.');
        if (!un || /\s/.test(un)) return sorotKolom($('#u'), 'Isi username tanpa spasi.');
        if (L.some(x => x.u.toLowerCase() === un.toLowerCase() && x.id !== id))
            return sorotKolom($('#u'), 'Username sudah dipakai.');
        if (!id && !p) return sorotKolom($('#p'), 'Isi password untuk akun baru.');
        if (p && p.length < 6) return sorotKolom($('#p'), 'Password minimal 6 karakter.');
        const o = {
            n: $('#n').value.trim(),
            u: un,
            r,
            nis: $('#ni').value.trim(),
            jk: $('#jk').value,
            tmp: $('#tl').value.trim(),
            tgl: $('#tg').value,
            hp: $('#hp').value.trim(),
            email: $('#em').value.trim(),
            alamat: $('#al').value.trim()
        };
        if (o.hp && !tautanWhatsApp(o.hp, ''))
            return sorotKolom($('#hp'), 'Nomor HP tidak valid. Contoh: 081234567890.');
        if (o.tgl && o.tgl > new Date().toLocaleDateString('sv'))
            return sorotKolom($('#tg'), 'Tanggal lahir tidak boleh di masa depan.');
        o.ttl = undefined; // format lama (teks bebas) diganti tempat + tanggal terpisah
        if (o.nis && L.some(x => x.id !== id && x.r === r && x.nis === o.nis))
            return sorotKolom($('#ni'), `${r === 'guru' ? 'NIP' : 'NIS'} ${o.nis} sudah dipakai akun lain.`);
        if (r === 'ortu') {
            o.anak = anakDipilih;
            o.hub = hub;
        }
        const rombelDipilih = r === 'siswa' ? $('#rbs').value : '',
            mapelDicentang = $$('#kl input:checked').map(i => i.value);
        if (PAKAI_API) {
            const isi = {
                ...o,
                p,
                anak: o.anak || [],
                hub: o.hub || '',
                rombel: rombelDipilih,
                kelas: r === 'siswa' ? mapelDicentang : [],
                versi: id ? L.find(y => y.id === id).versi : undefined
            };
            const hasil = await api(id ? 'PUT' : 'POST', 'pengguna' + (id ? '/' + id : ''), isi);
            if (hasil.status === 409) return segarkanDariServer(hasil.galat, 0);
            if (!hasil.ok) {
                const kolom = hasil.kolom && $(KOLOM_SERVER[hasil.kolom] || '#_');
                return kolom && !kolom.closest('[hidden]') ? sorotKolom(kolom, hasil.galat) : flash(hasil.galat);
            }
            return segarkanDariServer(pesanSimpan(id, p, un));
        }
        let x;
        if (id) {
            x = L.find(y => y.id === id);
            Object.assign(x, o);
            if (p) {
                x.p = p;
                delete x.minta;
            }
            if (r !== 'ortu') {
                delete x.anak;
                delete x.hub;
            }
        } else {
            x = { id: uid('u'), p, ...o };
            L.push(x);
        }
        // rombel (siswa): satu rombel per tahun ajaran; kelas di luar rombel mengikuti centang
        R.forEach(rombelCocok => {
            const sudahAnggota = rombelCocok.members.includes(x.id);
            if (rombelCocok.id === rombelDipilih && !sudahAnggota) {
                rombelCocok.members.push(x.id);
                syncR(rombelCocok);
            } else if (rombelCocok.id !== rombelDipilih && sudahAnggota) {
                rombelCocok.members = rombelCocok.members.filter(m => m !== x.id);
                syncR(rombelCocok);
            }
        });
        lain.forEach(k => {
            k.members = k.members.filter(m => m !== x.id);
            if (r === 'siswa' && mapelDicentang.includes(k.id)) k.members.push(x.id);
        });
        if (!(await save())) return;
        P.pengguna();
        flash(pesanSimpan(id, p, un), 1);
    };

    // ----- Impor CSV -----
    $('#contoh').onclick = e => {
        e.preventDefault();
        unduh(
            'contoh-impor-pengguna.csv',
            csv([
                ['nama', 'username', 'password', 'peran', 'nis', 'rombel', 'anak', 'hubungan', 'hp', 'email'],
                ['Budi Hartono', 'budih', '', 'siswa', '2425001', R[0] ? R[0].nama : 'XI IPA 1', '', '', '', ''],
                ['Siti Aminah', 'sitia', '', 'ortu', '', '', 'budih', 'ibu', '081234567890', ''],
                ['Dra. Wati Lestari', 'wati', '', 'guru', '197501012000032001', '', '', '', '', 'wati@sekolah.sch.id']
            ])
        );
    };
    $('#impc').onclick = () => $('#impf').click();
    $('#hix').onclick = () => {
        $('#hi').hidden = true;
        $('#impc').focus();
    };
    $('#impf').onchange = async () => {
        const berkasCsv = $('#impf').files[0];
        if (!berkasCsv) return;
        $('#impf').value = '';
        $('#hi').hidden = true;
        let csvText;
        try {
            csvText = await berkasCsv.text();
        } catch {
            return flash('Berkas CSV tidak dapat dibaca. Pilih berkas lain dan coba lagi.');
        }
        const { rows, rusak } = bacaCSV(csvText);
        const h = (rows.shift()?.r || []).map(x => x.trim().toLowerCase()),
            col = (r, k) => (r[h.indexOf(k)] || '').trim();
        if (!h.length && rusak)
            return flash(`Baris ${rusak}: tanda kutip pembuka tidak ditutup. Perbaiki berkas lalu coba lagi.`);
        if (!['nama', 'username', 'peran'].every(k => h.includes(k)))
            return flash('Kolom wajib: nama, username, peran. Unduh contoh CSV untuk format lengkapnya.');
        const ok = [],
            gagal = [],
            peringatan = [],
            peran = r => col(r, 'peran').toLowerCase().replace('orang tua', 'ortu');
        if (rusak)
            gagal.push({
                no: rusak,
                akun: '',
                pesan: 'Tanda kutip pembuka tidak ditutup, sehingga baris ini dan semua baris setelahnya tidak diproses.'
            });
        if (PAKAI_API) {
            // Server memeriksa tiap baris dengan aturan yang sama seperti formulir dan membuat password acak bila kosong
            const kolomCsv = [
                'nama',
                'username',
                'password',
                'peran',
                'nis',
                'rombel',
                'anak',
                'hubungan',
                'hp',
                'email'
            ];
            const hasil = await api('POST', 'pengguna/impor', {
                baris: rows.map(({ r, no }) => ({ no, ...Object.fromEntries(kolomCsv.map(k => [k, col(r, k)])) }))
            });
            if (!hasil.ok) return flash(hasil.galat);
            ok.push(...hasil.data.dibuat.map(x => [x.n, x.u, x.p, ROLE[x.r]]));
            gagal.push(...hasil.data.gagal);
            peringatan.push(...hasil.data.peringatan);
            try {
                await muatData.pengguna();
            } catch (e) {
                flash(e.message);
            }
        } else {
            // siswa diproses lebih dulu agar kolom "anak" milik orang tua bisa merujuk siswa di berkas yang sama
            rows.sort((a, b) => (peran(a.r) === 'ortu') - (peran(b.r) === 'ortu')).forEach(({ r, no }) => {
                const n = col(r, 'nama'),
                    un = col(r, 'username'),
                    peranBaris = peran(r),
                    tolak = pesan => gagal.push({ no, akun: un || n, pesan });
                if (!n || !un) return tolak('nama dan username wajib diisi');
                if (/\s/.test(un)) return tolak('username tidak boleh mengandung spasi');
                if (!Object.hasOwn(ROLE, peranBaris) || peranBaris === 'admin')
                    return tolak('peran harus siswa, guru, atau ortu');
                if (db.users.some(x => x.u.toLowerCase() === un.toLowerCase())) return tolak('username sudah dipakai');
                const pw = col(r, 'password') || sandi();
                if (pw.length < 6) return tolak('password minimal 6 karakter (atau kosongkan agar dibuatkan otomatis)');
                // Aturan yang sama dengan form Ubah pengguna, agar akun hasil impor tetap bisa disunting
                const nis = col(r, 'nis'),
                    hp = col(r, 'hp'),
                    hubunganBaris = col(r, 'hubungan').toLowerCase(),
                    email = col(r, 'email');
                if (nis && db.users.some(y => y.r === peranBaris && y.nis === nis))
                    return tolak(`${peranBaris === 'guru' ? 'NIP' : 'NIS'} ${nis} sudah dipakai akun lain`);
                if (hp && !tautanWhatsApp(hp, '')) return tolak('nomor HP tidak valid, contoh 081234567890');
                // Aturan bawaan browser yang sama dengan kolom email bertipe email di form Ubah pengguna
                if (
                    email &&
                    !Object.assign(document.createElement('input'), { type: 'email', value: email }).checkValidity()
                )
                    return tolak('email tidak valid, contoh nama@sekolah.sch.id');
                if (peranBaris === 'ortu' && !['ayah', 'ibu', 'wali'].includes(hubunganBaris))
                    return tolak('kolom hubungan harus ayah, ibu, atau wali');
                const x = {
                    id: uid('u'),
                    n,
                    u: un,
                    p: pw,
                    r: peranBaris,
                    nis,
                    hp,
                    email
                };
                if (peranBaris === 'ortu') {
                    const anak = col(r, 'anak')
                        .split(/[|/]/)
                        .map(s => s.trim().toLowerCase())
                        .filter(Boolean)
                        .map(a => (db.users.find(y => y.r === 'siswa' && y.u.toLowerCase() === a) || {}).id);
                    if (!anak.length || anak.some(a => !a))
                        return tolak(
                            'kolom anak harus berisi username siswa yang sudah ada (pisahkan beberapa anak dengan |)'
                        );
                    x.anak = anak;
                    x.hub = hubunganBaris;
                }
                db.users.push(x);
                ok.push([n, un, pw, ROLE[peranBaris]]);
                const rn = col(r, 'rombel');
                if (peranBaris === 'siswa' && rn) {
                    const rombelCocok = R.find(z => z.nama.toLowerCase() === rn.toLowerCase());
                    if (rombelCocok) {
                        rombelCocok.members.push(x.id);
                        syncR(rombelCocok);
                    } else
                        peringatan.push({
                            no,
                            akun: un,
                            pesan: `Kelas “${rn}” tidak ditemukan. Atur kelas melalui Ubah pengguna.`
                        });
                }
            });
            if (!(await save())) return;
        }
        P.pengguna();
        $('#hi').hidden = false;
        $('#hij').textContent =
            `${ok.length} akun dibuat. ${gagal.length} baris gagal.` +
            (rusak ? ` Baris ${rusak} sampai akhir berkas tidak diproses.` : '');
        const tampilCatatan = (id, catatan) =>
            daftar(
                id,
                't-li',
                catatan
                    .sort((a, b) => a.no - b.no)
                    .map(x => ({ baris: 'Baris ' + x.no + (x.akun ? ' · ' + x.akun : ''), pesan: x.pesan }))
            );
        tampilCatatan('#hil', gagal);
        tampilCatatan('#hip', peringatan);
        $('#hiu').hidden = !ok.length;
        $('#hiu').onclick = () =>
            unduh(
                'akun-baru-' + new Date().toISOString().slice(0, 10) + '.csv',
                csv([['Nama', 'Username', 'Password', 'Peran'], ...ok])
            );
        $('#hij').focus();
    };
    segarkanForm();
};
