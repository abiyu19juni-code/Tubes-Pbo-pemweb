const { test, expect } = require('@playwright/test');

// Halaman Materi dan ruang kelas di mode API: materi, status dilihat, dan tanda selesai tersimpan di server.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';
const judul = 'Bab Playwright';
const contohPdf = {
    name: 'bab-playwright.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n')
};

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

test('guru mengelola materi, siswa membuka lalu menandai selesai', async ({ browser }) => {
    const guru = await masuk(browser, 'gurusari');
    await guru.goto(url + '/materi.html');
    await guru.getByRole('button', { name: '+ Tambah materi' }).click();
    await guru.locator('#j').fill(judul);
    await guru.locator('#fl').setInputFiles(contohPdf);
    await guru.getByRole('button', { name: 'Simpan materi' }).click();
    await pesan(guru, 'Materi ditambahkan dan siswa diberi notifikasi.');
    await expect(baris(guru)).toContainText('bab-playwright.pdf');

    // berganti jenis menjadi tautan (alamat tanpa skema dilengkapi https://)
    await baris(guru).getByRole('button', { name: 'Ubah' }).click();
    await guru.locator('#jn').selectOption('tautan');
    await guru.locator('#ur').fill('contoh.id/video');
    await guru.getByRole('button', { name: 'Simpan materi' }).click();
    await pesan(guru, 'Materi diperbarui.');
    await expect(baris(guru).getByRole('link', { name: 'Buka' })).toHaveAttribute('href', 'https://contoh.id/video');

    // siswa harus membuka materi dulu [M2]; tab tautan luar diblokir agar tes tidak bergantung internet
    const siswa = await masuk(browser, 'dina');
    await siswa.context().route('https://contoh.id/**', rute => rute.abort());
    await siswa.goto(url + '/materi.html');
    await expect(baris(siswa).getByRole('button', { name: 'Buka materi dulu' })).toBeDisabled();
    await baris(siswa).getByRole('link', { name: 'Buka' }).click();
    await baris(siswa).getByRole('button', { name: 'Tandai selesai' }).click();
    await expect(baris(siswa).getByRole('button', { name: 'Selesai (batalkan)' })).toBeVisible();
    await siswa.goto(url + '/kelas.html?k=k1');
    await expect(siswa.locator('#rm')).toContainText(judul);

    // ruang kelas guru menampilkan progres siswa dari server
    await guru.goto(url + '/kelas.html?k=k1');
    await expect(guru.locator('#gp')).toContainText('Dina');

    await guru.goto(url + '/laporan.html');
    await guru.getByRole('button', { name: 'Cari', exact: true }).click();
    await guru.locator('#qq').fill(judul);
    await expect(guru.locator('#qr').getByRole('button', { name: new RegExp(judul) })).toBeVisible();

    await guru.goto(url + '/materi.html');
    await baris(guru).getByRole('button', { name: 'Hapus' }).click();
    await guru.locator('.qo [data-v="1"]').click();
    await pesan(guru, 'Materi dihapus.');
    await expect(baris(guru)).toHaveCount(0);
});
