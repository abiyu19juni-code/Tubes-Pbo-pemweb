window.elmaAkademik = ({ api, el, pesan, kartu, buatKolom, akhirForm, konflikForm, pasangSimpan }, sesi) => {
    const id = encodeURIComponent;
    const namaHari = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
    const statusHadir = { H: 'Hadir', I: 'Izin', S: 'Sakit', A: 'Alpa' };
    const waktu = tanggal =>
        new Date(tanggal).toLocaleString('id-ID', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'Asia/Jakarta'
        }) + ' WIB';
    const jam = (mulai, akhir) => (mulai && akhir ? ` · ${mulai.slice(0, 5)}–${akhir.slice(0, 5)}` : '');
    const opsi = (nilai, nama) => el('option', nama, { value: nilai });
    const tombol = (teks, atribut = {}) => el('button', teks, { type: 'button', class: 'sekunder', ...atribut });
    const status = () => el('p', '', { role: 'status', tabindex: '-1', class: 'pesan' });
    const tampil = (node, teks) => node.append(el('p', teks));
    const labelPilihan = (wadah, teks, nama, pilihan) => {
        const label = el('label', teks);
        const pilih = el('select', '', { name: nama, required: '' });
        pilih.append(...pilihan);
        label.append(pilih);
        wadah.append(label);
        return pilih;
    };
    const centang = (form, teks, nama, awal = true) => {
        const label = el('label', '', { class: 'sebaris' });
        const input = el('input', '', { type: 'checkbox', name: nama });
        input.checked = awal;
        input.defaultChecked = awal;
        label.append(input, document.createTextNode(teks));
        form.append(label);
    };
    const action = (button, p, jalankan) => {
        button.addEventListener('click', async () => {
            button.disabled = true;
            pesan(p, 'Memuat…');
            try {
                pesan(p, '');
                await jalankan();
            } catch (error) {
                pesan(p, error.status ? error.message : 'Koneksi terputus. Coba lagi.', true, true);
            } finally {
                button.disabled = false;
            }
        });
    };
    const semester = p => new URLSearchParams({ tahun: p.tahun_ajaran, semester: p.semester });
    const kalimatRekap = r =>
        r.total
            ? `${r.persen}% kehadiran · ${r.hadir} hadir · ${r.izin} izin · ${r.sakit} sakit · ${r.alpa} alpa`
            : 'Belum ada presensi.';

    function butir(pertanyaan) {
        const blok = el('fieldset', '', { class: 'butir-kuis' });
        blok.append(el('legend', 'Soal'));
        buatKolom(blok, 'Pertanyaan', 'q', 'textarea', { required: '', maxlength: '5000' }, pertanyaan?.q);
        ['A', 'B', 'C', 'D'].forEach((huruf, i) =>
            buatKolom(
                blok,
                'Pilihan ' + huruf,
                'opsi' + i,
                'text',
                { required: '', maxlength: '500' },
                pertanyaan?.o[i]
            )
        );
        const kunci = labelPilihan(blok, 'Jawaban benar', 'kunci', [
            opsi('', 'Pilih jawaban'),
            ...['A', 'B', 'C', 'D'].map((huruf, i) => opsi(i, huruf))
        ]);
        kunci.value = pertanyaan?.a ?? '';
        return blok;
    }

    function pengaturanHasil(form, q = {}) {
        centang(form, 'Tampilkan nilai ke siswa', 'tampilkanNilai', q.tampilkanNilai);
        centang(form, 'Izinkan tinjauan dan kunci jawaban setelah kuis ditutup', 'izinkanTinjauan', q.izinkanTinjauan);
    }

    const bacaPengaturan = data => ({
        tampilkanNilai: data.has('tampilkanNilai'),
        izinkanTinjauan: data.has('izinkanTinjauan')
    });

    function editorKuis(form, awal = {}, isi = []) {
        buatKolom(form, 'Judul kuis', 'judul', 'text', { required: '', maxlength: '150' }, awal.judul);
        const wib = nilai =>
            nilai ? new Date(new Date(nilai).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 16) : '';
        buatKolom(form, 'Waktu buka (WIB)', 'buka', 'datetime-local', { required: '' }, wib(awal.buka));
        buatKolom(form, 'Waktu tutup (WIB)', 'tutup', 'datetime-local', { required: '' }, wib(awal.tutup));
        buatKolom(
            form,
            'Durasi (menit)',
            'durasi',
            'number',
            { required: '', min: '1', max: '300' },
            awal.durasi ?? 30
        );
        centang(form, 'Acak urutan soal', 'acak', awal.acak ?? false);
        pengaturanHasil(form, awal);
        const grup = el('div');
        form.append(grup);
        const tambah = tombol('Tambah soal');
        const nomorUlang = () => {
            Array.from(grup.children).forEach((blok, i) => {
                blok.querySelector('legend').textContent = 'Soal ' + (i + 1);
                blok.querySelector('button').disabled = grup.children.length === 1;
                blok.querySelector('textarea').name = `soal.${i}.q`;
                Array.from(blok.querySelectorAll('input')).forEach((input, j) => (input.name = `soal.${i}.o.${j}`));
                blok.querySelector('select').name = `soal.${i}.a`;
            });
            tambah.disabled = grup.children.length >= 100;
        };
        const tambahButir = (item, fokus = false) => {
            const blok = butir(item);
            const hapus = tombol('Hapus soal');
            hapus.addEventListener('click', () => {
                const tujuan = blok.nextElementSibling ?? blok.previousElementSibling;
                blok.remove();
                nomorUlang();
                tujuan?.querySelector('textarea').focus();
            });
            blok.append(hapus);
            grup.append(blok);
            nomorUlang();
            if (fokus) blok.querySelector('textarea').focus();
        };
        tambah.addEventListener('click', () => tambahButir(null, true));
        form.append(tambah);
        (isi.length ? isi : [null]).forEach(item => tambahButir(item));
        return {
            baca(data) {
                return {
                    judul: data.get('judul'),
                    buka: data.get('buka') + ':00+07:00',
                    tutup: data.get('tutup') + ':00+07:00',
                    durasi: data.get('durasi'),
                    acak: data.has('acak'),
                    ...bacaPengaturan(data),
                    soal: Array.from(grup.children, (blok, i) => ({
                        q: data.get(`soal.${i}.q`),
                        o: [0, 1, 2, 3].map(j => data.get(`soal.${i}.o.${j}`)),
                        a: data.get(`soal.${i}.a`)
                    }))
                };
            },
            kosongkan() {
                grup.replaceChildren();
                tambahButir(null);
            }
        };
    }

    function kuisGuru(wadah, q) {
        const item = kartu(q.judul);
        const identitas = el('p');
        const isi = el('div');
        const p = status();
        const kelola = tombol('Kelola ' + q.judul, { 'aria-expanded': 'false' });
        const path = 'kuis/' + id(q.id);
        const segarkan = () => {
            item.querySelector('h2').textContent = q.judul;
            identitas.textContent = q.mapel + ' · ' + waktu(q.buka) + ' – ' + waktu(q.tutup);
            kelola.textContent = 'Kelola ' + q.judul;
        };
        segarkan();
        action(kelola, p, async () => {
            if (kelola.getAttribute('aria-expanded') === 'true') {
                isi.hidden = true;
                kelola.setAttribute('aria-expanded', 'false');
                return;
            }
            isi.hidden = false;
            if (isi.childElementCount) {
                kelola.setAttribute('aria-expanded', 'true');
                return;
            }
            const data = await api(path + '/rekap');
            q = data.kuis;
            const ringkas = el('details');
            ringkas.append(el('summary', 'Rekap siswa'));
            if (data.percobaan.length) {
                const daftar = el('ul');
                daftar.append(...data.percobaan.map(x => el('li', x.nama + ' · ' + (x.skor ?? 'Sedang dikerjakan'))));
                ringkas.append(daftar);
            } else tampil(ringkas, 'Belum ada siswa yang memulai kuis.');
            const form = el('form');
            const editor = data.percobaan.length ? null : editorKuis(form, q, data.soal);
            if (!editor) pengaturanHasil(form, q);
            akhirForm(form, editor ? 'Simpan perubahan kuis' : 'Simpan pengaturan hasil');
            const konflik = konflikForm(form, async () => {
                const baru = await api(path + '/rekap');
                q = baru.kuis;
                if (editor && baru.percobaan.length)
                    return 'Siswa sudah memulai kuis. Draf masih tampil untuk ditinjau.';
                return 'Judul di server: ' + q.judul + '. Periksa draf sebelum menyimpan ulang.';
            });
            pasangSimpan(
                form,
                async dataForm => {
                    const isian = editor ? editor.baca(dataForm) : bacaPengaturan(dataForm);
                    q = (await api(path, 'PUT', { ...isian, versi: q.versi })).kuis;
                    segarkan();
                    konflik.hidden = true;
                    return 'Perubahan kuis disimpan.';
                },
                konflik
            );
            isi.append(ringkas, form);
            kelola.setAttribute('aria-expanded', 'true');
            ringkas.querySelector('summary').focus();
        });
        item.append(identitas, kelola, p, isi);
        wadah.prepend(item);
    }

    function hasilKuis(q, hasil, isi) {
        isi.replaceChildren(el('h3', 'Kuis terkumpul'));
        tampil(isi, Object.hasOwn(hasil, 'skor') ? 'Nilai ' + hasil.skor : 'Nilai disembunyikan oleh guru.');
        if (!hasil.soal) {
            tampil(
                isi,
                q.izinkanTinjauan ? 'Tinjauan tersedia setelah kuis ditutup.' : 'Guru menonaktifkan tinjauan kuis.'
            );
            return;
        }
        for (const soal of hasil.soal) {
            const blok = el('section', '', { class: 'kartu' });
            blok.append(el('h3', soal.q));
            tampil(blok, 'Jawaban Anda: ' + (soal.pilihan === null ? 'Kosong' : soal.o[soal.pilihan]));
            tampil(blok, 'Jawaban benar: ' + soal.o[soal.a]);
            isi.append(blok);
        }
    }

    function kuisSiswa(wadah, q) {
        const item = kartu(q.judul);
        const info = el('p', q.status);
        const p = status();
        const isi = el('div');
        const path = 'kuis/' + id(q.id);
        const buka = tombol('Buka ' + q.judul);
        action(buka, p, async () => {
            const hasil = q.status === 'selesai' ? await api(path + '/hasil') : await api(path + '/mulai', 'POST');
            if (hasil.status === 'selesai') {
                q.status = 'selesai';
                info.textContent = 'Selesai';
                hasilKuis(q, hasil, isi);
                isi.querySelector('h3').tabIndex = -1;
                isi.querySelector('h3').focus();
                return;
            }
            buka.hidden = true;
            let versi = hasil.versi;
            const form = el('form');
            const kolom = el('fieldset', '', { class: 'lembar-kuis' });
            kolom.append(el('legend', 'Jawaban kuis'));
            tampil(kolom, 'Batas pengerjaan ' + waktu(hasil.batas));
            const sisa = el('p', '', { role: 'timer' });
            const otomatis = status();
            kolom.append(sisa, otomatis);
            for (const soal of hasil.soal) {
                const blok = el('fieldset', '', { class: 'butir-kuis' });
                blok.append(el('legend', soal.q));
                soal.o.forEach((pilihan, i) => {
                    const label = el('label', '', { class: 'sebaris' });
                    const radio = el('input', '', { type: 'radio', name: 'soal-' + soal.urutan, value: i });
                    radio.checked = i === soal.pilihan;
                    label.append(radio, document.createTextNode(pilihan));
                    blok.append(label);
                });
                kolom.append(blok);
            }
            form.append(kolom);
            akhirForm(form, 'Simpan jawaban kuis');
            const simpan = form.querySelector('[type=submit]');
            const kirim = el('button', 'Kumpulkan kuis', { type: 'submit' });
            form.insertBefore(kirim, form.querySelector(':scope > .pesan'));
            const hasilAkhir = el('div');
            let interval;
            let antrean = Promise.resolve();
            let tertahan = false;
            let sudahTutup = false;
            let diServer = JSON.stringify(Object.fromEntries(hasil.soal.map(x => [x.urutan, x.pilihan])));
            const pilihanForm = data =>
                Object.fromEntries(
                    hasil.soal.map(x => [
                        x.urutan,
                        data.has('soal-' + x.urutan) ? Number(data.get('soal-' + x.urutan)) : null
                    ])
                );
            const simpanPilihan = async jawaban => {
                const serial = JSON.stringify(jawaban);
                if (serial !== diServer) {
                    versi = (await api(path + '/jawaban', 'PUT', { versi, jawaban })).versi;
                    diServer = serial;
                }
            };
            const selesai = data => {
                clearInterval(interval);
                q.status = 'selesai';
                info.textContent = 'Selesai';
                sudahTutup = true;
                const draf = Object.fromEntries(
                    hasil.soal.map(x => {
                        const dipilih = kolom.querySelector(`[name="soal-${x.urutan}"]:checked`);
                        return [x.urutan, dipilih ? Number(dipilih.value) : null];
                    })
                );
                kolom.disabled = true;
                kolom.hidden = JSON.stringify(draf) === diServer;
                if (!kolom.hidden) kolom.querySelector('legend').textContent = 'Draf jawaban di perangkat ini';
                sisa.hidden = true;
                otomatis.hidden = true;
                kirim.hidden = true;
                simpan.hidden = true;
                buka.hidden = false;
                konflik.hidden = true;
                hasilKuis(q, data, hasilAkhir);
            };
            const konflik = konflikForm(form, async () => {
                const baru = await api(path + '/mulai', 'POST');
                if (baru.status === 'selesai') {
                    selesai(baru);
                    return 'Waktu pengerjaan berakhir. Hasil sudah tercatat.';
                }
                versi = baru.versi;
                diServer = JSON.stringify(Object.fromEntries(baru.soal.map(x => [x.urutan, x.pilihan])));
                tertahan = false;
                const ringkas = baru.soal.map(x => x.q + ' — ' + (x.pilihan === null ? 'kosong' : x.o[x.pilihan]));
                return 'Jawaban di server: ' + ringkas.join('; ') + '. Draf tetap ada.';
            });
            form.addEventListener('change', () => {
                if (sudahTutup || tertahan) return;
                const jawaban = pilihanForm(new FormData(form));
                pesan(otomatis, 'Menyimpan jawaban…');
                antrean = antrean.then(async () => {
                    if (sudahTutup || tertahan) return;
                    try {
                        await simpanPilihan(jawaban);
                        pesan(otomatis, 'Jawaban tersimpan.');
                    } catch (error) {
                        tertahan = error.status === 409;
                        konflik.hidden = !tertahan;
                        pesan(
                            otomatis,
                            error.status ? error.message : 'Koneksi terputus. Pilihan masih ada. Coba simpan ulang.',
                            true
                        );
                    }
                });
            });
            pasangSimpan(
                form,
                async (data, pemicu) => {
                    const jawaban = pilihanForm(data);
                    kolom.inert = true;
                    try {
                        await antrean;
                        await simpanPilihan(jawaban);
                        konflik.hidden = true;
                        tertahan = false;
                        pesan(otomatis, '');
                        if (pemicu === kirim) {
                            selesai(await api(path + '/kumpul', 'POST', { versi }));
                            return 'Kuis terkumpul.';
                        }
                        return 'Jawaban kuis disimpan.';
                    } finally {
                        kolom.inert = false;
                    }
                },
                konflik
            );
            isi.replaceChildren(form, hasilAkhir);
            form.querySelector('input').focus();
            const detikAwal = (Date.parse(hasil.batas) - Date.parse(hasil.waktuServer)) / 1000;
            const mulaiTampil = performance.now();
            const bacaAkhir = async () => {
                await antrean;
                selesai(await api(path + '/hasil'));
                pesan(p, 'Waktu pengerjaan habis. Kuis terkumpul.', false, !item.closest('[hidden]'));
            };
            interval = setInterval(async () => {
                if (!form.isConnected) {
                    clearInterval(interval);
                    return;
                }
                const detik = Math.max(0, Math.ceil(detikAwal - (performance.now() - mulaiTampil) / 1000));
                sisa.textContent = `Sisa waktu ${Math.floor(detik / 60)}:${String(detik % 60).padStart(2, '0')}`;
                if (detik > 0) return;
                clearInterval(interval);
                sudahTutup = true;
                kolom.disabled = true;
                simpan.hidden = true;
                kirim.hidden = true;
                try {
                    await bacaAkhir();
                } catch {
                    const coba = tombol('Muat hasil kuis');
                    action(coba, p, async () => {
                        await bacaAkhir();
                        coba.remove();
                    });
                    hasilAkhir.append(coba);
                    pesan(p, 'Waktu pengerjaan habis. Muat hasil untuk melihat konfirmasi.', true);
                }
            }, 1000);
        });
        item.append(info, buka, p, isi);
        wadah.append(item);
    }

    async function kuis(wadah) {
        const { kuis: daftar } = await api('kuis');
        const list = el('div');
        if (sesi.r === 'guru') {
            const { mapel } = await api('mapel');
            const baru = kartu('Buat kuis');
            const form = el('form');
            labelPilihan(form, 'Mata pelajaran', 'k', [
                opsi('', 'Pilih mata pelajaran'),
                ...mapel.map(x => opsi(x.id, x.nama + ' · ' + x.mapel))
            ]);
            const editor = editorKuis(form);
            akhirForm(form, 'Terbitkan kuis');
            pasangSimpan(form, async data => {
                const hasil = await api('kuis', 'POST', { ...editor.baca(data), k: data.get('k') });
                kuisGuru(list, hasil.kuis);
                form.reset();
                editor.kosongkan();
                return 'Kuis diterbitkan.';
            });
            baru.append(form);
            wadah.append(baru);
            [...daftar].reverse().forEach(q => kuisGuru(list, q));
        } else {
            daftar.forEach(q => kuisSiswa(list, q));
        }
        if (!daftar.length && sesi.r === 'siswa') tampil(list, 'Belum ada kuis.');
        wadah.append(list);
    }

    function konfirmasiPresensi(wadah, mapel, hasil, pilihan, tanggal, sesiLama) {
        wadah.replaceChildren();
        const siswa = sesiLama?.siswa ?? hasil.anggota;
        const sesiLabel = sesiLama ?? pilihan;
        const panel = kartu('Presensi ' + mapel.mapel + ' · ' + mapel.nama_kelas);
        tampil(
            panel,
            tanggal + jam(sesiLabel.jam_mulai ?? sesiLabel.mulai, sesiLabel.jam_selesai ?? sesiLabel.selesai)
        );
        if (!siswa.length) {
            tampil(panel, 'Belum ada siswa pada pertemuan ini.');
            wadah.append(panel);
            return;
        }
        let versi = sesiLama?.versi;
        let jalur = pilihan ? { jadwal: pilihan.id } : { pertemuan: sesiLama.id };
        const form = el('form');
        buatKolom(form, 'Topik pertemuan', 'topik', 'text', { maxlength: '200' }, sesiLama?.topik);
        for (const murid of siswa) {
            const baris = el('fieldset', '', { class: 'baris-presensi' });
            baris.append(el('legend', murid.nama));
            const pilih = labelPilihan(
                baris,
                'Status ' + murid.nama,
                'status-' + murid.id,
                Object.entries(statusHadir).map(([nilai, label]) => opsi(nilai, label))
            );
            pilih.value = murid.status ?? 'H';
            buatKolom(
                baris,
                'Keterangan ' + murid.nama,
                'ket-' + murid.id,
                'text',
                { maxlength: '255' },
                murid.keterangan
            );
            form.append(baris);
        }
        akhirForm(form, 'Simpan presensi');
        const konflik = konflikForm(form, async () => {
            const baru = await api('mapel/' + id(mapel.id) + '/presensi');
            const rekam = jalur.pertemuan
                ? baru.pertemuan.find(x => x.id === jalur.pertemuan)
                : temukanSesi(baru, pilihan, tanggal);
            if (!rekam) return 'Sesi tidak ditemukan. Pilih lagi lewat jadwal atau riwayat setelah menyalin draf.';
            if (rekam.siswa.length !== siswa.length || rekam.siswa.some(x => !siswa.some(murid => murid.id === x.id))) {
                return 'Daftar siswa berubah. Buka kembali pertemuan dari riwayat setelah menyalin draf.';
            }
            versi = rekam.versi;
            return (
                'Topik di server: ' +
                (rekam.topik ?? 'kosong') +
                '. ' +
                rekam.siswa.map(x => x.nama + ' ' + statusHadir[x.status]).join(', ') +
                '. Draf tetap ada.'
            );
        });
        pasangSimpan(
            form,
            async formData => {
                const data = Object.fromEntries(siswa.map(x => [x.id, formData.get('status-' + x.id)]));
                const ket = Object.fromEntries(siswa.map(x => [x.id, formData.get('ket-' + x.id)]));
                const rekam = await api('presensi', 'PUT', {
                    ...jalur,
                    k: mapel.id,
                    tgl: tanggal,
                    topik: formData.get('topik'),
                    versi,
                    data,
                    ket
                });
                versi = rekam.versi;
                jalur = { pertemuan: rekam.id };
                konflik.hidden = true;
                return 'Presensi disimpan.';
            },
            konflik
        );
        panel.append(form);
        wadah.append(panel);
        form.elements.topik.focus();
    }

    function temukanSesi(hasil, jadwal, tanggal) {
        const catatan = hasil.pertemuan.filter(x => x.tanggal === tanggal);
        const langsung = catatan.find(x => x.jadwal_id === jadwal.id);
        if (langsung) return langsung;
        const lama = catatan.filter(
            x => !x.jadwal_id && x.slot_asal && x.jam_mulai === jadwal.mulai && x.jam_selesai === jadwal.selesai
        );
        if (lama.length > 1) return null;
        return lama[0] ?? catatan.find(x => !x.slot_asal && !x.jadwal_id && jadwal.pertama);
    }

    async function presensiGuru(wadah) {
        const { tgl, mapel, jadwal } = await api('presensi/agenda');
        const panel = kartu('Jadwal mengajar');
        const hasil = el('div');
        if (jadwal.length) {
            const form = el('form');
            labelPilihan(form, 'Jadwal kelas', 'jadwal', [
                opsi('', 'Pilih jadwal'),
                ...jadwal.map(j => {
                    const m = mapel.find(x => x.id === j.mapel_id);
                    return opsi(
                        j.id,
                        `${namaHari[j.hari - 1]} · ${m.nama_kelas} · ${m.mapel}` + jam(j.mulai, j.selesai)
                    );
                })
            ]);
            buatKolom(form, 'Tanggal pertemuan', 'tanggal', 'date', { required: '', max: tgl });
            akhirForm(form, 'Buka daftar siswa');
            pasangSimpan(form, async data => {
                const slot = jadwal.find(x => x.id === data.get('jadwal'));
                const tanggal = data.get('tanggal');
                const hari = new Date(tanggal + 'T00:00:00Z').getUTCDay() || 7;
                if (hari !== slot.hari)
                    throw Object.assign(new Error('Pilih tanggal pada hari ' + namaHari[slot.hari - 1] + '.'), {
                        status: 422,
                        kolom: 'tanggal'
                    });
                slot.pertama = jadwal.find(x => x.mapel_id === slot.mapel_id && x.hari === slot.hari)?.id === slot.id;
                const m = mapel.find(x => x.id === slot.mapel_id);
                const dataMapel = await api('mapel/' + id(m.id) + '/presensi');
                konfirmasiPresensi(hasil, m, dataMapel, slot, tanggal, temukanSesi(dataMapel, slot, tanggal));
                return '';
            });
            panel.append(form);
        } else tampil(panel, 'Belum ada jadwal mengajar. Minta admin menambahkan jadwal lewat menu Jadwal Pelajaran.');

        const arsip = kartu('Riwayat pertemuan');
        const detail = el('div');
        if (mapel.length) {
            const form = el('form');
            labelPilihan(form, 'Mata pelajaran riwayat', 'mapel', [
                opsi('', 'Pilih mata pelajaran'),
                ...mapel.map(m => opsi(m.id, m.nama_kelas + ' · ' + m.mapel))
            ]);
            akhirForm(form, 'Tampilkan riwayat');
            pasangSimpan(form, async data => {
                const m = mapel.find(x => x.id === data.get('mapel'));
                const dataMapel = await api('mapel/' + id(m.id) + '/presensi');
                detail.replaceChildren();
                if (!dataMapel.pertemuan.length) tampil(detail, 'Belum ada pertemuan tersimpan.');
                for (const rekam of dataMapel.pertemuan) {
                    const buka = tombol('Ubah ' + rekam.tanggal + jam(rekam.jam_mulai, rekam.jam_selesai));
                    buka.addEventListener('click', () =>
                        konfirmasiPresensi(hasil, m, dataMapel, null, rekam.tanggal, rekam)
                    );
                    const baris = el('div', '', { class: 'rekam-presensi' });
                    baris.append(buka);
                    if (rekam.topik) tampil(baris, rekam.topik);
                    detail.append(baris);
                }
                return dataMapel.pertemuan.length ? 'Riwayat ditampilkan.' : '';
            });
            arsip.append(form, detail);
        } else tampil(arsip, 'Belum ada mata pelajaran yang diampu.');
        wadah.append(panel, hasil, arsip);
    }

    async function presensi(wadah) {
        if (sesi.r === 'guru') return presensiGuru(wadah);
        const panel = kartu('Riwayat kehadiran');
        const { siswa } = await api('rapor/pilihan');
        if (!siswa.length) {
            tampil(panel, 'Belum ada akun anak yang terhubung.');
        } else {
            const form = el('form');
            const pilih = labelPilihan(
                form,
                sesi.r === 'ortu' ? 'Pilih anak' : 'Siswa',
                'siswa',
                siswa.map(x => opsi(x.id, x.nama))
            );
            const detail = el('div');
            const baca = async () => {
                const { pertemuan, rekap } = await api('presensi/siswa/' + id(pilih.value));
                detail.replaceChildren(el('p', kalimatRekap(rekap)));
                const daftar = el('ul');
                for (const x of pertemuan) {
                    const teks = `${x.tanggal}${jam(x.jam_mulai, x.jam_selesai)} · ${x.mapel} · ${x.nama_kelas} · ${statusHadir[x.status]}`;
                    daftar.append(el('li', teks + (x.keterangan ? ' · ' + x.keterangan : '')));
                }
                detail.append(daftar);
            };
            akhirForm(form, 'Lihat kehadiran');
            pasangSimpan(form, async () => {
                await baca();
                return 'Kehadiran ditampilkan.';
            });
            panel.append(form, detail);
            await baca();
        }
        wadah.append(panel);
    }

    function isiRapor(detail, data, query) {
        detail.replaceChildren();
        const panel = kartu('Rapor ' + data.siswa.nama);
        if (data.rombel) tampil(panel, data.rombel);
        tampil(panel, kalimatRekap(data.presensi));
        if (!data.mapel.length) tampil(panel, 'Belum ada nilai mata pelajaran pada semester ini.');
        for (const m of data.mapel) {
            const blok = el('section', '', { class: 'baris-rapor' });
            blok.append(el('h3', m.mapel + ' · ' + m.nama_kelas));
            const akhir = m.ditahan ? 'Nilai akhir ditahan' : 'Nilai akhir ' + (m.akhir ?? '–');
            blok.append(el('p', akhir + (m.predikat ? ' · Predikat ' + m.predikat : ''), { class: 'nilai' }));
            tampil(blok, `Tugas ${m.tugas ?? '–'} · Kuis ${m.ditahan ? 'ditahan' : (m.kuis ?? '–')} · KKM ${m.kkm}`);
            panel.append(blok);
        }
        panel.append(el('h3', 'Catatan wali kelas'));
        if (data.bolehMenulis) {
            let catatan = data.catatan;
            const form = el('form');
            buatKolom(form, 'Catatan untuk ' + data.siswa.nama, 'isi', 'textarea', { maxlength: '5000' }, catatan?.isi);
            akhirForm(form, 'Simpan catatan wali');
            const konflik = konflikForm(form, async () => {
                catatan = (await api('rapor?' + query)).catatan;
                return 'Catatan di server: ' + (catatan?.isi || 'kosong') + '. Draf tetap ada.';
            });
            pasangSimpan(
                form,
                async formData => {
                    const payload = { ...Object.fromEntries(query), isi: formData.get('isi'), versi: catatan?.versi };
                    catatan = (await api('rapor/catatan', 'PUT', payload)).catatan;
                    konflik.hidden = true;
                    return 'Catatan wali disimpan.';
                },
                konflik
            );
            panel.append(form);
        } else tampil(panel, data.catatan?.isi || 'Belum ada catatan wali kelas.');
        detail.append(panel);
    }

    async function rapor(wadah) {
        const data = await api('rapor/pilihan');
        const form = el('form', '', { class: 'filter' });
        const detail = el('div');
        const aktif = semester(data.periode).toString();
        const pilih = labelPilihan(
            form,
            'Semester rapor',
            'periode',
            data.pilihanPeriode.map(x =>
                opsi(
                    semester(x).toString(),
                    x.semester + ' ' + x.tahun_ajaran + (semester(x).toString() === aktif ? ' (aktif)' : '')
                )
            )
        );
        pilih.value = aktif;
        const siswa = labelPilihan(form, sesi.r === 'ortu' ? 'Anak' : 'Siswa', 'siswa', []);
        const aturSiswa = daftar => {
            const nilai = siswa.value;
            siswa.replaceChildren(...daftar.map(x => opsi(x.id, x.nama)));
            if (daftar.some(x => x.id === nilai)) siswa.value = nilai;
        };
        aturSiswa(data.siswa);
        akhirForm(form, 'Lihat rapor');
        const p = form.querySelector('.pesan');
        const lihat = async () => {
            if (!siswa.value) {
                detail.replaceChildren(el('p', 'Belum ada siswa yang bisa dilihat pada semester ini.'));
                return;
            }
            const query = new URLSearchParams(pilih.value);
            query.set('siswa', siswa.value);
            isiRapor(detail, await api('rapor?' + query), query);
        };
        let generasi = 0;
        pilih.addEventListener('change', async () => {
            const saatIni = ++generasi;
            const submit = form.querySelector('[type=submit]');
            submit.disabled = true;
            pesan(p, 'Memuat pilihan siswa…');
            try {
                const periode = await api('rapor/pilihan?' + pilih.value);
                if (saatIni !== generasi) return;
                aturSiswa(periode.siswa);
                pesan(p, 'Pilih siswa, lalu tekan Lihat rapor.');
            } catch (error) {
                if (saatIni !== generasi) return;
                aturSiswa([]);
                pesan(p, error.message, true);
            } finally {
                if (saatIni === generasi) submit.disabled = false;
            }
        });
        pasangSimpan(form, async () => {
            await lihat();
            return 'Rapor ditampilkan.';
        });
        wadah.append(form, detail);
        await lihat();
    }

    return {
        async buka(tujuan, wadah) {
            const p = status();
            pesan(p, 'Memuat…');
            wadah.replaceChildren(p);
            const isi = el('div');
            try {
                await { kuis, presensi, rapor }[tujuan](isi);
                wadah.replaceChildren(isi);
            } catch (error) {
                pesan(
                    p,
                    error.status ? error.message : 'Halaman belum bisa dimuat. Periksa koneksi dan coba lagi.',
                    true
                );
                const coba = tombol('Coba lagi');
                coba.addEventListener('click', () => this.buka(tujuan, wadah));
                wadah.append(coba);
            }
        }
    };
};
