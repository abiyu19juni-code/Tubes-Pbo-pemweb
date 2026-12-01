const { test, expect } = require('@playwright/test');

const tanggalLokal = waktu => new Date(waktu - new Date(waktu).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const masuk = async (page, username, password) => {
    await page.goto('/index.html');
    await page.locator('#u').fill(username);
    await page.locator('#p').fill(password);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html/);
};

test('guru mengatur visibilitas nilai dan tinjauan secara terpisah, termasuk setelah kuis dikerjakan', async ({
    context,
    page: guru
}) => {
    test.setTimeout(120_000);
    const mulai = Date.now(),
        tutup = mulai + 60 * 60_000;
    await guru.goto('/index.html');
    await guru.evaluate(() => {
        db.users.push(
            { id: 'g1', n: 'Ibu Sari', u: 'sari', p: 'guru123', r: 'guru' },
            { id: 's1', n: 'Dina', u: 'dina', p: 'siswa123', r: 'siswa' },
            { id: 'o1', n: 'Orang Tua Dina', u: 'ortu', p: 'ortu123', r: 'ortu', anak: ['s1'], hp: '081234567890' }
        );
        db.rombel.push({ id: 'r1', nama: 'XI A', tingkat: 'XI', wali: 'g1', members: ['s1'], tahun: db.set.tahun });
        db.classes.push({ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', rombel: 'r1', members: ['s1'] });
        save();
    });
    await masuk(guru, 'sari', 'guru123');
    await guru.goto('/kuis.html');
    await guru.getByRole('button', { name: 'Buat kuis' }).click();
    const form = guru.locator('form.show'),
        nilai = form.getByRole('checkbox', { name: 'Tampilkan nilai kuis' }),
        tinjauan = form.getByRole('checkbox', { name: 'Izinkan tinjauan soal dan kunci jawaban' });
    await expect(nilai).toBeChecked();
    await expect(tinjauan).toBeChecked();
    await form.locator('#j').fill('Kuis pecahan');
    await form.locator('#bk').fill(tanggalLokal(mulai - 60_000));
    await form.locator('#tt').fill(tanggalLokal(tutup));
    await form.getByRole('textbox', { name: 'Pertanyaan' }).fill('Berapa 1/2 + 1/2?');
    for (const [i, opsi] of ['1', '2', '3', '4'].entries()) await form.locator('[data-o]').nth(i).fill(opsi);
    await form.getByRole('radio', { name: 'Pilihan A adalah jawaban benar' }).check();
    await nilai.uncheck();
    await tinjauan.uncheck();
    await form.getByRole('button', { name: 'Simpan kuis' }).click();
    await expect(guru.getByRole('status')).toContainText('Kuis disimpan');

    const siswa = await context.newPage();
    await masuk(siswa, 'dina', 'siswa123');
    await siswa.goto('/tugas.html');
    await siswa.getByRole('button', { name: 'Mulai kuis' }).click();
    await siswa.getByRole('alertdialog').getByRole('button', { name: 'Mulai', exact: true }).click();
    const pengerjaan = siswa.getByRole('dialog', { name: 'Mengerjakan Kuis pecahan' }),
        hasil = siswa.getByRole('dialog', { name: 'Hasil Kuis pecahan' });
    await pengerjaan.getByRole('radio', { name: 'A. 1', exact: true }).check();
    await pengerjaan.getByRole('button', { name: 'Kumpulkan jawaban' }).click();
    await siswa.getByRole('alertdialog').getByRole('button', { name: 'Kumpulkan', exact: true }).click();
    await expect(siswa.getByRole('status').filter({ hasText: 'Jawaban terkumpul' })).toHaveText('Jawaban terkumpul.');
    await expect(hasil).toContainText('Guru menyembunyikan nilai kuis ini.');
    await expect(hasil).toContainText('Guru menonaktifkan tinjauan soal dan kunci jawaban.');
    await expect(hasil).not.toContainText('soal benar');
    await expect(hasil.locator('.kzs, .rv')).toHaveCount(0);
    await hasil.getByRole('button', { name: 'Tutup' }).click();
    await expect(siswa.locator('#rows')).not.toContainText('skor 100');
    await siswa.clock.setFixedTime(new Date(tutup + 60_000));
    await siswa.goto('/kuis.html');
    await siswa.getByRole('button', { name: 'Lihat hasil' }).click();
    await expect(hasil.locator('.rv')).toHaveCount(0);
    await expect(siswa.locator('#rows')).not.toContainText('skor 100');
    await siswa.goto('/rapor.html');
    await expect(siswa.locator('#rows')).toContainText('Ada nilai kuis yang belum ditampilkan');
    await expect(siswa.locator('#rows')).not.toContainText('100');

    const orangTua = await context.newPage();
    await masuk(orangTua, 'ortu', 'ortu123');
    await orangTua.goto('/rapor.html');
    await expect(orangTua.locator('#rows')).toContainText('Ada nilai kuis yang belum ditampilkan');
    await expect(orangTua.locator('#rows')).not.toContainText('100');
    await guru.goto('/rapor.html');
    await expect(guru.locator('#rows')).toContainText('100');
    await expect(guru.locator('#war')).not.toHaveAttribute('href', /Matematika%20100/);
    await guru.goto('/kuis.html');
    await guru.getByRole('button', { name: 'Hasil', exact: true }).click();
    await expect(guru.locator('#hr')).toContainText('100');

    const ubah = async () => {
        await guru.goto('/kuis.html');
        await guru.getByRole('button', { name: 'Ubah', exact: true }).click();
        await expect(form).toHaveAccessibleName('Ubah pengaturan hasil');
        await expect(form.locator('#j')).toBeHidden();
        await expect(form.locator('[data-q]')).toHaveCount(0);
        await expect(nilai).toBeFocused();
    };
    const simpan = async () => {
        await form.getByRole('button', { name: 'Simpan pengaturan' }).click();
        await expect(guru.getByRole('status')).toContainText('Pengaturan hasil kuis disimpan');
    };
    const bukaHasil = async () => {
        await siswa.goto('/kuis.html');
        await siswa.getByRole('button', { name: 'Lihat hasil' }).click();
    };
    await ubah();
    await expect(nilai).not.toBeChecked();
    await expect(tinjauan).not.toBeChecked();
    await tinjauan.check();
    await simpan();
    await siswa.clock.setFixedTime(new Date(mulai + 60_000));
    await bukaHasil();
    await expect(hasil).toContainText('tersedia setelah kuis ditutup');
    await expect(hasil.locator('.rv')).toHaveCount(0);
    await siswa.clock.setFixedTime(new Date(tutup + 60_000));
    await bukaHasil();
    await expect(hasil).toContainText('Kunci: A. 1');
    await expect(hasil.locator('.kzs')).toHaveCount(0);

    await ubah();
    await nilai.check();
    await tinjauan.uncheck();
    await simpan();
    await bukaHasil();
    await expect(hasil.locator('.kzs')).toContainText('100');
    await expect(hasil.locator('.rv')).toHaveCount(0);
    await siswa.goto('/rapor.html');
    await expect(siswa.locator('#rows')).toContainText('100');
});
