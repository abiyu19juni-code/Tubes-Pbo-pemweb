const { test, expect } = require('@playwright/test');

// Halaman Jadwal dan Presensi di mode API: jam pelajaran dan kehadiran tersimpan di server.
// Data uji integrasi: kelas XI A (r1, berisi Dina), Matematika k1, dan jam Senin 07:00–08:00 (slot0).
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
const pesan = (page, teks) => expect(page.getByText(teks)).toBeVisible();
const konfirmasi = page => page.locator('.qo [data-v="1"]').click();
const jamSelasa = page => page.locator('#jd .js').filter({ hasText: '09:00–10:00' });

test('admin menjadwalkan mapel, guru mengisi presensi, siswa melihat rekapnya', async ({ browser }) => {
    const admin = await masuk(browser, 'adminuji');
    await admin.goto(url + '/jadwal.html');
    await admin.locator('#rs').selectOption('r1');
    await expect(admin.locator('#jd')).toContainText('07:00–08:00');
    await admin.getByRole('button', { name: '+ Tambah jam pelajaran' }).click();
    await admin.locator('#hr').selectOption('2');
    await admin.locator('#jm').fill('09:00');
    await admin.locator('#sl').fill('10:00');
    await admin.locator('#kk').selectOption('k1');
    await admin.getByRole('button', { name: 'Simpan', exact: true }).click();
    await pesan(admin, 'Jadwal disimpan.');
    await expect(jamSelasa(admin)).toContainText('Matematika');

    // guru mencatat Dina alpa pada pertemuan Selasa terakhir
    const guru = await masuk(browser, 'gurusari');
    await guru.goto(url + '/jadwal.html');
    await expect(jamSelasa(guru)).toBeVisible();
    await guru.goto(url + '/presensi.html');
    await guru.locator('#pjl [data-pilih]').filter({ hasText: 'Selasa' }).click();
    await guru.locator('#tp').fill('Pecahan');
    await guru.locator('input[name="ps1"][value="A"]').check({ force: true });
    await guru.locator('#simpan-presensi').click();
    await pesan(guru, 'hadir 0, sakit 0, izin 0, alpa 1.');
    const riwayat = guru.locator('#pr tr').filter({ hasText: 'Pecahan' });
    await expect(riwayat).toContainText('09:00–10:00');

    const siswa = await masuk(browser, 'dina');
    await siswa.goto(url + '/presensi.html');
    await expect(siswa.locator('#pml')).toContainText('MATEMATIKA');
    await expect(siswa.locator('#pml')).toContainText(/\d+ \/ \d+ \/ [1-9]/);
    await siswa.goto(url + '/jadwal.html');
    await expect(jamSelasa(siswa)).toContainText('Matematika');

    // bersihkan: presensi dan jam pelajaran yang ditambahkan tes ini
    await guru.getByText('Riwayat pertemuan dan rekap kelas').click();
    await riwayat.locator('[data-d]').click();
    await konfirmasi(guru);
    await pesan(guru, 'Presensi dihapus.');
    await admin.reload();
    await jamSelasa(admin).locator('[data-d]').click();
    await konfirmasi(admin);
    await pesan(admin, 'Jam pelajaran dihapus.');
    await expect(jamSelasa(admin)).toHaveCount(0);
});
