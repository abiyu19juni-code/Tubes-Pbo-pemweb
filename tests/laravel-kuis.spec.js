const { test, expect } = require('@playwright/test');

// Halaman Kuis di mode API: soal, percobaan, jawaban, dan skor tersimpan di server.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';
const judul = 'Kuis Playwright';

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
const baris = page => page.locator('#rows tr').filter({ hasText: judul });
const pesan = (page, teks) => expect(page.getByText(teks)).toBeVisible();
const konfirmasi = page => page.locator('.qo [data-v="1"]').click();

test('guru membuat kuis, siswa mengerjakan, guru melihat hasilnya', async ({ browser }) => {
    const guru = await masuk(browser, 'gurusari');
    await guru.goto(url + '/kuis.html');
    await guru.getByRole('button', { name: '+ Buat kuis' }).click();
    await guru.locator('#j').fill(judul);
    await guru.locator('#dr').fill('10');
    await guru.locator('[data-q]').fill('Berapa 1 + 1?');
    const opsi = guru.locator('[data-o]');
    for (const [i, teks] of ['1', '2', '3', '4'].entries()) await opsi.nth(i).fill(teks);
    await guru.getByLabel('Pilihan B adalah jawaban benar').check();
    await guru.locator('#kzf-simpan').click();
    await pesan(guru, 'Kuis disimpan dengan 1 soal dan notifikasi dikirim ke siswa.');
    await expect(baris(guru)).toContainText('0/1 siswa');

    const siswa = await masuk(browser, 'dina');
    await siswa.goto(url + '/kuis.html');
    await baris(siswa).getByRole('button', { name: 'Mulai kuis' }).click();
    await konfirmasi(siswa);
    await siswa.locator('.kzo').getByText('B. 2').click();
    await expect(siswa.locator('.kzo')).toContainText('1 dari 1 soal terjawab');
    await siswa.locator('.kzo').getByRole('button', { name: 'Kumpulkan jawaban' }).click();
    await konfirmasi(siswa);
    await pesan(siswa, 'Jawaban terkumpul. Skor Anda: 100');
    await expect(siswa.locator('.kzo')).toContainText('1 dari 1 soal benar');
    await siswa.locator('.kzo').getByRole('button', { name: 'Tutup' }).click();
    await expect(baris(siswa)).toContainText('skor 100');

    await guru.reload();
    await expect(baris(guru)).toContainText('1/1 siswa');
    await baris(guru).getByRole('button', { name: 'Hasil' }).click();
    await expect(guru.locator('#hr')).toContainText('Dina');
    await expect(guru.locator('#hr')).toContainText('100');

    await guru.goto(url + '/laporan.html');
    await guru.getByRole('button', { name: 'Cari', exact: true }).click();
    await guru.locator('#qq').fill(judul);
    await expect(guru.locator('#qr').getByRole('button', { name: new RegExp(judul) })).toBeVisible();

    // kuis yang sudah dikerjakan tetap bisa dihapus beserta skornya
    await guru.goto(url + '/kuis.html');
    await baris(guru).getByRole('button', { name: 'Hapus' }).click();
    await konfirmasi(guru);
    await pesan(guru, 'Kuis dihapus.');
    await expect(baris(guru)).toHaveCount(0);
});
