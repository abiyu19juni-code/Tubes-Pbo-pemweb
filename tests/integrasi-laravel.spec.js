const { test, expect } = require('@playwright/test');

const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';
const contohPdf = {
    name: 'jawaban.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n')
};

test.skip(({ isMobile }) => !url || isMobile, 'Jalankan dengan URL Laravel yang terhubung ke database uji.');
test.use({ timezoneId: 'Asia/Jakarta' });

const fokus = async (page, locator) => {
    for (let i = 0; i < 65; i++) {
        if (await locator.evaluate(node => document.activeElement === node)) return;
        await page.keyboard.press('Tab');
    }
    throw new Error('Target tidak dapat dicapai dengan Tab.');
};
const isi = async (page, locator, teks) => {
    await fokus(page, locator);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.insertText(teks);
};
const enter = async (page, locator) => {
    await fokus(page, locator);
    await page.keyboard.press('Enter');
};

const masuk = async (context, nama, judul) => {
    const page = await context.newPage();
    await page.goto(url + '/integrasi');
    await isi(page, page.getByRole('textbox', { name: 'Nama pengguna' }), nama);
    await isi(page, page.getByLabel('Password'), sandi);
    await enter(page, page.getByRole('button', { name: 'Masuk' }));
    await expect(page.getByRole('heading', { name: judul })).toBeFocused();
    return page;
};

const tenggat = () => new Date(Date.now() + 2 * 60 * 60 * 1000);
const formatWib = waktu =>
    new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    }).format(waktu);
const tenggatWib = () => formatWib(tenggat());

test('empat peran menggunakan alur Laravel dan MariaDB melalui keyboard', async ({ browser }) => {
    const sesi = await Promise.all(Array.from({ length: 4 }, () => browser.newContext({ timezoneId: 'Asia/Jakarta' })));
    try {
        const tanpaCsrf = await sesi[0].request.post(url + '/api/sesi', {
            headers: { Accept: 'application/json' },
            data: { username: 'adminuji', password: sandi }
        });
        expect(tanpaCsrf.status()).toBe(419);
        const admin = await masuk(sesi[0], 'adminuji', 'Administrasi');
        await isi(admin, admin.getByRole('searchbox', { name: 'Cari akun' }), 'Dina');
        await expect(admin.getByText('Dina · siswa', { exact: true })).toBeVisible();
        await expect(admin.getByText('Raka · siswa', { exact: true })).toHaveCount(0);

        const judul = 'Latihan keyboard';
        const guru = await masuk(sesi[1], 'gurusari', 'Tugas dan penilaian');
        await fokus(guru, guru.getByRole('combobox', { name: 'Mata pelajaran' }));
        await guru.keyboard.press('ArrowDown');
        await isi(guru, guru.getByRole('textbox', { name: 'Judul tugas' }), judul);
        await isi(guru, guru.getByRole('textbox', { name: 'Deskripsi' }), 'Jelaskan cara menghitung hasil.');
        await isi(guru, guru.getByRole('textbox', { name: 'Tenggat WIB' }), tenggatWib());
        await enter(guru, guru.getByRole('button', { name: 'Terbitkan tugas' }));
        await expect(guru.getByRole('status').filter({ hasText: 'Tugas diterbitkan.' })).toBeVisible();

        const siswa = await masuk(sesi[2], 'dina', 'Tugas saya');
        await expect(siswa.getByRole('heading', { name: 'Soal Fisika', exact: true })).toHaveCount(0);
        const kartu = siswa.getByRole('article').filter({ has: siswa.getByRole('heading', { name: judul }) });
        await isi(siswa, kartu.getByRole('textbox', { name: 'Jawaban tertulis' }), 'Jawaban dari keyboard');
        await fokus(siswa, kartu.getByLabel('Berkas jawaban'));
        const [pemilih] = await Promise.all([siswa.waitForEvent('filechooser'), siswa.keyboard.press('Enter')]);
        await pemilih.setFiles(contohPdf);
        await enter(siswa, kartu.getByRole('button', { name: 'Kumpulkan jawaban' }));
        await expect(kartu.getByRole('status')).toContainText('Jawaban terkumpul.');

        await enter(guru, guru.getByRole('button', { name: 'Lihat jawaban ' + judul }));
        const penilaian = guru.getByRole('region', { name: 'Penilaian Dina' });
        await expect(penilaian.getByRole('link', { name: 'jawaban.pdf' })).toBeVisible();
        await isi(guru, penilaian.getByRole('spinbutton', { name: 'Nilai Dina' }), '92');
        await isi(guru, penilaian.getByRole('textbox', { name: 'Umpan balik' }), 'Perhitungannya tepat.');
        await enter(guru, penilaian.getByRole('button', { name: 'Simpan nilai' }));
        await expect(penilaian.getByRole('status')).toContainText('Nilai disimpan.');

        const ortu = await masuk(sesi[3], 'ortudina', 'Hasil tugas anak');
        await expect(
            ortu.getByRole('article').filter({ has: ortu.getByRole('heading', { name: judul }) })
        ).toContainText('Nilai 92/100');
        await expect(ortu.getByText('Nilai 87/100')).toBeVisible();
        await expect(ortu.getByText('Nilai 94/100')).toHaveCount(0);
        await ortu.setViewportSize({ width: 390, height: 844 });
        expect(await ortu.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    } finally {
        await Promise.all(sesi.map(context => context.close()));
    }
});

test('guru, siswa, orang tua dan admin mengakses kuis, presensi dan rapor Laravel', async ({ browser }) => {
    const sesi = await Promise.all(Array.from({ length: 4 }, () => browser.newContext({ timezoneId: 'Asia/Jakarta' })));
    try {
        const guru = await masuk(sesi[0], 'gurusari', 'Tugas dan penilaian');
        await enter(guru, guru.getByRole('button', { name: 'Kuis', exact: true }));
        const tambah = guru.getByRole('article').filter({ has: guru.getByRole('heading', { name: 'Buat kuis' }) });
        await fokus(guru, tambah.getByRole('combobox', { name: 'Mata pelajaran' }));
        await guru.keyboard.press('ArrowDown');
        await isi(guru, tambah.getByLabel('Judul kuis'), 'Kuis alur akademik');
        const buka = formatWib(new Date(Date.now() - 30 * 60_000)).replace(' ', 'T');
        await tambah.getByLabel('Waktu buka (WIB)').fill(buka);
        await tambah.getByLabel('Waktu tutup (WIB)').fill(tenggatWib().replace(' ', 'T'));
        await fokus(guru, tambah.getByRole('checkbox', { name: 'Tampilkan nilai ke siswa' }));
        await guru.keyboard.press('Space');
        await fokus(guru, tambah.getByRole('checkbox', { name: 'Izinkan tinjauan dan kunci jawaban' }));
        await guru.keyboard.press('Space');
        await isi(guru, tambah.getByLabel('Pertanyaan'), 'Berapakah dua ditambah dua?');
        for (const [huruf, angka] of [
            ['A', '4'],
            ['B', '5'],
            ['C', '6'],
            ['D', '7']
        ])
            await isi(guru, tambah.getByLabel('Pilihan ' + huruf, { exact: true }), angka);
        await fokus(guru, tambah.getByLabel('Jawaban benar'));
        await guru.keyboard.press('ArrowDown');
        await enter(guru, tambah.getByRole('button', { name: 'Terbitkan kuis' }));
        await expect(guru.getByText('Kuis diterbitkan.')).toBeVisible();

        const siswa = await masuk(sesi[1], 'dina', 'Tugas saya');
        await enter(siswa, siswa.getByRole('button', { name: 'Kuis', exact: true }));
        await enter(siswa, siswa.getByRole('button', { name: 'Buka Kuis alur akademik' }));
        const pilihan = siswa.getByRole('radio', { name: '4', exact: true });
        await expect(pilihan).toBeFocused();
        await siswa.keyboard.press('Space');
        await expect(siswa.getByText('Jawaban tersimpan.', { exact: true })).toBeVisible();
        await enter(siswa, siswa.getByRole('button', { name: 'Kumpulkan kuis' }));
        await expect(siswa.getByRole('heading', { name: 'Kuis terkumpul' })).toBeVisible();
        await expect(siswa.getByText('Nilai disembunyikan oleh guru.')).toBeVisible();
        await expect(siswa.getByText('Guru menonaktifkan tinjauan kuis.')).toBeVisible();
        await expect(siswa.getByText('Jawaban benar:', { exact: false })).toHaveCount(0);

        await enter(guru, guru.getByRole('button', { name: 'Presensi', exact: true }));
        await fokus(guru, guru.getByRole('combobox', { name: 'Jadwal kelas' }));
        await guru.keyboard.press('ArrowDown');
        const senin = new Date(formatWib(new Date()).split(' ')[0] + 'T00:00:00Z');
        senin.setUTCDate(senin.getUTCDate() - ((senin.getUTCDay() + 6) % 7));
        await guru.getByLabel('Tanggal pertemuan').fill(senin.toISOString().slice(0, 10));
        await enter(guru, guru.getByRole('button', { name: 'Buka daftar siswa' }));
        await expect(guru.getByLabel('Topik pertemuan')).toBeFocused();
        await isi(guru, guru.getByLabel('Topik pertemuan'), 'Latihan kelompok');
        await fokus(guru, guru.getByRole('combobox', { name: 'Status Dina' }));
        for (let i = 0; i < 3; i++) await guru.keyboard.press('ArrowDown');
        await expect(guru.getByRole('combobox', { name: 'Status Dina' })).toHaveValue('A');
        await enter(guru, guru.getByRole('button', { name: 'Simpan presensi' }));
        await expect(guru.getByText('Presensi disimpan.')).toBeVisible();
        await enter(guru, guru.getByRole('button', { name: 'Rapor', exact: true }));
        await isi(guru, guru.getByRole('textbox', { name: 'Catatan untuk Dina' }), 'Tinjau kembali latihan kelompok.');
        await enter(guru, guru.getByRole('button', { name: 'Simpan catatan wali' }));
        await expect(guru.getByText('Catatan wali disimpan.')).toBeVisible();

        const ortu = await masuk(sesi[2], 'ortudina', 'Hasil tugas anak');
        await ortu.setViewportSize({ width: 390, height: 844 });
        await enter(ortu, ortu.getByRole('button', { name: 'Presensi', exact: true }));
        await expect(ortu.getByText(/0% kehadiran.*1 alpa/)).toBeVisible();
        await enter(ortu, ortu.getByRole('button', { name: 'Rapor', exact: true }));
        await expect(ortu.getByText('Nilai akhir ditahan')).toBeVisible();
        await expect(ortu.getByText('Tinjau kembali latihan kelompok.')).toBeVisible();
        expect(await ortu.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

        const admin = await masuk(sesi[3], 'adminuji', 'Administrasi');
        await enter(admin, admin.getByRole('button', { name: 'Rapor', exact: true }));
        await expect(admin.getByRole('heading', { name: 'Rapor Dina' })).toBeVisible();
        await expect(admin.getByText(/Nilai akhir \d+/)).toBeVisible();
        await expect(admin.getByRole('textbox', { name: 'Catatan untuk Dina' })).toHaveValue(
            'Tinjau kembali latihan kelompok.'
        );
    } finally {
        await Promise.all(sesi.map(context => context.close()));
    }
});

test('pengumpulan menunggu respons dan mempertahankan draf pada koneksi gagal serta konflik dua tab', async ({
    browser
}) => {
    const guruContext = await browser.newContext();
    const siswaContext = await browser.newContext();
    try {
        const guru = await masuk(guruContext, 'gurusari', 'Tugas dan penilaian');
        const { csrf } = await (await guru.request.get(url + '/api/sesi')).json();
        const dibuat = await guru.request.post(url + '/api/tugas', {
            headers: { 'X-CSRF-TOKEN': csrf, Accept: 'application/json' },
            data: {
                k: 'k1',
                judul: 'Uji koneksi dan konflik',
                desk: 'Uji penyimpanan.',
                tenggat: tenggat().toISOString(),
                max: 100
            }
        });
        expect(dibuat.status()).toBe(201);
        const { tugas } = await dibuat.json();

        const siswa = await masuk(siswaContext, 'dina', 'Tugas saya');
        const kartu = siswa.getByRole('article').filter({ has: siswa.getByRole('heading', { name: tugas.judul }) });
        const teks = kartu.getByRole('textbox', { name: 'Jawaban tertulis' });
        const unggah = kartu.getByLabel('Berkas jawaban');
        await teks.fill('Draf jawaban');
        await unggah.setInputFiles(contohPdf);
        const endpoint = '**/api/tugas/' + tugas.id + '/jawaban';
        await siswa.route(endpoint, route => route.abort('failed'), { times: 1 });
        await kartu.getByRole('button', { name: 'Kumpulkan jawaban' }).click();
        await expect(kartu.getByRole('alert')).toContainText('Koneksi terputus');
        await expect(teks).toHaveValue('Draf jawaban');
        expect(await unggah.evaluate(input => input.files[0].name)).toBe(contohPdf.name);

        let lepas;
        const tahan = new Promise(resolve => {
            lepas = resolve;
        });
        await siswa.route(
            endpoint,
            async route => {
                await tahan;
                await route.continue();
            },
            { times: 1 }
        );
        try {
            await kartu.getByRole('button', { name: 'Kumpulkan jawaban' }).click();
            await expect(kartu.getByRole('button', { name: 'Kumpulkan jawaban' })).toBeDisabled();
            await expect(kartu.getByRole('status')).toHaveText('Menyimpan…');
        } finally {
            lepas();
        }
        await expect(kartu.getByRole('status')).toHaveText('Jawaban terkumpul.');

        const tab = await siswaContext.newPage();
        await tab.goto(url + '/integrasi');
        const kartuTab = tab.getByRole('article').filter({ has: tab.getByRole('heading', { name: tugas.judul }) });
        await kartuTab.getByRole('textbox', { name: 'Jawaban tertulis' }).fill('Perubahan dari tab kedua');
        await kartuTab.getByRole('button', { name: 'Kumpulkan ulang' }).click();
        await expect(kartuTab.getByRole('status')).toHaveText('Jawaban terkumpul.');

        await teks.fill('Draf dari tab lama');
        await unggah.setInputFiles({ ...contohPdf, name: 'draf.pdf' });
        await kartu.getByRole('button', { name: 'Kumpulkan ulang' }).click();
        await expect(kartu.getByRole('alert')).toContainText('Jawaban sudah berubah');
        await expect(teks).toHaveValue('Draf dari tab lama');
        expect(await unggah.evaluate(input => input.files[0].name)).toBe('draf.pdf');
        await kartu.getByRole('button', { name: 'Tinjau versi terbaru' }).click();
        await expect(kartu).toContainText('Perubahan dari tab kedua');
        await expect(teks).toHaveValue('Draf dari tab lama');

        const { tugas: daftarSiswa } = await (await siswa.request.get(url + '/api/tugas')).json();
        expect(daftarSiswa.find(x => x.id === tugas.id).jawaban.file).toBe('jawaban.pdf');
    } finally {
        await guruContext.close();
        await siswaContext.close();
    }
});
