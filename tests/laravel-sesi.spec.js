const { test, expect } = require('@playwright/test');

// Halaman utama yang disajikan Laravel (mode API): sesi, lupa password, dan profil memakai server, bukan localStorage.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';
const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
);

test.skip(({ isMobile }) => !url || isMobile, 'Jalankan dengan URL Laravel yang terhubung ke database uji.');

const masuk = async (page, nama, kata = sandi) => {
    await page.goto(url + '/');
    await page.locator('#u').fill(nama);
    await page.locator('#p').fill(kata);
    await page.locator('#go').click();
};
const gantiPassword = async (page, lama, baru) => {
    await page.locator('#p0').fill(lama);
    await page.locator('#p1').fill(baru);
    await page.locator('#p2').fill(baru);
    await page.locator('#gp button').click();
};

test('pilihan tetap masuk memulihkan sesi di browser baru dan berhenti saat keluar', async ({ browser, page }) => {
    await page.goto(url + '/');
    const pilihan = page.getByRole('checkbox', { name: /Tetap masuk di perangkat ini/ });
    await expect(pilihan).toBeVisible();
    await expect(pilihan).not.toBeChecked();
    await page.locator('#u').fill('dina');
    await page.locator('#p').fill(sandi);
    await page.locator('#eye').focus();
    await page.keyboard.press('Tab');
    await expect(pilihan).toBeFocused();
    await page.keyboard.press('Space');
    await expect(pilihan).toBeChecked();
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html$/);

    const cookie = (await page.context().cookies()).find(c => c.name.startsWith('remember_elma_'));
    expect(cookie).toBeDefined();
    expect(cookie.httpOnly).toBe(true);
    const browserBaru = await browser.newContext();
    try {
        await browserBaru.addCookies([cookie]);
        const tab = await browserBaru.newPage();
        await tab.goto(url + '/dashboard.html');
        await expect(tab.locator('#out')).toBeVisible();
        await tab.locator('#out').click();
        await expect(tab).toHaveURL(/index\.html$/);
        expect((await browserBaru.cookies()).some(c => c.name.startsWith('remember_elma_'))).toBe(false);
        await tab.goto(url + '/dashboard.html');
        await expect(tab).toHaveURL(/index\.html$/);
    } finally {
        await browserBaru.close();
    }
});

test('halaman utama memakai sesi dan profil dari Laravel', async ({ page }) => {
    await page.goto(url + '/profil.html');
    await expect(page).toHaveURL(/index\.html$/);
    await expect(page.locator('#mt')).toContainText('halaman Profil');
    await expect(page.locator('#awal')).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('lms_db_v2'))).toBeNull();

    await page.locator('#u').fill('tidak-ada');
    await page.locator('#lp').click();
    await expect(page.locator('#mt')).toContainText('sudah dikirim ke admin sekolah');

    await masuk(page, 'dina', 'salah');
    await expect(page.locator('#mt')).toContainText('Username atau password tidak cocok');
    // kembali ke halaman yang tadi diminta sebelum diarahkan ke halaman masuk
    await masuk(page, 'dina');
    await expect(page).toHaveURL(/profil\.html$/);
    await expect(page.locator('#c')).toContainText('dina');
    await expect(page.locator('#c')).toContainText(/\d+ kali/);

    await gantiPassword(page, 'salah-sekali', 'Sandi-Baru-2026');
    await expect(page.getByText('Password sekarang tidak cocok.')).toBeVisible();
    await gantiPassword(page, sandi, 'Sandi-Baru-2026');
    await expect(page.getByText('Password diganti')).toBeVisible();

    const pilih = page.waitForEvent('filechooser');
    await page.locator('#pfg').click();
    await (await pilih).setFiles({ name: 'dina.png', mimeType: 'image/png', buffer: png });
    await expect(page.locator('#c .av.ft img').first()).toBeVisible();
    await page.reload();
    await expect(page.locator('#c .av.ft img').first()).toBeVisible();
    await page.locator('#pfx').click();
    await page.locator('.qo [data-v="1"]').click();
    await expect(page.getByText('Foto profil dihapus.')).toBeVisible();
    await expect(page.locator('#pfx')).toBeHidden();

    await page.locator('#out').click();
    await expect(page).toHaveURL(/index\.html$/);
    await page.goto(url + '/dashboard.html');
    await expect(page).toHaveURL(/index\.html$/);

    // password lama tidak berlaku lagi; kembalikan agar tes lain tetap memakai sandi bersama
    await masuk(page, 'dina');
    await expect(page.locator('#mt')).toContainText('Username atau password tidak cocok');
    await masuk(page, 'dina', 'Sandi-Baru-2026');
    await expect(page).toHaveURL(/dashboard\.html$/);
    await page.goto(url + '/profil.html');
    await gantiPassword(page, 'Sandi-Baru-2026', sandi);
    await expect(page.getByText('Password diganti')).toBeVisible();
});

test.describe(() => {
    // skrip sisipan perlu melewati CSP agar bisa memanggil save() milik halaman
    test.use({ bypassCSP: true });
    test('bagian yang belum tersambung ke server menolak penyimpanan dengan pesan jelas', async ({ page }) => {
        await masuk(page, 'dina');
        await expect(page).toHaveURL(/dashboard\.html$/);
        await expect(page.locator('#out')).toBeVisible();
        // save() menolak lalu memuat ulang halaman dengan pesannya
        await page.addScriptTag({ content: 'save();' });
        await expect(page.getByText('belum tersambung ke server ELMA')).toBeVisible();
        expect(await page.evaluate(() => localStorage.getItem('lms_db_v2'))).toBeNull();
    });
});
