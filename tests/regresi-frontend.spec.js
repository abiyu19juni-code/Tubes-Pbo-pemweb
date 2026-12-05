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
    // dipasang sebelum halaman dibuka: penangkapan dialog berkas diaktifkan Playwright secara asinkron,
    // jadi kalau baru dipasang tepat sebelum Enter, dialog asli bisa terbuka lebih dulu dan event tidak pernah datang
    const pemilih = page.waitForEvent('filechooser');
    await masuk(page);
    await page.goto('/profil.html');
    // fokus baru dipindah setelah halaman selesai disiapkan, kalau tidak Tab bisa mendarat di elemen lain saat beban tinggi
    await expect(page.locator('body')).not.toHaveClass(/memuat/);
    await page.locator('#isi').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Ganti foto', exact: true })).toBeFocused();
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

test('nilai maksimal tugas tidak bisa diturunkan di bawah nilai yang sudah diberikan', async ({ page }) => {
    await page.goto('/index.html');
    await page.evaluate(() => {
        const besok = new Date(Date.now() + 864e5),
            p = n => String(n).padStart(2, '0');
        db.users.push(
            { id: 'g1', n: 'Guru Uji', u: 'guru', p: 'guru123', r: 'guru' },
            { id: 's1', n: 'Siswa Uji', u: 'siswa', p: 'siswa123', r: 'siswa' }
        );
        db.classes.push({ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: ['s1'] });
        db.tugas.push({
            id: 't1',
            k: 'k1',
            judul: 'Latihan',
            desk: 'Soal 1-5',
            tenggat: `${besok.getFullYear()}-${p(besok.getMonth() + 1)}-${p(besok.getDate())}T10:00`,
            max: 100,
            file: ''
        });
        db.kumpul.push({
            id: 'p1',
            t: 't1',
            s: 's1',
            teks: 'a',
            link: '',
            file: '',
            waktu: new Date().toISOString(),
            st: 'sudah dinilai',
            nilai: 90,
            fb: ''
        });
        save();
    });
    await masuk(page, 'guru', 'guru123');
    await page.goto('/tugas.html');
    const simpan = () => page.locator('#f').getByRole('button', { name: 'Simpan tugas' }).click();

    await page.locator('[data-e="t1"]').click();
    await page.locator('#mx').fill('50');
    await simpan();
    await expect(page.getByRole('alert')).toContainText('tidak boleh di bawah 90');
    await expect(page.locator('#mx')).toBeFocused();

    await page.locator('#mx').fill('90');
    await simpan();
    await expect(page.getByRole('status').filter({ hasText: 'Tugas disimpan' })).toBeVisible();
    expect(await page.evaluate(() => db.tugas[0].max)).toBe(90);
});

test('cadangan dengan nilai melebihi nilai maksimal tugas ditolak', async ({ page }) => {
    await masuk(page);
    await page.goto('/data.html');
    const cadangan = JSON.parse(await page.locator('#js').inputValue());
    cadangan.users.push(
        { id: 'g1', n: 'Guru', u: 'guru', p: 'guru123', r: 'guru' },
        { id: 's1', n: 'Siswa', u: 'siswa', p: 'siswa123', r: 'siswa' }
    );
    cadangan.classes.push({ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: ['s1'] });
    cadangan.tugas.push({ id: 't1', k: 'k1', judul: 'Latihan', tenggat: new Date().toISOString(), max: 50 });
    cadangan.kumpul.push({
        id: 'p1',
        t: 't1',
        s: 's1',
        waktu: new Date().toISOString(),
        st: 'sudah dinilai',
        nilai: 90
    });
    await page.locator('#js').fill(JSON.stringify(cadangan));
    await page.locator('#sv').click();
    await expect(page.getByRole('alert')).toContainText('kumpul[0].nilai');
});
