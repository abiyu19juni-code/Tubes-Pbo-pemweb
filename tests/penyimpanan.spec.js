// Lapisan penyimpanan (core/penyimpanan.js): save() menulis lewat Penyimpanan dan menyediakan daftar perubahan per baris
// yang nanti dipakai adaptor API untuk memanggil endpoint REST.
const { test, expect } = require('@playwright/test');

test.skip(({ isMobile }) => isMobile, 'logika data, cukup diuji di desktop');

test('hitungPerubahan melaporkan tambah, ubah, dan hapus per baris', async ({ page }) => {
    await page.goto('/index.html');
    const hasil = await page.evaluate(() =>
        hitungPerubahan(
            {
                set: { tahun: '2026/2027', sem: 'Ganjil' },
                tugas: [
                    { id: 't1', judul: 'A' },
                    { id: 't2', judul: 'B' }
                ],
                catatan: [{ s: 's1', tahun: '2026/2027', sem: 'Ganjil', isi: 'lama' }]
            },
            {
                set: { tahun: '2026/2027', sem: 'Genap' },
                tugas: [
                    { id: 't1', judul: 'A' },
                    { id: 't3', judul: 'C' }
                ],
                catatan: [{ s: 's1', tahun: '2026/2027', sem: 'Ganjil', isi: 'baru' }],
                kuis: []
            }
        )
    );
    expect(hasil).toEqual([
        { koleksi: 'set', jenis: 'ubah', data: { tahun: '2026/2027', sem: 'Genap' } },
        { koleksi: 'tugas', jenis: 'tambah', id: 't3', data: { id: 't3', judul: 'C' } },
        { koleksi: 'tugas', jenis: 'hapus', id: 't2' },
        {
            koleksi: 'catatan',
            jenis: 'ubah',
            id: 's1|2026/2027|Ganjil',
            data: { s: 's1', tahun: '2026/2027', sem: 'Ganjil', isi: 'baru' }
        }
    ]);
});

test('save menulis lewat Penyimpanan dengan perubahan sejak simpanan terakhir', async ({ page }) => {
    await page.goto('/index.html');
    const hasil = await page.evaluate(() => {
        save(); // titik awal: penyimpanan baru belum berisi akun admin bawaan dan semester aktif
        const catat = [];
        const asli = Penyimpanan.tulis;
        Penyimpanan.tulis = (teks, perubahan) => {
            catat.push(perubahan());
            asli(teks, perubahan);
        };
        db.users.push({ id: 'g9', u: 'guru9', p: 'sandi123', n: 'Guru Sembilan', r: 'guru' });
        save();
        db.users.find(x => x.id === 'g9').n = 'Guru Sembilan Baru';
        save();
        save(); // tanpa perubahan
        Penyimpanan.tulis = asli;
        return { catat, tersimpan: JSON.parse(localStorage.lms_db_v2).users.find(x => x.id === 'g9').n };
    });
    expect(hasil.catat.map(p => p.map(x => `${x.koleksi}:${x.jenis}:${x.id}`))).toEqual([
        ['users:tambah:g9'],
        ['users:ubah:g9'],
        []
    ]);
    expect(hasil.tersimpan).toBe('Guru Sembilan Baru');
});

test('perubahan dihitung dari data saat save dipanggil, bukan data sesudahnya', async ({ page }) => {
    await page.goto('/index.html');
    const hasil = await page.evaluate(() => {
        save();
        let tunda;
        const asli = Penyimpanan.tulis;
        Penyimpanan.tulis = (teks, perubahan) => {
            tunda = perubahan; // adaptor API baru memanggilnya setelah permintaan sebelumnya selesai
            asli(teks, perubahan);
        };
        db.users.push({ id: 'g9', u: 'guru9', p: 'sandi123', n: 'Guru Sembilan', r: 'guru' });
        save();
        db.users.push({ id: 'g10', u: 'guru10', p: 'sandi123', n: 'Guru Sepuluh', r: 'guru' });
        Penyimpanan.tulis = asli;
        return tunda().map(x => `${x.koleksi}:${x.jenis}:${x.id}`);
    });
    expect(hasil).toEqual(['users:tambah:g9']);
});

test('penyimpanan yang ditolak server memuat ulang halaman dengan pesan galat', async ({ page }) => {
    await page.goto('/index.html');
    await page.evaluate(() => {
        save();
        Penyimpanan.tulis = () => Promise.reject(new Error('Data sudah diubah pengguna lain. Silakan ulangi.'));
        db.users.push({ id: 'g9', u: 'guru9', p: 'sandi123', n: 'Guru Sembilan', r: 'guru' });
        save();
    });
    await expect(page.locator('#mt')).toContainText('Data sudah diubah pengguna lain');
});

test('adaptor memproses simpanan berikutnya setelah server menerima simpanan sebelumnya', async ({ page }) => {
    await page.goto('/index.html');
    const hasil = await page.evaluate(async () => {
        await save();
        const tulis = Penyimpanan.tulis;
        const pesan = [];
        const konfirmasi = [];
        Penyimpanan.tulis = (teks, perubahan) =>
            new Promise(resolve => {
                pesan.push(
                    perubahan()
                        .filter(x => x.koleksi === 'tugas')
                        .map(x => [x.jenis, x.id])
                );
                konfirmasi.push(() => resolve(tulis(teks)));
            });
        db.tugas.push({ id: 't1' });
        const pertama = save();
        db.tugas.push({ id: 't2' });
        const kedua = save();
        const jumlahSebelumKonfirmasi = pesan.length;
        konfirmasi[0]();
        await pertama;
        konfirmasi[1]();
        await kedua;
        return { jumlahSebelumKonfirmasi, pesan, tersimpan: JSON.parse(localStorage.lms_db_v2).tugas.map(t => t.id) };
    });
    expect(hasil).toEqual({
        jumlahSebelumKonfirmasi: 1,
        pesan: [[['tambah', 't1']], [['tambah', 't2']]],
        tersimpan: ['t1', 't2']
    });
});

test('penolakan server membatalkan perubahan yang mengantre sebelum halaman dimuat ulang', async ({ page }) => {
    await page.goto('/index.html');
    await page.evaluate(async () => {
        await save();
        Penyimpanan.tulis = () =>
            new Promise((_, reject) => {
                const dicoba = +(sessionStorage.getItem('jumlahTulisUji') || 0);
                sessionStorage.setItem('jumlahTulisUji', String(dicoba + 1));
                window.tolakTulis = () => reject(new Error('Versi sudah berubah.'));
            });
        db.tugas.push({ id: 't1' });
        save({ batalkan: () => sessionStorage.setItem('t1Dibatalkan', 'ya') });
        db.tugas.push({ id: 't2' });
        save({ batalkan: () => sessionStorage.setItem('t2Dibatalkan', 'ya') });
        window.tolakTulis();
    });
    await expect(page.locator('#mt')).toContainText('Versi sudah berubah.');
    expect(
        await page.evaluate(() => ({
            jumlah: sessionStorage.getItem('jumlahTulisUji'),
            batal: ['t1', 't2'].map(id => sessionStorage.getItem(id + 'Dibatalkan')),
            tugas: JSON.parse(localStorage.lms_db_v2).tugas
        }))
    ).toEqual({ jumlah: '1', batal: ['ya', 'ya'], tugas: [] });
});

async function bukaTugasGuru(page, file = '') {
    await page.goto('/index.html');
    await page.evaluate(async file => {
        const besok = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
        db.users.push({ id: 'g1', n: 'Guru Uji', u: 'guru', p: 'guru123', r: 'guru' });
        db.classes.push({ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: [] });
        db.tugas.push({
            id: 't1',
            k: 'k1',
            judul: 'Latihan',
            desk: 'Soal',
            tenggat: besok + 'T10:00',
            max: 100,
            file
        });
        if (file) await fput('t1', new File(['isi lama'], file, { type: 'application/pdf' }));
        await save();
    }, file);
    await page.locator('#u').fill('guru');
    await page.locator('#p').fill('guru123');
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html/);
    await page.goto('/tugas.html');
}

const tombolSimpanTugas = page => page.locator('#f').getByRole('button', { name: 'Simpan tugas' });

test('lampiran tugas yang gagal tersimpan membatalkan penyimpanan tugas', async ({ page }) => {
    await bukaTugasGuru(page);
    // IndexedDB penuh atau ditolak browser
    await page.evaluate(() => {
        IDBObjectStore.prototype.put = () => {
            throw new DOMException('penuh', 'QuotaExceededError');
        };
    });
    await page.locator('[data-e="t1"]').click();
    await page
        .locator('#tf')
        .setInputFiles({ name: 'soal.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
    await tombolSimpanTugas(page).click();
    await expect(page.getByRole('alert')).toContainText('Lampiran gagal disimpan');
    expect(await page.evaluate(() => JSON.parse(localStorage.lms_db_v2).tugas[0].file)).toBe('');
    await expect(page.getByRole('status').filter({ hasText: 'Tugas disimpan' })).toHaveCount(0);
});

test('lampiran dari tab usang dibuang dan lampiran yang tersimpan tetap utuh', async ({ page, context }) => {
    await bukaTugasGuru(page, 'soal-lama.pdf');
    const tabLain = await context.newPage();
    await tabLain.goto('/index.html');
    await tabLain.locator('#u').fill('guru');
    await tabLain.locator('#p').fill('guru123');
    await tabLain.locator('#go').click();
    await expect(tabLain).toHaveURL(/dashboard\.html/);
    await page.reload();
    await tabLain.goto('/tugas.html');

    await page.locator('[data-e="t1"]').click();
    await page.locator('#tf').setInputFiles({
        name: 'soal-baru.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('isi dari tab usang')
    });
    await page.evaluate(() => {
        const buka = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (...args) {
            const q = buka.apply(this, args);
            return {
                get result() {
                    return q.result;
                },
                set onupgradeneeded(fn) {
                    q.onupgradeneeded = fn;
                },
                set onerror(fn) {
                    q.onerror = fn;
                },
                set onsuccess(fn) {
                    q.onsuccess = () => {
                        IDBFactory.prototype.open = buka;
                        window.lanjutUnggah = fn;
                    };
                }
            };
        };
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (file, id) {
            sessionStorage.setItem('kunciUnggahanUji', id);
            return put.call(this, file, id);
        };
    });
    await tombolSimpanTugas(page).click();
    await page.waitForFunction(() => typeof window.lanjutUnggah === 'function');
    await tabLain.locator('[data-e="t1"]').click();
    await tabLain.locator('#j').fill('Judul dari tab lain');
    await tombolSimpanTugas(tabLain).click();
    await expect(tabLain.getByRole('status')).toContainText('Tugas disimpan');
    await page.evaluate(() => window.lanjutUnggah());
    await expect(page.getByRole('alert')).toContainText('Data baru saja diubah');
    await expect(page.locator('#rows')).toContainText('Judul dari tab lain');
    expect(
        await page.evaluate(async () => {
            const tugas = db.tugas.find(t => t.id === 't1');
            return {
                nama: tugas.file,
                isi: await (await fget(idBerkas(tugas))).text(),
                berkasUsangAda: !!(await fget(sessionStorage.getItem('kunciUnggahanUji')))
            };
        })
    ).toEqual({ nama: 'soal-lama.pdf', isi: 'isi lama', berkasUsangAda: false });
});

test('lampiran pengganti dapat dibuka dan ikut diekspor setelah penyimpanan berhasil', async ({ page }) => {
    await bukaTugasGuru(page, 'soal-lama.pdf');
    await page.locator('[data-e="t1"]').click();
    await page.locator('#tf').setInputFiles({
        name: 'soal-baru.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('isi soal baru')
    });
    await tombolSimpanTugas(page).click();
    await expect(page.getByRole('status')).toContainText('Tugas disimpan');
    const link = page.getByRole('link', { name: 'soal-baru.pdf' });
    const idLampiran = await link.getAttribute('data-o');
    expect(idLampiran).not.toBe('t1');
    await page.evaluate(() => {
        const buatUrl = URL.createObjectURL;
        URL.createObjectURL = blob => {
            window.blobSoal = blob;
            return buatUrl.call(URL, blob);
        };
        window.open = url => {
            if (url.startsWith('blob:')) window.berkasSoal = window.blobSoal.text();
        };
    });
    await link.click();
    await expect.poll(() => page.evaluate(() => window.berkasSoal)).toBe('isi soal baru');
    await expect.poll(() => page.evaluate(async () => !!(await fget('t1')))).toBe(false);

    await page.evaluate(() => sessionStorage.setItem('me', JSON.stringify({ id: 'a1' })));
    await page.goto('/data.html');
    const [unduhan] = await Promise.all([page.waitForEvent('download'), page.locator('#exp').click()]);
    const aliran = await unduhan.createReadStream();
    const isi = [];
    for await (const potongan of aliran) isi.push(potongan);
    const paket = JSON.parse(Buffer.concat(isi).toString('utf8'));
    expect(paket.data.tugas[0].fileId).toBe(idLampiran);
    expect(paket.berkas).toContainEqual({
        id: idLampiran,
        mime: 'application/pdf',
        isi: Buffer.from('isi soal baru').toString('base64')
    });
});

for (const diterima of [true, false]) {
    test(`form tugas menunggu konfirmasi dan menangani simpanan ${diterima ? 'yang diterima' : 'yang ditolak'}`, async ({
        page
    }) => {
        await bukaTugasGuru(page);
        await page.evaluate(() => {
            const tulis = Penyimpanan.tulis;
            Penyimpanan.tulis = (teks, perubahan) =>
                new Promise((resolve, reject) => {
                    window.konfirmasiTulis = diterima => {
                        if (diterima) resolve(tulis(teks, perubahan));
                        else reject(new Error('Server menolak perubahan.'));
                    };
                });
        });
        await page.locator('[data-e="t1"]').click();
        await page.locator('#j').fill('Judul baru');
        await tombolSimpanTugas(page).click();
        await expect(tombolSimpanTugas(page)).toBeDisabled();
        await expect(page.getByRole('status').filter({ hasText: 'Tugas disimpan' })).toHaveCount(0);
        await page.evaluate(diterima => window.konfirmasiTulis(diterima), diterima);
        if (diterima) {
            await expect(page.getByRole('status')).toContainText('Tugas disimpan');
            await expect(page.locator('#rows')).toContainText('Judul baru');
        } else {
            await expect(page.getByRole('alert')).toContainText('Server menolak perubahan.');
            await expect(page.locator('#rows')).toContainText('Latihan');
            await expect(page.locator('#rows')).not.toContainText('Judul baru');
        }
    });
}
