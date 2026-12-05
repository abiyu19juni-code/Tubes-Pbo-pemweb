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

test('lampiran tugas yang gagal tersimpan membatalkan penyimpanan tugas', async ({ page }) => {
    await page.goto('/index.html');
    await page.evaluate(() => {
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
            file: ''
        });
        save();
    });
    await page.locator('#u').fill('guru');
    await page.locator('#p').fill('guru123');
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html/);
    await page.goto('/tugas.html');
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
    await page.locator('#f').getByRole('button', { name: 'Simpan tugas' }).click();
    await expect(page.getByRole('alert')).toContainText('Lampiran gagal disimpan');
    expect(await page.evaluate(() => JSON.parse(localStorage.lms_db_v2).tugas[0].file)).toBe('');
    await expect(page.getByRole('status').filter({ hasText: 'Tugas disimpan' })).toHaveCount(0);
});
