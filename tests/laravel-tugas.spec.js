const { test, expect } = require('@playwright/test');

// Halaman Tugas, Penilaian, dan Riwayat di mode API: tugas, jawaban, komentar, dan nilai tersimpan di server.
const url = process.env.ELMA_INTEGRATION_URL;
const sandi = 'Sandi-Uji-2026';
const judul = 'Latihan Playwright';

test.skip(({ isMobile }) => !url || isMobile, 'Jalankan dengan URL Laravel yang terhubung ke database uji.');
test.use({ timezoneId: 'Asia/Jakarta' });

const masuk = async (browser, nama) => {
    const page = await (await browser.newContext({ timezoneId: 'Asia/Jakarta' })).newPage();
    await page.goto(url + '/');
    await page.locator('#u').fill(nama);
    await page.locator('#p').fill(sandi);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html$/);
    return page;
};
const baris = page => page.locator('#rows tr').filter({ hasText: judul });
const pesan = (page, teks) => expect(page.getByText(teks)).toBeVisible();
// datetime-local dua hari lagi menurut jam Jakarta
const tenggat = () =>
    new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    })
        .format(new Date(Date.now() + 2 * 864e5))
        .replace(' ', 'T');

test('guru, siswa, dan orang tua menjalankan alur tugas lewat server', async ({ browser }) => {
    const guru = await masuk(browser, 'gurusari');
    await guru.goto(url + '/tugas.html');
    await guru.getByRole('button', { name: '+ Buat tugas' }).click();
    await guru.locator('#j').fill(judul);
    await guru.locator('#ds').fill('Kerjakan soal halaman 10.');
    await guru.locator('#tg').fill(tenggat());
    await guru.getByRole('button', { name: 'Simpan tugas' }).click();
    await pesan(guru, 'Tugas disimpan dan notifikasi dikirim ke siswa.');
    await expect(baris(guru)).toContainText(/0\/\d+ siswa/);

    await baris(guru).getByRole('button', { name: 'Ubah' }).click();
    await guru.locator('#mx').fill('50');
    await guru.getByRole('button', { name: 'Simpan tugas' }).click();
    await pesan(guru, 'Tugas disimpan.');

    // siswa mengumpulkan (tautan tanpa skema dilengkapi https://) lalu berkomentar
    const siswa = await masuk(browser, 'dina');
    await siswa.goto(url + '/tugas.html');
    await baris(siswa).getByRole('button', { name: 'Kumpulkan' }).click();
    await siswa.locator('#jt').fill('Jawaban nomor 1 sampai 5.');
    await siswa.locator('#jl').fill('contoh.id/jawaban');
    await siswa.getByRole('button', { name: 'Kumpulkan jawaban' }).click();
    await pesan(siswa, `Jawaban “${judul}” berhasil dikumpulkan.`);
    await baris(siswa).getByRole('button', { name: 'Komentar' }).click();
    await siswa.locator('#kmi').fill('Bu, nomor 3 saya pakai cara lain.');
    await siswa.locator('#kmf').getByRole('button', { name: 'Kirim' }).click();
    await expect(siswa.locator('#kml')).toContainText('Bu, nomor 3 saya pakai cara lain.');
    await siswa.locator('.qo').getByRole('button', { name: 'Tutup' }).click();
    await expect(baris(siswa).getByRole('button', { name: 'Komentar (1)' })).toBeVisible();

    // guru menilai satu per satu, lalu lewat Simpan semua
    await guru.goto(url + '/penilaian.html');
    await guru.locator('#ts').selectOption({ label: `${judul} · Matematika XI A` });
    await expect(guru.getByRole('button', { name: 'Komentar (1)' })).toBeVisible();
    await guru.getByLabel('Nilai untuk Dina').fill('45');
    await guru.getByLabel('Umpan balik untuk Dina').fill('Rapi.');
    await guru.getByRole('button', { name: 'Simpan nilai' }).click();
    await pesan(guru, 'Nilai Dina disimpan dan notifikasi dikirim.');
    await guru.getByLabel('Umpan balik untuk Dina').fill('Rapi, lengkapi langkah nomor 3.');
    await guru.getByRole('button', { name: 'Simpan semua nilai' }).click();
    await pesan(guru, 'Penilaian untuk 1 siswa disimpan. Notifikasi dikirim untuk 1 umpan balik baru.');
    await guru.reload();
    await expect(guru.getByLabel('Nilai untuk Dina')).toHaveValue('45');

    // orang tua melihat nilai anaknya
    const ortu = await masuk(browser, 'ortudina');
    await ortu.goto(url + '/riwayat.html');
    await expect(baris(ortu)).toContainText('45');
    await expect(baris(ortu)).toContainText('Rapi, lengkapi langkah nomor 3.');

    await guru.goto(url + '/tugas.html');
    await baris(guru).getByRole('button', { name: 'Hapus' }).click();
    await guru.locator('.qo [data-v="1"]').click();
    await pesan(guru, 'Tugas dihapus.');
    await expect(baris(guru)).toHaveCount(0);
});
