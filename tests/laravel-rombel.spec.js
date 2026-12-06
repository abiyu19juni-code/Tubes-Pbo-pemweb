const { test, expect } = require('@playwright/test');

// Kelas & Wali Kelas serta semester aktif (admin) di mode API: perubahan tersimpan di server.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';

test.skip(({ isMobile }) => !url || isMobile, 'Jalankan dengan URL Laravel yang terhubung ke database uji.');

const masuk = async page => {
    await page.goto(url + '/');
    await page.locator('#u').fill('adminuji');
    await page.locator('#p').fill(sandi);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html$/);
};
const kelas = (page, nama) => page.locator('#rows tr').filter({ has: page.getByText(nama, { exact: true }) });
const setuju = page => page.locator('.qo [data-v="1"]').click();

test('admin membuat kelas, menambah mapel, lalu menghapusnya', async ({ page }) => {
    await masuk(page);
    await page.goto(url + '/rombel.html');
    await expect(kelas(page, 'XI A')).toContainText('Bu Sari');
    await expect(kelas(page, 'XI A')).toContainText('Matematika');

    await page.locator('#tb').click();
    await page.locator('#nama').fill('XI C');
    await page.locator('#wl').selectOption({ label: 'Pak Budi' });
    await page.locator('#swl label').filter({ hasText: 'Raka' }).locator('input').check();
    await page.getByRole('button', { name: 'Simpan kelas' }).click();
    await expect(page.getByText('Kelas XI C disimpan dengan 1 siswa.')).toBeVisible();
    await page.reload();
    await expect(kelas(page, 'XI C')).toContainText('Pak Budi');
    await expect(kelas(page, 'XI C')).toContainText('1 siswa');

    await kelas(page, 'XI C').getByRole('button', { name: 'Tambah mata pelajaran untuk XI C' }).click();
    await page.getByRole('combobox', { name: 'Guru pengampu Fisika' }).selectOption({ label: 'Pak Budi' });
    await page.getByRole('button', { name: 'Buat mata pelajaran' }).click();
    await expect(page.getByText('1 mata pelajaran dibuat untuk XI C.')).toBeVisible();
    await page.reload();
    await expect(kelas(page, 'XI C')).toContainText('Fisika');

    await kelas(page, 'XI C').getByRole('button', { name: 'Hapus' }).click();
    await setuju(page);
    await expect(page.getByText('Kelas dihapus.')).toBeVisible();
    await page.reload();
    await expect(kelas(page, 'XI A')).toBeVisible();
    await expect(kelas(page, 'XI C')).toHaveCount(0);
});

test('admin mengganti semester aktif lalu mengembalikannya', async ({ page }) => {
    await masuk(page);
    const ganti = async sem => {
        await page.goto(url + '/data.html');
        await expect(page.locator('#ss')).not.toHaveValue(sem);
        await page.locator('#ss').selectOption(sem);
        await page.locator('#sf').getByRole('button', { name: 'Simpan' }).click();
        await setuju(page);
        await expect(page.getByText(`Semester aktif sekarang ${sem} 2026/2027.`)).toBeVisible();
        await page.reload();
        await expect(page.locator('#ss')).toHaveValue(sem);
        await expect(page.locator('aside')).toContainText(`Semester ${sem}`);
    };
    await ganti('Genap');
    // anggota Ganjil disalin ke Genap
    await page.goto(url + '/rombel.html');
    await expect(kelas(page, 'XI A')).toContainText('Bu Sari');
    await expect(kelas(page, 'XI A')).not.toContainText('0 siswa');
    await ganti('Ganjil');
});
