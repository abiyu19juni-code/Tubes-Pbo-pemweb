// Tes dasar halaman masuk dan pembatasan akses per peran.
const { test, expect } = require('@playwright/test');

const masuk = async (page, u, p) => {
    await page.goto('/index.html');
    await page.locator('#u').fill(u);
    await page.locator('#p').fill(p);
    await page.locator('#go').click();
};

test('password salah ditolak dengan pesan yang jelas', async ({ page }) => {
    await masuk(page, 'admin', 'salah');
    await expect(page.locator('#mt')).toContainText('Login gagal');
    await expect(page).toHaveURL(/index\.html/);
});

test('admin bawaan bisa masuk dan melihat Beranda', async ({ page }) => {
    await masuk(page, 'admin', 'admin123');
    await expect(page).toHaveURL(/dashboard\.html/, { timeout: 10_000 });
    await expect(page.getByText('Pusat kendali admin')).toBeVisible();
});

test('halaman tanpa login diarahkan ke halaman masuk', async ({ page }) => {
    await page.goto('/pengguna.html');
    await expect(page).toHaveURL(/index\.html/);
    await expect(page.locator('#mt')).toContainText('Data Pengguna');
});
