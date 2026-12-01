const { test, expect } = require('@playwright/test');

const masuk = async (page, username = 'admin', password = 'admin123') => {
    await page.goto('/index.html');
    await page.locator('#u').fill(username);
    await page.locator('#p').fill(password);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html/);
};

test('validasi cadangan menolak entri tidak lengkap tanpa mengganti data sebelumnya', async ({ page }) => {
    await masuk(page);
    await page.goto('/data.html');
    const editor = page.locator('#js');
    const cadangan = JSON.parse(await editor.inputValue());
    cadangan.users.push({ id: 'g1', n: 'Guru Uji', u: 'guru', p: 'guru123', r: 'guru' });
    cadangan.classes.push({ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: [] });

    // Cadangan lama belum memiliki data semester di mapel atau daftar fitur baru.
    for (const key of ['pengumuman', 'rombel', 'kuis', 'kuisJ', 'presensi', 'jadwal', 'catatan']) delete cadangan[key];
    await editor.fill(JSON.stringify(cadangan));
    await page.locator('#sv').click();
    await expect(page.getByRole('status').filter({ hasText: 'Data disimpan' })).toBeVisible();
    const tersimpan = await editor.inputValue();

    const tidakLengkap = JSON.parse(tersimpan);
    delete tidakLengkap.classes[0].members;
    await editor.fill(JSON.stringify(tidakLengkap));
    await page.locator('#sv').click();
    await expect(page.getByRole('alert')).toContainText('classes[0].members');

    const referensiPutus = JSON.parse(tersimpan);
    referensiPutus.materi.push({
        id: 'm1',
        k: 'kelas-hilang',
        judul: 'Materi uji',
        jenis: 'tautan',
        src: 'https://example.com/materi',
        done: []
    });
    await page.locator('#imp').setInputFiles({
        name: 'cadangan-uji.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(referensiPutus))
    });
    await page.locator('.qo [data-v="1"]').click();
    await expect(page.getByRole('alert')).toContainText('materi[0].k');

    await page.goto('/dashboard.html');
    await expect(page.locator('#isi')).toContainText('Matematika');
    await page.goto('/data.html');
    await expect(editor).toHaveValue(tersimpan);
});

test('modal meminta konfirmasi bila satu-satunya perubahan adalah berkas yang diseret', async ({ page }) => {
    await page.goto('/index.html');
    await page.evaluate(() => {
        db.users.push({ id: 'g1', n: 'Guru Uji', u: 'guru', p: 'guru123', r: 'guru' });
        db.classes.push({ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: [] });
        save();
    });
    await masuk(page, 'guru', 'guru123');
    await page.goto('/tugas.html');
    await page.locator('#bm').click();
    const dropzone = page.locator('#mdz');
    const dataTransfer = await page.evaluateHandle(() => {
        const transfer = new DataTransfer();
        transfer.items.add(new File(['Materi untuk uji'], 'materi.pdf', { type: 'application/pdf' }));
        return transfer;
    });
    await dropzone.dispatchEvent('drop', { dataTransfer });
    await expect(dropzone).toContainText('materi.pdf');
    await page.locator('#fm').getByRole('button', { name: 'Batal', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Isian yang belum disimpan');
    await page.locator('.qo [data-v=""]').click();
    await expect(dropzone).toContainText('materi.pdf');
    await page.keyboard.press('Escape');
    await page.locator('.qo [data-v="1"]').click();
    await expect(page.locator('#fm')).toBeHidden();
});

test('Ganti foto dapat dibuka dengan Tab dan Enter', async ({ page }) => {
    await masuk(page);
    await page.goto('/profil.html');
    await page.locator('#isi').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Ganti foto', exact: true })).toBeFocused();
    const pemilih = page.waitForEvent('filechooser');
    await page.keyboard.press('Enter');
    const chooser = await pemilih;
    await chooser.setFiles({
        name: 'foto.png',
        mimeType: 'image/png',
        buffer: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xb4sAAAAASUVORK5CYII=',
            'base64'
        )
    });
    await expect(page.getByRole('status').filter({ hasText: 'Foto profil diperbarui' })).toBeVisible();
    await expect(page.locator('.pfa img')).toBeVisible();
});
