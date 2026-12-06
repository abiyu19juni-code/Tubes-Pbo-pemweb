const { test, expect } = require('@playwright/test');

// Menu Mata Pelajaran (admin) di mode API: tambah, ubah, atur siswa, dan hapus tersimpan di server.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';

test.skip(({ isMobile }) => !url || isMobile, 'Jalankan dengan URL Laravel yang terhubung ke database uji.');

const baris = (page, mapel, kelas) =>
    page
        .locator('#rows tr')
        .filter({ has: page.getByRole('cell', { name: mapel, exact: true }) })
        .filter({ has: page.getByRole('cell', { name: kelas, exact: true }) });
// kolom Siswa saja: nama siswa juga muncul di pilihan "Daftarkan siswa" pada baris yang sama
const siswa = (page, mapel, kelas) => baris(page, mapel, kelas).locator('td').nth(4);
const setuju = page => page.locator('.qo [data-v="1"]').click();

test('admin mengelola mata pelajaran dan siswanya lewat server', async ({ page }) => {
    await page.goto(url + '/');
    await page.locator('#u').fill('adminuji');
    await page.locator('#p').fill(sandi);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html$/);
    await page.goto(url + '/kelas.html');
    await expect(baris(page, 'Fisika', 'XI B')).toContainText('Raka');

    // mapel baru dengan materi awal berupa tautan
    await page.getByRole('button', { name: '+ Tambah mata pelajaran' }).click();
    await page.locator('#nama').fill('Ekskul');
    await page.locator('#mapel').fill('Robotika');
    await page.locator('#gr').selectOption({ label: 'Pak Budi' });
    await page.locator('#mu').fill('youtube.com/watch?v=abc');
    await page.locator('#f').getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Mata pelajaran disimpan dengan 1 materi awal.')).toBeVisible();
    const robotika = baris(page, 'Robotika', 'Ekskul');

    await robotika.getByRole('combobox', { name: 'Daftarkan siswa ke kelas ini' }).selectOption({ label: 'Dina' });
    await expect(page.getByText('Siswa didaftarkan.')).toBeVisible();
    await expect(robotika).toContainText('Dina');

    await baris(page, 'Fisika', 'XI B').getByRole('button', { name: 'Pindah' }).click();
    await page.getByRole('combobox', { name: 'Kelas tujuan untuk Raka' }).selectOption({ label: 'Ekskul - Robotika' });
    await setuju(page);
    await expect(page.getByText('Raka dipindahkan ke Ekskul - Robotika.')).toBeVisible();
    await expect(siswa(page, 'Fisika', 'XI B')).not.toContainText('Raka');

    await robotika.getByRole('button', { name: 'Keluarkan Dina' }).click();
    await setuju(page);
    await expect(page.getByText('Siswa dikeluarkan dari kelas.')).toBeVisible();
    await page.reload();
    await expect(robotika).toContainText('Raka');
    await expect(siswa(page, 'Robotika', 'Ekskul')).not.toContainText('Dina');

    await robotika.getByRole('button', { name: 'Ubah' }).click();
    await page.locator('#kk').fill('80');
    await page.locator('#f').getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Mata pelajaran disimpan.')).toBeVisible();
    await expect(robotika).toContainText('KKM 80');

    await page.locator('#mp').click();
    await page.getByRole('checkbox', { name: 'Pilih Robotika Ekskul' }).check();
    await page.locator('#hb').click();
    await setuju(page);
    await expect(page.getByText('1 mata pelajaran dihapus.')).toBeVisible();
    await page.reload();
    await expect(baris(page, 'Fisika', 'XI B')).toBeVisible();
    await expect(robotika).toHaveCount(0);
});
