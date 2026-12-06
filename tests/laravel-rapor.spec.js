const { test, expect } = require('@playwright/test');

// Rapor di mode API: nilai dihitung server, wali kelas menulis catatan, orang tua dan admin membacanya.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';
const catatan = 'Catatan rapor Playwright.';

test.skip(({ isMobile }) => !url || isMobile, 'Jalankan dengan URL Laravel yang terhubung ke database uji.');

const masuk = async (browser, nama) => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(url + '/');
    await page.locator('#u').fill(nama);
    await page.locator('#p').fill(sandi);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html$/);
    await page.goto(url + '/rapor.html');
    return page;
};

// memilih siswa memuat ulang rapor dari server; tunggu sampai selesai agar isian catatan tidak tertimpa
const pilihDina = async page => {
    if (await page.locator('#sw').isHidden()) return; // hanya satu siswa: sudah terpilih
    const dimuat = page.waitForResponse(r => r.url().includes('/api/rapor?'));
    await page.locator('#sw').selectOption({ label: 'Dina' });
    await dimuat;
};

test('wali kelas menulis catatan rapor, orang tua dan admin membacanya', async ({ browser }) => {
    const guru = await masuk(browser, 'gurusari');
    await pilihDina(guru);
    await expect(guru.locator('#rp')).toContainText('Dina');
    await expect(guru.locator('#rows')).toContainText('Matematika');
    await guru.locator('#ct').fill(catatan);
    await guru.locator('#cf').getByRole('button', { name: 'Simpan catatan' }).click();
    await expect(guru.getByText('Catatan wali kelas disimpan.')).toBeVisible();

    const ortu = await masuk(browser, 'ortudina');
    await expect(ortu.locator('#rp')).toContainText('Dina');
    await expect(ortu.locator('#rp')).toContainText(catatan);
    await expect(ortu.locator('#cf')).toBeHidden();
    await expect(ortu.locator('.toast.bad')).toHaveCount(0);

    const admin = await masuk(browser, 'adminuji');
    await pilihDina(admin);
    await expect(admin.locator('#ct')).toHaveValue(catatan);
});
