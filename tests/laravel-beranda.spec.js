const { test, expect } = require('@playwright/test');

// Beranda di mode API: tiap peran melihat kartu berisi data dari server, tanpa pesan galat.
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
    return page;
};

for (const [nama, kartu, teks] of [
    ['dina', '#s-kelas', ['Matematika']],
    ['gurusari', '#g-kelas', ['Matematika']],
    ['ortudina', '#o-anak', ['Dina', 'Matematika']],
    ['adminuji', '#a-kelas', ['Matematika']]
])
    test(`beranda ${nama} memuat data dari server`, async ({ browser }) => {
        const page = await masuk(browser, nama);
        for (const t of teks) await expect(page.locator(kartu)).toContainText(t);
        await expect(page.locator('.toast.bad')).toHaveCount(0);
    });
