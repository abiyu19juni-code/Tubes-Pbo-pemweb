const { test, expect } = require('@playwright/test');

// Halaman Pengumuman & Forum dan lonceng notifikasi di mode API: postingan, balasan, dan notifikasinya tersimpan di server.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';
const judul = 'Forum Playwright';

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
const kartu = page => page.locator('#posts > *').filter({ hasText: judul });
const pesan = (page, teks) => expect(page.getByText(teks)).toBeVisible();
const konfirmasi = page => page.locator('.qo [data-v="1"]').click();

test('guru mengumumkan, siswa membuka notifikasi dan membalas, guru menghapus', async ({ browser }) => {
    const guru = await masuk(browser, 'gurusari');
    await guru.goto(url + '/forum.html');
    await guru.getByRole('button', { name: '+ Buat postingan' }).click();
    await guru.locator('#j').fill(judul);
    await guru.locator('#i').fill('Bawa jangka besok.');
    await guru.locator('#f').getByRole('button', { name: 'Kirim' }).click();
    await pesan(guru, 'Postingan dikirim.');
    await expect(kartu(guru)).toContainText('pengumuman');

    const siswa = await masuk(browser, 'dina');
    await siswa.locator('#bl').click();
    await siswa
        .locator('#ppl')
        .getByText('Pengumuman baru: ' + judul)
        .click();
    await expect(siswa).toHaveURL(/forum\.html$/);
    await kartu(siswa).locator('.rf input').fill('Siap, Bu.');
    await kartu(siswa).locator('.rf input').press('Enter');
    await pesan(siswa, 'Balasan dikirim.');
    await expect(kartu(siswa)).toContainText('Siap, Bu.');
    await siswa.reload();
    await siswa.locator('#bl').click();
    await expect(siswa.locator('#ppl .pi.un').filter({ hasText: judul })).toHaveCount(0);

    await guru.reload();
    await expect(kartu(guru)).toContainText('Siap, Bu.');
    await guru.locator('#bl').click();
    await expect(guru.locator('#ppl')).toContainText(`membalas "${judul}"`);
    await guru.locator('#mr').click();
    await expect(guru.locator('#ppl .pi.un')).toHaveCount(0);

    await kartu(guru).getByRole('button', { name: 'Hapus balasan dari Dina' }).click();
    await konfirmasi(guru);
    await pesan(guru, 'Balasan dihapus.');
    await kartu(guru).locator('[data-d]').click();
    await konfirmasi(guru);
    await pesan(guru, 'Postingan dihapus.');
    await expect(kartu(guru)).toHaveCount(0);
});
