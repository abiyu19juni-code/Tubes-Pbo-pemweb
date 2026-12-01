const { test, expect } = require('@playwright/test');

const set = { tahun: '2026/2027', sem: 'Ganjil' };
const waktu = new Date('2026-11-02T01:00:00Z').toISOString();
const akun = (id, n, r, extra = {}) => ({ id, n, r, u: id, p: 'sandi123', ...extra });
const guru = [akun('g1', 'Bu Sari', 'guru'), akun('g2', 'Pak Budi', 'guru')];
const siswa = [akun('s1', 'Dina', 'siswa'), akun('s2', 'Raka', 'siswa')];
const orangTua = akun('o1', 'Bu Rina', 'ortu', { anak: ['s1', 's2'], hub: 'ibu' });
const rombel = (id, nama, members, wali = '', tahun = set.tahun) => ({ id, nama, members, wali, tahun, tingkat: 'XI' });
const mapel = (id, nama, pelajaran, pengampu, members, r, sem = set.sem, tahun = set.tahun) => ({
    id,
    nama,
    mapel: pelajaran,
    guru: pengampu,
    members,
    rombel: r,
    sem,
    tahun,
    kkm: 75
});
const jadwal = (id, k, r, mulai = '07:00', selesai = '08:00') => ({ id, k, r, hari: 1, mulai, selesai });
const isi = async (page, data) => {
    await page.goto('/index.html');
    await page.evaluate(
        ([data, set]) => {
            db.set = set;
            for (const [key, entries] of Object.entries(data)) db[key].push(...entries);
            save();
        },
        [data, set]
    );
};
const masuk = async (page, username = 'admin', password = username === 'admin' ? 'admin123' : 'sandi123') => {
    await page.goto('/index.html');
    await page.locator('#u').fill(username);
    await page.locator('#p').fill(password);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html/);
};
const konfirmasi = page => page.locator('.qo [data-v="1"]').click();
const simpanForm = page => page.locator('#f button:not([type=button])').first().click();

test('cadangan lengkap memulihkan lampiran dan foto setelah reset serta menolak paket rusak', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
        materi: [{ id: 'm1', k: 'k1', judul: 'Modul latihan', jenis: 'berkas', src: 'modul.docx', done: [] }],
        tugas: [{ id: 't1', k: 'k1', judul: 'Latihan', tenggat: waktu, max: 100, file: 'soal.docx' }],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', file: 'jawaban.docx', fileId: 'b1', waktu, st: 'terkumpul' }]
    });
    await page.evaluate(async () => {
        for (const [id, isi] of [
            ['m1', 'isi modul'],
            ['t1', 'isi soal'],
            ['b1', 'isi jawaban']
        ])
            await fput(id, new Blob([isi], { type: 'application/octet-stream' }));
        const foto = Uint8Array.from(
            atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xb4sAAAAASUVORK5CYII='),
            c => c.charCodeAt(0)
        );
        await fput('av:s1', new Blob([foto], { type: 'image/png' }));
    });
    await masuk(page);
    await page.goto('/data.html');
    const [unduhan] = await Promise.all([page.waitForEvent('download'), page.locator('#exp').click()]);
    const potongan = [];
    for await (const chunk of await unduhan.createReadStream()) potongan.push(chunk);
    const paket = JSON.parse(Buffer.concat(potongan));
    expect(paket.berkas.map(b => b.id).sort()).toEqual(['av:s1', 'b1', 'm1', 't1']);

    const pulihkan = async data => {
        await page.locator('#imp').setInputFiles({
            name: 'cadangan.json',
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify(data))
        });
        await konfirmasi(page);
    };
    const rusak = structuredClone(paket);
    rusak.berkas.find(b => b.id === 'm1').isi = '!';
    rusak.data.materi[0].judul = 'Tidak boleh tersimpan';
    await pulihkan(rusak);
    await expect(page.getByRole('alert')).toContainText('Data sebelumnya tetap tersimpan');
    await expect(page.locator('#js')).toHaveValue(/Modul latihan/);
    expect(await page.evaluate(async () => (await fget('m1')).text())).toBe('isi modul');

    const gagalSimpan = structuredClone(paket);
    gagalSimpan.data.materi[0].judul = 'Data pengganti';
    gagalSimpan.berkas.find(b => b.id === 'm1').isi = Buffer.from('berkas pengganti').toString('base64');
    await page.evaluate(() => {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (this === localStorage && key === K) {
                Storage.prototype.setItem = setItem;
                throw new DOMException('Penyimpanan penuh', 'QuotaExceededError');
            }
            return setItem.call(this, key, value);
        };
    });
    await pulihkan(gagalSimpan);
    await expect(page.getByRole('alert')).toContainText('Data gagal disimpan');
    await page.reload();
    await expect(page.locator('#js')).toHaveValue(/Modul latihan/);
    expect(await page.evaluate(async () => (await fget('m1')).text())).toBe('isi modul');

    await page.locator('#kos').click();
    await konfirmasi(page);
    await expect(page.getByRole('status')).toContainText('Semua data dikosongkan');
    expect(await page.evaluate(() => fget('m1').then(b => !!b))).toBe(false);
    await pulihkan(paket);
    await expect(page.getByRole('status')).toContainText('Berkas dalam cadangan dipulihkan');
    await page.reload();
    expect(
        await page.evaluate(async () => {
            const lampiran = await Promise.all(['m1', 't1', 'b1'].map(async id => (await fget(id)).text()));
            return [...lampiran, (await fget('av:s1')).type];
        })
    ).toEqual(['isi modul', 'isi soal', 'isi jawaban', 'image/png']);
    await expect(page.locator('#js')).not.toHaveValue(/ruangBerkas/);
});

test('jadwal ikut pindah rombel dan perubahan periode yang bentrok ditolak', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        rombel: [rombel('r1', 'XI A', ['s1']), rombel('r2', 'XI B', ['s2'])],
        classes: [
            mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1'),
            mapel('k2', 'XI A', 'Fisika', 'g1', ['s1'], 'r1', 'Genap'),
            mapel('k3', 'XI A', 'Biologi', 'g2', ['s1'], 'r1')
        ],
        jadwal: [jadwal('j1', 'k1', 'r1'), jadwal('j2', 'k2', 'r1', '07:30', '08:30')]
    });
    await masuk(page);
    await page.goto('/kelas.html');
    await page.locator('[data-e=k1]').click();
    await page.locator('#rb').selectOption('r2');
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('Siswa kelas XI B otomatis terdaftar');
    await page.goto('/jadwal.html');
    await page.locator('#rs').selectOption('r2');
    await expect(page.locator('#jd')).toContainText('Matematika');
    await page.locator('[data-e=j1]').click();
    await expect(page.locator('#kk')).toHaveValue('k1');
    await page.goto('/jadwal.html');
    await page.locator('#rs').selectOption('r1');
    await expect(page.locator('#jd')).not.toContainText('Matematika');

    await page.goto('/kelas.html');
    await page.locator('#fsm').selectOption('');
    await page.locator('[data-e=k2]').click();
    await page.locator('#sm').selectOption('Ganjil');
    await simpanForm(page);
    await expect(page.getByRole('alert')).toContainText('Bu Sari sudah mengajar Matematika di XI B');
    await expect(page.locator('#sm')).toBeFocused();
    expect(
        await page.evaluate(() => [db.jadwal.find(j => j.id === 'j1').r, db.classes.find(k => k.id === 'k2').sem])
    ).toEqual(['r2', 'Genap']);
});

test('tab dengan akun yang telah dihapus diakhiri otomatis', async ({ page, context }) => {
    await isi(page, { users: siswa });
    const tabSiswa = await context.newPage();
    await masuk(tabSiswa, 's2');
    await tabSiswa.goto('/profil.html');
    await masuk(page);
    await page.goto('/pengguna.html');
    await page.locator('[data-d=s2]').click();
    await konfirmasi(page);
    await expect(page.getByRole('status')).toContainText('Raka dihapus');
    await expect(tabSiswa).toHaveURL(/index\.html/);
    await expect(tabSiswa.locator('#mt')).toContainText('Akun ini sudah dihapus');
    await tabSiswa.goto('/profil.html');
    await expect(tabSiswa).toHaveURL(/index\.html/);
});

test('wali kelas arsip tidak dapat dihapus dan tetap tercantum di rapor', async ({ page, context }) => {
    const tahun = '2025/2026';
    await isi(page, {
        users: [...guru, ...siswa, orangTua],
        rombel: [rombel('r0', 'X A', ['s1'], 'g2', tahun)],
        classes: [mapel('k0', 'X A', 'Fisika Arsip', 'g1', ['s1'], 'r0', 'Ganjil', tahun)]
    });
    await masuk(page);
    await page.goto('/pengguna.html');
    await page.locator('[data-d=g2]').click();
    await expect(page.getByRole('alert')).toContainText('Pak Budi masih tercatat sebagai wali kelas X A (2025/2026)');
    await expect(page.locator('[data-e=g2]')).toBeVisible();
    const ortu = await context.newPage();
    await masuk(ortu, 'o1');
    await ortu.goto('/rapor.html');
    await ortu.locator('#sm').selectOption(tahun + '|Ganjil');
    await expect(ortu.locator('#rp dd[data-teks=wali]')).toHaveText('Pak Budi');
});

test('notifikasi alpa membuka anak, semester, dan pertemuan yang dirujuk', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa, orangTua],
        classes: [
            mapel('k1', 'XI A', 'Fisika Arsip', 'g1', ['s2'], undefined, 'Genap'),
            mapel('k2', 'XI A', 'Matematika Aktif', 'g1', ['s2'])
        ],
        presensi: [
            {
                id: 'ps1',
                k: 'k1',
                tgl: '2027-01-11',
                topik: 'Pertemuan alpa',
                data: { s2: 'A' },
                ket: { s2: 'Tanpa kabar' }
            },
            { id: 'ps2', k: 'k1', tgl: '2027-01-11', topik: 'Pertemuan lain', data: { s2: 'H' } }
        ],
        notif: [
            {
                id: 'n1',
                to: 'o1',
                pesan: 'Raka tercatat alpa di Fisika Arsip',
                ke: 'presensi',
                k: 'k1',
                anak: 's2',
                pertemuan: 'ps1',
                baca: false,
                t: waktu
            },
            {
                id: 'n2',
                to: 'o1',
                pesan: 'Raka tercatat alpa (tidak hadir tanpa keterangan) di Fisika Arsip',
                ke: 'presensi',
                k: 'k1',
                baca: false,
                t: waktu
            }
        ]
    });
    await masuk(page, 'o1');
    const buka = async id => {
        await page.goto('/notifikasi.html');
        await page.locator('#nl [data-nb=' + id + ']').click();
        await expect(page.locator('#ak')).toHaveValue('s2');
        await expect(page.locator('#psm')).toHaveValue('2026/2027|Genap');
        await expect(page.getByRole('dialog', { name: 'Detail Pertemuan' })).toBeVisible();
    };
    await buka('n1');
    await expect(page.locator('.dpi[open]')).toContainText('Tanpa kabar');
    await buka('n2');
    await expect(page.getByRole('dialog', { name: 'Detail Pertemuan' })).toContainText('Pertemuan alpa');
});
