const { test, expect } = require('@playwright/test');

// Laporan di mode API: rekap nilai per kelas dan per siswa dari data server untuk guru, admin, dan orang tua.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';

test.skip(({ isMobile }) => !url || isMobile, 'Jalankan dengan URL Laravel yang terhubung ke database uji.');

const masuk = async (browser, nama, opsi = {}) => {
    const page = await (await browser.newContext(opsi)).newPage();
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

test('arsip laporan dapat dibaca dengan keyboard pada 390 px dan tetap tampil jika pergantian gagal', async ({ browser }) => {
    const admin = await masuk(browser, 'adminuji');
    const gantiSemester = async semester => {
        await admin.goto(url + '/data.html');
        await admin.locator('#ss').selectOption(semester);
        await admin.locator('#sf').getByRole('button', { name: 'Simpan' }).click();
        await admin.locator('.qo [data-v="1"]').click();
        await expect(admin.getByText(`Semester aktif sekarang ${semester} 2026/2027.`)).toBeVisible();
    };
    await gantiSemester('Genap');
    try {
        const page = await masuk(browser, 'ortudina', {
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
            timezoneId: 'Asia/Jakarta',
        });
        const semester = page.getByRole('combobox', { name: 'Semester' });
        await expect(semester).toHaveValue('2026/2027|Genap');
        await expect(page.locator('#rows')).not.toContainText('87');
        await semester.focus();
        await page.keyboard.press('ArrowDown');
        await expect(semester).toHaveValue('2026/2027|Ganjil');
        await expect(page.locator('#rows')).toContainText('87');

        await page.locator('#lm').selectOption('siswa');
        await expect(page.locator('#rows')).toContainText('Latihan semester');
        await expect(page.locator('#rows')).not.toContainText('Soal Fisika');
        await expect(page.locator('#lgeser')).toBeVisible();
        await expect(page.getByRole('region', { name: 'Tabel laporan' })).toHaveAttribute('tabindex', '0');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
        const download = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Unduh Excel (CSV)' }).click();
        expect((await download).suggestedFilename()).toContain('Ganjil-2026-2027.csv');

        await page.route('**/api/laporan?*', route =>
            route.fulfill({ status: 503, json: { galat: 'Laporan belum dapat dimuat.' } })
        );
        await semester.selectOption('2026/2027|Genap');
        await expect(page.getByText('Laporan belum dapat dimuat.')).toBeVisible();
        await expect(semester).toBeEnabled();
        await expect(semester).toHaveValue('2026/2027|Ganjil');
        await expect(page.locator('#rows')).toContainText('87');
    } finally {
        await gantiSemester('Ganjil');
    }
});
