(() => {
    const $ = id => document.getElementById(id);
    const konten = $('konten');
    let sesi, csrf;

    const el = (tag, teks = '', atribut = {}) => {
        const elemen = document.createElement(tag);
        elemen.textContent = teks;
        for (const [nama, nilai] of Object.entries(atribut)) elemen.setAttribute(nama, nilai);
        return elemen;
    };

    async function api(path, method = 'GET', body) {
        const headers = { Accept: 'application/json' };
        if (method !== 'GET') headers['X-CSRF-TOKEN'] = csrf;
        if (body && !(body instanceof FormData)) {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(body);
        }

        const response = await fetch('/api/' + path, { method, headers, body, credentials: 'same-origin' });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            const pesan =
                response.status === 419 || response.status === 401
                    ? 'Sesi berakhir. Simpan salinan isian jika perlu, lalu masuk lagi.'
                    : data.galat || data.message || 'Permintaan belum berhasil. Coba lagi.';
            throw Object.assign(new Error(pesan), { kolom: data.kolom, status: response.status });
        }
        return data;
    }

    function pesan(elemen, teks, salah = false, fokus = false) {
        elemen.setAttribute('role', salah ? 'alert' : 'status');
        elemen.classList.toggle('ok', !salah && Boolean(teks));
        elemen.textContent = teks;
        if (fokus) elemen.focus();
    }

    function buatKolom(form, label, nama, jenis = 'text', atribut = {}, nilai = '') {
        const pembungkus = el('label', label);
        const isian = el(jenis === 'textarea' ? 'textarea' : 'input', '', { name: nama, ...atribut });
        if (jenis !== 'textarea') isian.type = jenis;
        if (jenis !== 'file') isian.value = nilai ?? '';
        pembungkus.append(isian);
        form.append(pembungkus);
        return isian;
    }

    function pasangSimpan(form, simpan, konflik) {
        const tombol = form.querySelector('[type=submit]');
        const status = form.querySelector(':scope > .pesan');
        const tandai = isian => {
            isian.setAttribute('aria-invalid', 'true');
            isian.focus();
            if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
                isian.animate(
                    [
                        { transform: 'translateX(0)' },
                        { transform: 'translateX(-4px)' },
                        { transform: 'translateX(4px)' },
                        { transform: 'translateX(0)' }
                    ],
                    { duration: 180 }
                );
            }
        };
        form.addEventListener(
            'invalid',
            event => {
                if (form.querySelector('input:invalid, select:invalid, textarea:invalid') === event.target)
                    tandai(event.target);
            },
            true
        );
        form.addEventListener('input', event => {
            if (event.target.validity?.valid) event.target.removeAttribute('aria-invalid');
        });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (tombol.disabled) return;
            const data = new FormData(form, event.submitter);
            for (const isian of form.querySelectorAll('[aria-invalid]')) isian.removeAttribute('aria-invalid');
            tombol.disabled = true;
            form.setAttribute('aria-busy', 'true');
            pesan(status, 'Menyimpan…');
            try {
                const teks = await simpan(data, event.submitter);
                pesan(status, teks, false, true);
            } catch (error) {
                const isian = error.kolom && form.elements.namedItem(error.kolom);
                const bisaFokus = isian instanceof HTMLElement;
                pesan(
                    status,
                    error.status
                        ? error.message
                        : 'Koneksi terputus. Isian tetap ada. Periksa data terbaru sebelum mencoba lagi.',
                    true,
                    !bisaFokus
                );
                if (bisaFokus) tandai(isian);
                if (error.status === 409 && konflik) konflik.hidden = false;
            } finally {
                form.removeAttribute('aria-busy');
                tombol.disabled = false;
            }
        });
    }

    function akhirForm(form, label) {
        form.append(
            el('button', label, { type: 'submit' }),
            el('p', '', { role: 'status', tabindex: '-1', class: 'pesan' })
        );
    }

    function konflikForm(form, muat) {
        const tombol = el('button', 'Tinjau versi terbaru', { type: 'button', class: 'sekunder' });
        const info = el('p', '', { role: 'status', tabindex: '-1' });
        tombol.hidden = true;
        info.hidden = true;
        form.append(tombol, info);
        tombol.addEventListener('click', async () => {
            tombol.disabled = true;
            info.hidden = false;
            try {
                pesan(info, await muat(), false, true);
                tombol.hidden = true;
            } catch (error) {
                pesan(info, error.message, true, true);
            } finally {
                tombol.disabled = false;
            }
        });
        return tombol;
    }

    function kartu(judul) {
        const item = el('article', '', { class: 'kartu' });
        item.append(el('h2', judul));
        return item;
    }

    function tautanBerkas(nama, tersedia, path) {
        if (!nama) return null;
        return tersedia ? el('a', nama, { href: '/api/' + path }) : el('p', nama + ' · Berkas tidak tersedia');
    }

    function tampilTugas(tugas, lampiran = true) {
        const item = kartu(tugas.judul);
        item.append(el('p', tugas.mapel + ' · ' + tugas.kelas), el('p', tugas.desk));
        item.append(el('p', 'Tenggat ' + new Date(tugas.tenggat).toLocaleString('id-ID') + ' · Maksimal ' + tugas.max));
        const link = tautanBerkas(
            tugas.file,
            tugas.lampiranTersedia,
            'tugas/' + encodeURIComponent(tugas.id) + '/lampiran'
        );
        if (lampiran && link) item.append(link);
        return item;
    }

    async function admin() {
        const [{ pengguna }, { mapel }] = await Promise.all([api('pengguna'), api('mapel')]);
        const akun = kartu('Akun sekolah');
        const label = el('label', 'Cari akun', { class: 'filter' });
        const cari = el('input', '', { type: 'search' });
        const jumlah = el('p', '', { role: 'status' });
        const daftar = el('ul', '', { class: 'daftar' });
        label.append(cari);
        const tampil = () => {
            const cocok = pengguna.filter(baris =>
                (baris.n + ' ' + baris.u).toLowerCase().includes(cari.value.toLowerCase())
            );
            jumlah.textContent = cocok.length + ' akun';
            daftar.replaceChildren(...cocok.map(baris => el('li', baris.n + ' · ' + baris.r)));
        };
        cari.addEventListener('input', tampil);
        tampil();
        akun.append(label, jumlah, daftar);
        const kelas = kartu('Mata pelajaran aktif');
        const baris = el('ul', '', { class: 'daftar' });
        baris.append(...mapel.map(x => el('li', x.nama + ' · ' + x.mapel)));
        kelas.append(baris);
        konten.append(akun, kelas);
    }

    function formNilai(isi, tugas) {
        const label = el('section', '', { 'aria-label': 'Penilaian ' + isi.namaSiswa });
        label.append(el('h3', isi.namaSiswa), el('p', isi.teks ?? ''), el('p', isi.st));
        const link = tautanBerkas(isi.file, isi.berkasTersedia, 'jawaban/' + encodeURIComponent(isi.id) + '/berkas');
        if (link) label.append(link);
        const form = el('form');
        buatKolom(
            form,
            'Nilai ' + isi.namaSiswa,
            'nilai',
            'number',
            { min: '0', max: tugas.max, step: '1', required: '' },
            isi.nilai
        );
        buatKolom(form, 'Umpan balik', 'fb', 'textarea', { maxlength: '5000' }, isi.fb);
        akhirForm(form, 'Simpan nilai');
        const konflik = konflikForm(form, async () => {
            const data = await api('tugas/' + encodeURIComponent(tugas.id) + '/jawaban');
            const terbaru = data.jawaban.find(item => item.id === isi.id);
            if (!terbaru) return 'Jawaban ini sudah tidak tersedia.';
            isi.versi = terbaru.versi;
            return (
                'Versi server memuat nilai ' +
                (terbaru.nilai ?? 'kosong') +
                '. Draf Anda tetap ada. Simpan ulang bila sudah ditinjau.'
            );
        });
        pasangSimpan(
            form,
            async data => {
                const hasil = await api('jawaban/' + encodeURIComponent(isi.id) + '/nilai', 'PUT', {
                    nilai: data.get('nilai'),
                    fb: data.get('fb'),
                    versi: isi.versi
                });
                isi.versi = hasil.jawaban.versi;
                konflik.hidden = true;
                return 'Nilai disimpan.';
            },
            konflik
        );
        label.append(form);
        return label;
    }

    function tambahTugasGuru(daftar, tugas) {
        const item = tampilTugas(tugas);
        const buka = el('button', 'Lihat jawaban ' + tugas.judul, { type: 'button', class: 'sekunder' });
        const isi = el('div');
        buka.addEventListener('click', async () => {
            try {
                const hasil = await api('tugas/' + encodeURIComponent(tugas.id) + '/jawaban');
                if (hasil.jawaban.length) isi.replaceChildren(...hasil.jawaban.map(x => formNilai(x, tugas)));
                else isi.replaceChildren(el('p', 'Belum ada jawaban.'));
                if (hasil.belum.length)
                    isi.append(el('p', 'Belum mengumpulkan: ' + hasil.belum.map(x => x.nama).join(', ')));
            } catch (error) {
                isi.replaceChildren(el('p', error.message, { role: 'alert' }));
            }
        });
        item.append(el('p'), buka, isi);
        daftar.append(item);
    }

    async function guru() {
        const [{ mapel }, { tugas }] = await Promise.all([api('mapel'), api('tugas')]);
        const tambah = kartu('Buat tugas');
        const daftar = el('section', '', { 'aria-label': 'Daftar tugas' });
        const form = el('form');
        const label = el('label', 'Mata pelajaran');
        const pilih = el('select', '', { name: 'k', required: '' });
        pilih.append(el('option', 'Pilih mata pelajaran', { value: '' }));
        pilih.append(...mapel.map(x => el('option', x.nama + ' · ' + x.mapel, { value: x.id })));
        label.append(pilih);
        form.append(label);
        buatKolom(form, 'Judul tugas', 'judul', 'text', { required: '', maxlength: '150' });
        buatKolom(form, 'Deskripsi', 'desk', 'textarea', { required: '', maxlength: '5000' });
        buatKolom(form, 'Tenggat WIB (YYYY-MM-DD HH:mm)', 'tenggat', 'text', {
            required: '',
            pattern: '[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}',
            placeholder: 'YYYY-MM-DD HH:mm'
        });
        buatKolom(form, 'Nilai maksimal', 'max', 'number', { required: '', min: '1', max: '100', step: '1' }, 100);
        buatKolom(form, 'Lampiran soal', 'lampiran', 'file');
        akhirForm(form, 'Terbitkan tugas');
        pasangSimpan(form, async data => {
            data.set('tenggat', data.get('tenggat').replace(' ', 'T') + ':00+07:00');
            const hasil = await api('tugas', 'POST', data);
            tambahTugasGuru(daftar, hasil.tugas);
            form.reset();
            return 'Tugas diterbitkan.';
        });
        tambah.append(form);
        tugas.forEach(baris => tambahTugasGuru(daftar, baris));
        konten.append(tambah, daftar);
    }

    async function siswa() {
        const { tugas } = await api('tugas');
        for (const baris of tugas) {
            const item = tampilTugas(baris);
            let isi = baris.jawaban;
            const statusJawaban = el('p', isi ? isi.st : 'Belum dikumpulkan');
            const infoBerkas = el('div');
            const info = () => {
                infoBerkas.replaceChildren();
                if (isi?.file)
                    infoBerkas.append(
                        tautanBerkas(isi.file, isi.berkasTersedia, 'jawaban/' + encodeURIComponent(isi.id) + '/berkas')
                    );
            };
            info();
            item.append(statusJawaban, infoBerkas);
            if (isi?.nilai !== null && isi?.nilai !== undefined)
                item.append(el('p', 'Nilai ' + isi.nilai + '/' + baris.max, { class: 'nilai' }));
            if (baris.bolehKumpul) {
                const form = el('form');
                buatKolom(form, 'Jawaban tertulis', 'teks', 'textarea', { maxlength: '5000' }, isi?.teks);
                buatKolom(form, 'Tautan jawaban', 'tautan', 'url', { maxlength: '500' }, isi?.tautan);
                const file = buatKolom(form, 'Berkas jawaban', 'berkas', 'file');
                akhirForm(form, isi ? 'Kumpulkan ulang' : 'Kumpulkan jawaban');
                const konflik = konflikForm(form, async () => {
                    const terbaru = (await api('tugas')).tugas.find(x => x.id === baris.id);
                    if (!terbaru?.bolehKumpul) return 'Jawaban sudah tidak dapat diganti. Draf tetap terlihat.';
                    isi = terbaru.jawaban;
                    const teks = isi?.teks ? ' Jawaban di server: ' + isi.teks : '';
                    const berkas = isi?.file ? ' Berkas di server: ' + isi.file + '.' : '';
                    return 'Draf Anda tetap ada.' + teks + berkas + ' Simpan ulang bila sudah ditinjau.';
                });
                pasangSimpan(
                    form,
                    async data => {
                        data.set('_method', 'PUT');
                        if (isi) data.set('versi', String(isi.versi));
                        const hasil = await api('tugas/' + encodeURIComponent(baris.id) + '/jawaban', 'POST', data);
                        isi = hasil.jawaban;
                        file.value = '';
                        konflik.hidden = true;
                        statusJawaban.textContent = isi.st;
                        form.querySelector('[type=submit]').textContent = 'Kumpulkan ulang';
                        info();
                        return isi.terlambat ? 'Jawaban terkumpul setelah tenggat.' : 'Jawaban terkumpul.';
                    },
                    konflik
                );
                item.append(form);
            }
            konten.append(item);
        }
        if (!tugas.length) konten.append(el('p', 'Belum ada tugas.'));
    }

    function nilaiAnak(riwayat, wadah) {
        wadah.replaceChildren();
        for (const baris of riwayat) {
            const item = kartu(baris.judul);
            item.append(el('p', baris.namaSiswa + ' · ' + baris.mapel + ' · ' + baris.sem + ' ' + baris.tahun));
            item.append(
                el('p', baris.nilai === null ? baris.st : 'Nilai ' + baris.nilai + '/' + baris.max, { class: 'nilai' })
            );
            if (baris.fb) item.append(el('p', baris.fb));
            wadah.append(item);
        }
        if (!riwayat.length) wadah.append(el('p', 'Belum ada hasil tugas.'));
    }

    async function orangTua() {
        const { anak, riwayat } = await api('riwayat');
        const wadah = el('div');
        if (anak.length > 1) {
            const label = el('label', 'Pilih anak', { class: 'filter' });
            const pilih = el('select');
            pilih.append(el('option', 'Semua anak', { value: '' }));
            pilih.append(...anak.map(x => el('option', x.nama, { value: x.id })));
            pilih.addEventListener('change', () =>
                nilaiAnak(
                    riwayat.filter(x => !pilih.value || x.s === pilih.value),
                    wadah
                )
            );
            label.append(pilih);
            konten.append(label);
        }
        nilaiAnak(riwayat, wadah);
        konten.append(wadah);
    }

    async function tampil(data) {
        sesi = data.pengguna;
        csrf = data.csrf;
        $('masuk-panel').hidden = Boolean(sesi);
        $('ruang').hidden = !sesi;
        $('keluar').hidden = !sesi;
        konten.replaceChildren();
        konten.hidden = false;
        const menu = $('menu-integrasi');
        const akademik = $('akademik');
        menu.replaceChildren();
        akademik.replaceChildren();
        akademik.hidden = true;
        if (!sesi) {
            $('masuk').reset();
            $('masuk').elements.username.focus();
            return;
        }

        const peran = {
            admin: ['Administrasi', admin],
            guru: ['Tugas dan penilaian', guru],
            siswa: ['Tugas saya', siswa],
            ortu: ['Hasil tugas anak', orangTua]
        };
        const [judul, isi] = peran[sesi.r];
        const halaman = $('halaman');
        halaman.textContent = judul;
        $('profil').textContent = sesi.n;
        const namaAwal = { admin: 'Administrasi', guru: 'Tugas', siswa: 'Tugas', ortu: 'Hasil tugas' };
        const menuPeran = [['Rapor', 'rapor']];
        if (['guru', 'siswa'].includes(sesi.r)) menuPeran.unshift(['Kuis', 'kuis']);
        if (sesi.r !== 'admin') menuPeran.splice(menuPeran.length - 1, 0, ['Presensi', 'presensi']);
        const panel = window.elmaAkademik(
            { api, el, pesan, kartu, buatKolom, akhirForm, konflikForm, pasangSimpan },
            sesi
        );
        for (const [label, tujuan] of [[namaAwal[sesi.r], 'awal'], ...menuPeran]) {
            const tombol = el('button', label, { type: 'button', class: 'sekunder' });
            if (tujuan === 'awal') tombol.setAttribute('aria-current', 'page');
            tombol.addEventListener('click', () => {
                if (tombol.hasAttribute('aria-current')) return;
                menu.querySelector('[aria-current]')?.removeAttribute('aria-current');
                tombol.setAttribute('aria-current', 'page');
                konten.hidden = tujuan !== 'awal';
                akademik.hidden = tujuan === 'awal';
                halaman.textContent = tujuan === 'awal' ? judul : label;
                halaman.focus();
                if (tujuan === 'awal') return;
                let wadah = akademik.querySelector('[data-menu="' + tujuan + '"]');
                if (!wadah) {
                    wadah = el('section', '', { 'data-menu': tujuan, 'aria-label': label });
                    akademik.append(wadah);
                    panel.buka(tujuan, wadah);
                }
                for (const bagian of akademik.children) bagian.hidden = bagian !== wadah;
            });
            menu.append(tombol);
        }
        await isi();
        if (!konten.hidden) halaman.focus();
    }

    pasangSimpan($('masuk'), async data => {
        await tampil(await api('sesi', 'POST', data));
        return '';
    });

    $('keluar').addEventListener('click', async () => {
        try {
            await tampil(await api('sesi', 'DELETE'));
        } catch (error) {
            pesan($('aplikasi-status'), error.message, true, true);
        }
    });

    api('sesi')
        .then(async data => {
            pesan($('aplikasi-status'), '');
            await tampil(data);
        })
        .catch(error => pesan($('aplikasi-status'), error.message, true, true));
})();
