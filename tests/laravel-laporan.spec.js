const { test, expect } = require('@playwright/test');

// Laporan di mode API: rekap nilai per kelas dan per siswa dari data server untuk guru, admin, dan orang tua.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';

test.skip(({ isMobile }) => !url || isMobile, 'Jalankan dengan URL Laravel yang terhubung ke database uji.');

const masuk = async (browser, nama) => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(url + '/');
    await page.locator('#u').fill(nama);
    await page.locator('#p').fill(sandi);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html$/);
    await page.goto(url + '/laporan.html');
    return page;
};

for (const nama of ['gurusari', 'adminuji', 'ortudina'])
    test(`laporan ${nama} memuat rekap dari server`, async ({ browser }) => {
        const page = await masuk(browser, nama);
        await expect(page.locator('#rows')).toContainText('Dina');
        await page.locator('#lm').selectOption('siswa');
        await expect(page.locator('#rows')).toContainText('Matematika');
        await expect(page.locator('.toast.bad')).toHaveCount(0);
    });
