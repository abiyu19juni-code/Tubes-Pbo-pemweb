const { test, expect } = require('@playwright/test');

// Kelola Data di mode API: unduh cadangan, simpan editor JSON, kosongkan, lalu pulihkan dari berkas cadangan.
// Spec lain yang berjalan sesudahnya memakai data hasil pemulihan ini, jadi sekaligus menguji pemulihannya utuh.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';

test.skip(({ isMobile }) => !url || isMobile, 'Jalankan dengan URL Laravel yang terhubung ke database uji.');

const masuk = async (browser, nama) => {
    const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
    await page.goto(url + '/');
    await page.locator('#u').fill(nama);
    await page.locator('#p').fill(sandi);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html$/);
    return page;
};

test('admin mencadangkan, mengosongkan, dan memulihkan data dari server', async ({ browser }) => {
    const admin = await masuk(browser, 'adminuji');
    await admin.goto(url + '/data.html');
    const jumlahAkun = admin.locator('#jml .card', { hasText: 'Pengguna' }).locator('b');
    await expect(jumlahAkun).not.toHaveText('1');
    const awal = await jumlahAkun.textContent();

    await admin.locator('#exp').click();
    await expect(admin.getByText(/hash password semua akun/)).toBeVisible();
    const [unduhan] = await Promise.all([admin.waitForEvent('download'), admin.locator('.qo [data-v="1"]').click()]);
    const berkas = await unduhan.path();

    await admin.locator('#sv').click();
    await expect(admin.getByText('Data disimpan.')).toBeVisible();

    await admin.locator('#kos').click();
    await admin.locator('.qo [data-v="1"]').click();
    await expect(admin.getByText('Semua data dikosongkan.')).toBeVisible();
    await expect(jumlahAkun).toHaveText('1');

    await admin.locator('#imp').setInputFiles(berkas);
    await admin.locator('.qo [data-v="1"]').click();
    await expect(admin.getByText(/Data disimpan\. \d+ berkas dipulihkan\./)).toBeVisible();
    await expect(jumlahAkun).toHaveText(awal);
    await expect(admin.locator('.toast.bad')).toHaveCount(0);

    // sandi ikut dipulihkan sebagai hash
    await masuk(browser, 'dina');
});
