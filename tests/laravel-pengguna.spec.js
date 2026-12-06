const { test, expect } = require('@playwright/test');

// Data Pengguna (admin) di mode API: daftar, tambah, ubah, hapus, dan impor CSV tersimpan di server.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';

test.skip(({ isMobile }) => !url || isMobile, 'Jalankan dengan URL Laravel yang terhubung ke database uji.');

const masuk = async (page, nama, kata = sandi) => {
    await page.goto(url + '/');
    await page.locator('#u').fill(nama);
    await page.locator('#p').fill(kata);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html$/);
};
const baris = (page, username) =>
    page.locator('#rows tr').filter({ has: page.getByRole('cell', { name: username, exact: true }) });

test('admin mengelola akun lewat server', async ({ page }) => {
    await masuk(page, 'adminuji');
    await page.goto(url + '/pengguna.html');
    await expect(baris(page, 'dina')).toContainText('XI A');
    expect(await page.evaluate(() => localStorage.getItem('lms_db_v2'))).toBeNull();

    // guru pengampu tidak bisa dihapus
    await baris(page, 'gurusari').getByRole('button', { name: 'Hapus' }).click();
    await expect(page.getByText(/masih mengampu/)).toBeVisible();

    // tambah siswa ke rombel XI A
    await page.locator('#tb').click();
    await page.locator('#n').fill('Tesa Uji');
    await page.locator('#u').fill('tesa');
    await page.locator('#p').fill('rahasia1');
    await page.locator('#r').selectOption('siswa');
    await page.locator('#rbs').selectOption({ label: 'XI A' });
    await page
        .locator('#f')
        .getByRole('button', { name: /Simpan/ })
        .click();
    await expect(page.getByText('Akun dibuat.')).toBeVisible();
    await page.reload();
    await expect(baris(page, 'tesa')).toContainText('XI A');

    // ubah nama, tetap tersimpan setelah dimuat ulang
    await baris(page, 'tesa').getByRole('button', { name: 'Ubah' }).click();
    await page.locator('#n').fill('Tesa Diubah');
    await page
        .locator('#f')
        .getByRole('button', { name: /Simpan/ })
        .click();
    await expect(page.getByText('Data pengguna disimpan.')).toBeVisible();
    await page.reload();
    await expect(baris(page, 'tesa')).toContainText('Tesa Diubah');

    // akun baru bisa masuk, lalu dihapus admin
    await page.locator('#out').click();
    await masuk(page, 'tesa', 'rahasia1');
    await page.locator('#out').click();
    await masuk(page, 'adminuji');
    await page.goto(url + '/pengguna.html');
    await baris(page, 'tesa').getByRole('button', { name: 'Hapus' }).click();
    await page.locator('.qo [data-v="1"]').click();
    await expect(page.getByText('Akun Tesa Diubah dihapus.')).toBeVisible();
    await page.reload();
    await expect(baris(page, 'tesa')).toHaveCount(0);
});

test('impor CSV dibuat di server dan melaporkan baris gagal', async ({ page }) => {
    await masuk(page, 'adminuji');
    await page.goto(url + '/pengguna.html');
    const csv = [
        'nama;username;password;peran;nis;rombel;anak;hubungan',
        'Ibu Bima;ibubima;;orang tua;;;bima;ibu',
        'Bima;bima;;siswa;;XI A;;',
        'Ganda;DINA;;siswa;;;;'
    ].join('\n');
    await expect(baris(page, 'dina')).toBeVisible(); // halaman selesai memuat data dan memasang handler
    await page.locator('#impf').setInputFiles({ name: 'akun.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.locator('#hij')).toHaveText('2 akun dibuat. 1 baris gagal.');
    await expect(page.locator('#hil')).toContainText('Baris 4 · DINA · username sudah dipakai');
    await page.reload();
    await expect(baris(page, 'bima')).toContainText('XI A');
    await expect(baris(page, 'ibubima')).toContainText('Bima');
});
