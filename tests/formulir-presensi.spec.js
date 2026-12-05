const { test, expect } = require('@playwright/test');

const masuk = async (page, username = 'admin', password = 'admin123') => {
    await page.goto('/index.html');
    await page.locator('#u').fill(username);
    await page.locator('#p').fill(password);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html/);
};

test('validasi bawaan dan aturan orang tua memfokuskan kolom yang perlu diisi', async ({ page }) => {
    await page.goto('/index.html');
    await page.evaluate(() => {
        db.users.push({ id: 's1', n: 'Siswa Uji', u: 'siswa', p: 'siswa123', r: 'siswa' });
        save();
    });
    await masuk(page);
    await page.goto('/pengguna.html');
    await page.locator('#tb').click();
    const form = page.locator('form.show'),
        simpan = form.getByRole('button', { name: 'Simpan', exact: true });
    await simpan.click();
    await expect(form.locator('#n')).toBeFocused();
    await expect(form.locator('#n')).toHaveAttribute('aria-invalid', 'true');
    await expect(form.locator('#u')).not.toHaveAttribute('aria-invalid', 'true');
    await form.locator('#u').fill('orangtua');
    await form.locator('#n').fill('   ');
    await simpan.click();
    await expect(form.locator('#n')).toBeFocused();
    await expect(page.getByRole('alert')).toContainText('Isi kolom ini.');
    await form.locator('#n').fill('Orang Tua Uji');
    await expect(form.locator('#n')).not.toHaveAttribute('aria-invalid', 'true');
    await form.locator('#p').fill('password');
    await form.locator('#r').selectOption('ortu');
    await form.locator('#anl input').first().check();
    await simpan.click();
    const hubungan = form.getByLabel('Hubungan orang tua');
    await expect(hubungan).toBeFocused();
    await expect(hubungan).toHaveAttribute('aria-invalid', 'true');
    await expect(hubungan).toHaveCSS('animation-name', 'kolom-goyang');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(hubungan).toHaveCSS('animation-name', 'none');
    await hubungan.selectOption('wali');
    await expect(hubungan).not.toHaveAttribute('aria-invalid', 'true');
    await simpan.click();
    await expect(form).toBeHidden();
});

test('kalender menerapkan tanggal dan jam hanya saat dikonfirmasi', async ({ page }) => {
    await page.goto('/index.html');
    await page.evaluate(() => {
        db.users.push({ id: 'g1', n: 'Guru Uji', u: 'guru', p: 'guru123', r: 'guru' });
        db.classes.push({ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: [] });
        save();
    });
    await masuk(page, 'guru', 'guru123');
    await page.goto('/tugas.html');
    await page.locator('[data-buka="f"]').click();
    const tenggat = page.getByLabel(/^Tenggat \*?$/), // label diberi tanda wajib *
        buka = page.getByRole('button', { name: 'Buka kalender Tenggat', exact: true }),
        kalender = page.getByRole('dialog', { name: 'Pilih Tenggat' });
    await tenggat.evaluate(kolom => (kolom.value = '2027-01-05T10:00'));
    await buka.click();
    await kalender.locator('[data-hari="2027-01-05"]').press('ArrowRight');
    await expect(kalender.locator('[data-hari="2027-01-06"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await kalender.getByLabel('Jam', { exact: true }).fill('12:30');
    await expect(tenggat).toHaveValue('2027-01-05T10:00');
    await page.keyboard.press('Escape');
    await expect(kalender).toBeHidden();
    await expect(buka).toBeFocused();
    await expect(tenggat).toHaveValue('2027-01-05T10:00');

    await buka.click();
    await kalender.locator('[data-hari="2027-01-06"]').click();
    await kalender.getByLabel('Jam', { exact: true }).fill('12:30');
    await kalender.getByRole('button', { name: 'Konfirmasi' }).click();
    await expect(tenggat).toHaveValue('2027-01-06T12:30');
    await expect(buka).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toContainText('Isian yang belum disimpan');
});

test('presensi membuka rombel dari jadwal guru dan menyimpan dua pertemuan pada tanggal yang sama', async ({
    page
}) => {
    await page.goto('/index.html');
    await page.evaluate(() => {
        db.users.push(
            { id: 'g1', n: 'Guru Uji', u: 'guru', p: 'guru123', r: 'guru' },
            { id: 's1', n: 'Dina', u: 'dina', p: 'siswa123', r: 'siswa' },
            { id: 's2', n: 'Raka', u: 'raka', p: 'siswa123', r: 'siswa' }
        );
        db.classes.push(
            { id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: ['s1', 's2'] },
            { id: 'k2', nama: 'XI B', mapel: 'Biologi', guru: 'g2', members: ['s2'] },
            { id: 'k3', nama: 'XI C', mapel: 'Sejarah', guru: 'g1', members: ['s2'], tahun: '1999/2000' }
        );
        db.jadwal.push(
            { id: 'j1', k: 'k1', hari: 1, mulai: '07:00', selesai: '08:00' },
            { id: 'j2', k: 'k1', hari: 1, mulai: '09:00', selesai: '10:00' },
            { id: 'j3', k: 'k2', hari: 1, mulai: '10:00', selesai: '11:00' },
            { id: 'j4', k: 'k3', hari: 1, mulai: '11:00', selesai: '12:00' }
        );
        const senin = new Date();
        senin.setDate(senin.getDate() - ((senin.getDay() + 6) % 7));
        db.presensi.push({
            id: 'ps-lama',
            k: 'k1',
            tgl: senin.toLocaleDateString('sv'),
            topik: 'Pertemuan lama',
            data: { s1: 'H', s2: 'H' }
        });
        save();
    });
    await masuk(page, 'guru', 'guru123');
    await page.goto('/presensi.html');
    const panel = page.locator('#presensi-pilihan'),
        jadwal = page.locator('#pjl button');
    await expect(panel).toBeHidden();
    await expect(jadwal).toHaveCount(2);
    await jadwal.first().press('Enter');
    await expect(panel.getByRole('heading', { name: 'Matematika · XI A' })).toBeFocused();
    await expect(panel.locator('#pl tr')).toHaveCount(2);
    await expect(panel.locator('#tp')).toHaveValue('Pertemuan lama');
    await panel.getByRole('radiogroup', { name: 'Kehadiran Dina' }).getByRole('radio', { name: 'Izin' }).check();
    await panel.getByRole('radiogroup', { name: 'Kehadiran Raka' }).getByRole('radio', { name: 'Sakit' }).check();
    const simpan = panel.getByRole('button', { name: 'Simpan presensi' });
    await simpan.click();
    await expect(page.getByRole('status').filter({ hasText: 'disimpan' })).toContainText('sakit 1, izin 1');

    await jadwal.last().click();
    await expect(
        panel.getByRole('radiogroup', { name: 'Kehadiran Dina' }).getByRole('radio', { name: 'Hadir' })
    ).toBeChecked();
    await panel.getByRole('radiogroup', { name: 'Kehadiran Dina' }).getByRole('radio', { name: 'Alpa' }).check();
    await jadwal.first().click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Batal' }).click();
    await expect(
        panel.getByRole('radiogroup', { name: 'Kehadiran Dina' }).getByRole('radio', { name: 'Alpa' })
    ).toBeChecked();
    await simpan.click();
    const pertemuan = await page.evaluate(() =>
        db.presensi.map(({ id, slot, tgl, data }) => ({ id, slot, tgl, data }))
    );
    expect(pertemuan).toEqual([
        { id: 'ps-lama', slot: 'j1', tgl: expect.any(String), data: { s1: 'I', s2: 'S' } },
        { id: expect.any(String), slot: 'j2', tgl: expect.any(String), data: { s1: 'A', s2: 'H' } }
    ]);
    expect(pertemuan[0].tgl).toBe(pertemuan[1].tgl);
    await panel.getByText('Riwayat pertemuan dan rekap kelas').click();
    await expect(panel.locator('#pr tr')).toHaveCount(2);
    await panel.getByRole('button', { name: 'Kembali ke jadwal' }).click();
    await expect(panel).toBeHidden();
    await expect(jadwal.last()).toBeFocused();
});
