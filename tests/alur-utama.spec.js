// Alur utama empat peran lewat antarmuka, dimulai dari data kosong (hanya admin bawaan):
// admin menyiapkan akun/kelas/jadwal -> guru membuat tugas, materi, kuis, presensi -> siswa mengumpulkan & mengerjakan kuis
// -> guru menilai -> orang tua menerima notifikasi. Termasuk validasi input yang salah dan uji XSS pada nama.
const { test, expect } = require('@playwright/test');

const XSS = '<img src=x onerror="window.__xss=1">';
const jam = 3600e3;
// nilai untuk <input type="datetime-local"> relatif dari sekarang
const waktuLokal = ms => {
    const d = new Date(Date.now() + ms),
        p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const simpan = page =>
    page.locator('form.show button:not([type=button]), #f button:not([type=button])').first().click();
// pesan toast terbaru; toast lama dibuang dulu agar tidak terbaca pesan sebelumnya
const pesan = async (page, aksi) => {
    await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
    await aksi();
    const toast = page.locator('.toast span').last();
    await expect(toast).toBeVisible();
    return (await toast.innerText()).trim();
};
const masuk = async (page, u, p) => {
    await page.goto('/index.html');
    await page.locator('#u').fill(u);
    await page.locator('#p').fill(p);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html/, { timeout: 10_000 });
};

test.describe.configure({ mode: 'serial' });
test.skip(
    ({ isMobile }) => isMobile,
    'alur panjang cukup diuji sekali di desktop; tampilan HP diuji di responsif.spec.js'
);

test('alur lengkap admin → guru → siswa → orang tua', async ({ browser }) => {
    test.setTimeout(180_000);
    const ctx = await browser.newContext();
    const errorJs = [];
    const buka = async () => {
        const p = await ctx.newPage();
        p.on('pageerror', e => errorJs.push(e.message));
        return p;
    };

    // ---------- Admin ----------
    const admin = await buka();
    await test.step('admin menyiapkan akun', async () => {
        await masuk(admin, 'admin', 'admin123');
        const tambah = async (n, u, p, r, anak = []) => {
            await admin.goto('/pengguna.html');
            await admin.locator('#tb').click();
            await admin.locator('#n').fill(n);
            await admin.locator('#u').fill(u);
            await admin.locator('#p').fill(p);
            await admin.locator('#r').selectOption(r);
            for (const a of anak) await admin.locator(`#anl label:has-text("${a}") input`).check();
            if (anak.length) await admin.locator('#hb').selectOption('ibu');
            return pesan(admin, () => simpan(admin));
        };
        expect(await tambah('Bu Sari', 'sari', 'guru1234', 'guru')).toContain('Akun dibuat');
        expect(await tambah('Andi ' + XSS, 'andi', 'siswa123', 'siswa')).toContain('Akun dibuat');
        expect(await tambah('Bela', 'bela', 'siswa123', 'siswa')).toContain('Akun dibuat');
        expect(await tambah('X', 'x y', 'abcdef12', 'siswa')).toMatch(/spasi/);
        expect(await tambah('Andi 2', 'ANDI', 'abcdef12', 'siswa')).toMatch(/sudah dipakai/);
        expect(await tambah('Ortu', 'ortux', 'abcdef12', 'ortu')).toMatch(/minimal satu siswa/);
        expect(await tambah('Bu Rina', 'rina', 'ortu1234', 'ortu', ['Bela', 'andi'])).toContain('Akun dibuat');
    });

    await test.step('admin membuat kelas, mata pelajaran, dan jadwal', async () => {
        await admin.goto('/rombel.html');
        await admin.locator('#tb').click();
        await admin.locator('#nama').fill('XI IPA 1');
        await admin.locator('#tk').selectOption({ index: 1 });
        await admin.locator('#wl').selectOption({ label: 'Bu Sari' });
        for (const c of await admin.locator('#swl input[type=checkbox]').all()) await c.check();
        expect(await pesan(admin, () => simpan(admin))).toContain('2 siswa');

        await admin.goto('/kelas.html');
        await admin.locator('[data-buka="f"]').click();
        await admin.locator('#mapel').fill('Matematika');
        // label opsi kelas memuat keterangan tambahan, jadi dicari yang mengandung nama kelasnya
        const opsiKelas = await admin.locator('#rb option').allInnerTexts();
        await admin.locator('#rb').selectOption({ label: opsiKelas.find(x => x.includes('XI IPA 1')) });
        await admin.locator('#gr').selectOption({ label: 'Bu Sari' });
        if (!(await admin.locator('#nama').inputValue())) await admin.locator('#nama').fill('XI IPA 1');
        expect(await pesan(admin, () => simpan(admin))).toContain('otomatis terdaftar');

        await admin.goto('/jadwal.html');
        const isiJadwal = async (mulai, selesai) => {
            await admin.locator('#hr').selectOption('1');
            await admin.locator('#jm').fill(mulai);
            await admin.locator('#sl').fill(selesai);
            await admin.locator('#kk').selectOption({ index: 1 });
            return pesan(admin, () => simpan(admin));
        };
        await admin.locator('#tb').click();
        expect(await isiJadwal('07:00', '08:30')).toContain('Jadwal disimpan');
        await admin.locator('#tb').click();
        expect(await isiJadwal('08:00', '09:00')).toMatch(/Bentrok/);
        expect(await isiJadwal('10:00', '09:00')).toMatch(/setelah jam mulai/);
    });

    // ---------- Guru ----------
    const guru = await buka();
    await test.step('guru membuat tugas, materi, kuis, dan presensi', async () => {
        await masuk(guru, 'sari', 'guru1234');
        await guru.goto('/pengguna.html');
        await expect(guru).not.toHaveURL(/pengguna/);

        await guru.goto('/tugas.html');
        await guru.locator('[data-buka="f"]').click();
        await guru.locator('#j').fill('Latihan 1');
        await guru.locator('#ds').fill('Kerjakan soal 1-5');
        await guru.locator('#tg').fill(waktuLokal(-jam));
        expect(await pesan(guru, () => simpan(guru))).toMatch(/Tenggat harus/);
        await guru.locator('#tg').fill(waktuLokal(24 * jam));
        expect(await pesan(guru, () => simpan(guru))).toContain('Tugas disimpan');

        await guru.goto('/materi.html');
        await guru.locator('[data-buka="f"]').click();
        await guru.locator('#j').fill('Video Bab 1');
        await guru.locator('#jn').selectOption('tautan');
        await guru.locator('#ur').fill('javascript:alert(1)');
        expect(await pesan(guru, () => simpan(guru))).toMatch(/http/);
        await guru.locator('#ur').fill('https://example.com/video');
        expect(await pesan(guru, () => simpan(guru))).toContain('Materi ditambahkan');

        await guru.goto('/kuis.html');
        await guru.locator('#tb').click();
        await guru.locator('#j').fill('Kuis Bab 1');
        await guru.locator('#bk').fill(waktuLokal(-jam));
        await guru.locator('#tt').fill(waktuLokal(48 * jam));
        await guru.locator('#dr').fill('10');
        const soal = guru.locator('#f fieldset.soal').first();
        await soal.locator('[data-q]').fill('1 + 1 = ?');
        for (let i = 0; i < 4; i++)
            await soal
                .locator('[data-o]')
                .nth(i)
                .fill(String(i + 1));
        await soal.locator('input[type=radio]').nth(1).check();
        expect(await pesan(guru, () => simpan(guru))).toContain('Kuis disimpan');

        await guru.goto('/presensi.html');
        await guru.getByRole('button', { name: /Matematika.*XI IPA 1.*Senin/i }).click();
        await guru.locator('#tp').fill('Bab 1');
        await guru.locator('#pf input[type=radio][value="A"]').first().check();
        await guru.locator('#pf input[type=radio][value="H"]').nth(1).check();
        expect(await pesan(guru, () => guru.locator('#pf button:not([type=button])').first().click())).toMatch(
            /alpa 1/
        );
    });

    // ---------- Siswa ----------
    const siswa = await buka();
    await test.step('siswa mengumpulkan tugas dan mengerjakan kuis', async () => {
        await masuk(siswa, 'andi', 'siswa123');
        expect(await siswa.evaluate(() => !!window.__xss)).toBe(false);

        await siswa.goto('/tugas.html');
        await siswa.locator('[data-u]').first().click();
        const kirim = () => siswa.locator('#uf button[type=submit]').click();
        expect(await pesan(siswa, kirim)).toMatch(/minimal salah satu/);
        await siswa.locator('#jl').fill('ftp://x');
        expect(await pesan(siswa, kirim)).toMatch(/http/);
        await siswa.locator('#jl').fill('');
        // berkas terlarang langsung ditolak saat dipilih, sebelum dikirim
        const pilihVirus = () =>
            siswa
                .locator('#fl')
                .setInputFiles({ name: 'virus.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
        expect(await pesan(siswa, pilihVirus)).toMatch(/tidak bisa dipakai/);
        await siswa
            .locator('#fl')
            .setInputFiles({ name: 'jawaban.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
        await siswa.locator('#jt').fill('Jawaban saya');
        expect(await pesan(siswa, kirim)).toContain('berhasil dikumpulkan');

        await siswa.locator('[data-kq]').first().click();
        await siswa.locator('.qo [data-v]:not([data-v=""])').click();
        await siswa.locator('input[type=radio]:visible').nth(1).check();
        await siswa.locator('button:visible:has-text("Kumpulkan")').last().click();
        expect(await pesan(siswa, () => siswa.locator('.qo [data-v]:not([data-v=""])').click())).toMatch(
            /Skor Anda: 100/
        );
    });

    // ---------- Guru menilai ----------
    await test.step('guru menilai jawaban', async () => {
        await guru.goto('/penilaian.html');
        const nilai = guru.locator('[data-n]').first();
        // nilai di luar batas tidak dipotong diam-diam, tetapi ditandai salah
        await nilai.fill('150');
        await expect(nilai).toHaveValue('150');
        await expect(nilai).toHaveAttribute('data-kolom-salah');
        await nilai.fill('85');
        await guru.locator('[data-f]').first().fill('Bagus, lanjutkan');
        expect(await pesan(guru, () => guru.locator('[data-s]').first().click())).toContain('disimpan');
    });

    // ---------- Orang tua & siswa melihat hasil ----------
    await test.step('orang tua menerima notifikasi alpa dan nilai', async () => {
        const ortu = await buka();
        await masuk(ortu, 'rina', 'ortu1234');
        await ortu.goto('/notifikasi.html');
        await expect(ortu.locator('#nl')).toContainText('alpa');
        await expect(ortu.locator('#nl')).toContainText('85');
        await ortu.locator('#nl [data-nb]:has-text("alpa")').first().click();
        await expect(ortu).toHaveURL(/presensi/);
        await expect(ortu.locator('#ak option:checked')).toContainText('Andi');
    });

    await test.step('siswa melihat nilai lalu keluar', async () => {
        await siswa.goto('/riwayat.html');
        await expect(siswa.locator('main')).toContainText('85');
        await expect(siswa.locator('main')).toContainText('Bagus');
        await siswa.locator('#out').click();
        await expect(siswa).toHaveURL(/index/);
        await siswa.goto('/tugas.html');
        await expect(siswa).toHaveURL(/index/);
    });

    await test.step('admin bisa menyimpan ulang cadangan dari alur lengkap', async () => {
        await admin.goto('/data.html');
        await expect(admin.locator('#js')).toHaveValue(/"skor": 100/);
        expect(await pesan(admin, () => admin.locator('#sv').click())).toContain('Data disimpan');
    });

    expect(errorJs, 'tidak boleh ada error JavaScript').toEqual([]);
    await ctx.close();
});
