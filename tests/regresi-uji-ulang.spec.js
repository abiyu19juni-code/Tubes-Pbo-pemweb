// Regresi temuan uji ulang skenario: mapel/wali ganda, laporan + kuis, notifikasi nilai, unggahan, tautan, presensi.
const { test, expect } = require('@playwright/test');

const set = { tahun: '2026/2027', sem: 'Ganjil' };
const waktu = new Date('2026-11-02T01:00:00Z').toISOString();
const akun = (id, n, r, extra = {}) => ({ id, n, r, u: id, p: 'sandi123', ...extra });
const guru = [akun('g1', 'Bu Sari', 'guru'), akun('g2', 'Pak Budi', 'guru')];
const siswa = [akun('s1', 'Dina', 'siswa'), akun('s2', 'Raka', 'siswa')];
const mapel = (id, pelajaran, pengampu, members = ['s1']) => ({
    id,
    nama: 'XI A',
    mapel: pelajaran,
    guru: pengampu,
    members,
    rombel: 'r1',
    ...set,
    kkm: 75
});
const isi = async (page, data) => {
    await page.goto('/index.html');
    await page.evaluate(
        ([data, set]) => {
            db.set = set;
            for (const [key, entries] of Object.entries(data)) db[key].push(...entries);
            save();
        },
        [data, set]
    );
};
const masuk = async (page, username, password = username === 'admin' ? 'admin123' : 'sandi123') => {
    await page.goto('/index.html');
    await page.locator('#u').fill(username);
    await page.locator('#p').fill(password);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html/);
};
const dbTersimpan = page => page.evaluate(() => JSON.parse(localStorage.lms_db_v2));
const rombelR1 = { id: 'r1', nama: 'XI A', tingkat: 'XI', wali: 'g1', members: ['s1', 's2'], tahun: set.tahun };

test('mata pelajaran yang sama untuk kelas dan semester yang sama ditolak', async ({ page }) => {
    await isi(page, { users: [...guru, ...siswa], rombel: [rombelR1], classes: [mapel('k1', 'Matematika', 'g1')] });
    await masuk(page, 'admin');
    await page.goto('/kelas.html');
    await page.locator('[data-buka="f"]').click();
    await page.locator('#nama').fill('xi a');
    await page.locator('#mapel').fill(' matematika ');
    await page.locator('#th').fill(set.tahun);
    await page.locator('#sm').selectOption(set.sem);
    await page.locator('#kk').fill('75');
    await page.locator('#gr').selectOption('g2');
    await page.locator('#f button:not([type=button])').first().click();
    await expect(page.getByRole('alert').last()).toContainText('sudah ada');
    expect((await dbTersimpan(page)).classes.filter(k => k.mapel.toLowerCase() === 'matematika')).toHaveLength(1);
});

test('satu guru tidak bisa menjadi wali dua kelas pada tahun yang sama', async ({ page }) => {
    await isi(page, { users: [...guru, ...siswa], rombel: [rombelR1] });
    await masuk(page, 'admin');
    await page.goto('/rombel.html');
    await page.locator('#tb').click();
    await page.locator('#nama').fill('XI B');
    await page.locator('#tk').selectOption({ index: 1 });
    await page.locator('#wl').selectOption('g1');
    await page.locator('#f button:not([type=button])').first().click();
    await expect(page.getByRole('alert').last()).toContainText('wali satu kelas');
    expect((await dbTersimpan(page)).rombel).toHaveLength(1);
});

test('laporan per kelas menghitung nilai akhir dari tugas dan kuis', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'Matematika', 'g1')],
        tugas: [{ id: 't1', k: 'k1', judul: 'Tugas 1', tenggat: waktu, max: 100 }],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'sudah dinilai', nilai: 80 }],
        kuis: [
            {
                id: 'q1',
                k: 'k1',
                judul: 'Kuis 1',
                buka: waktu,
                tutup: waktu,
                durasi: 30,
                soal: [{ q: '1+1', o: ['1', '2', '3', '4'], a: 1 }]
            }
        ],
        kuisJ: [{ id: 'j1', q: 'q1', s: 's1', jawab: [0], skor: 60, mulai: waktu, selesai: waktu }]
    });
    await masuk(page, 'g1');
    await page.goto('/laporan.html');
    await expect(page.locator('#lh')).toContainText('Rata-rata kuis');
    // 60% x 80 + 40% x 60 = 72
    await expect(page.locator('#rows tr').filter({ hasText: 'Dina' })).toContainText('72');
});

test('notifikasi nilai menyebut nilai maksimal tugas', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'Matematika', 'g1')],
        tugas: [{ id: 't1', k: 'k1', judul: 'Esai', tenggat: waktu, max: 50 }],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'terkumpul', teks: 'jawaban' }]
    });
    await masuk(page, 'g1');
    await page.goto('/penilaian.html');
    await page.locator('#ts').selectOption('t1');
    await page.locator('[data-n]').first().fill('40');
    await page.locator('[data-s]').first().click();
    await expect(page.getByRole('status').last()).toContainText('disimpan');
    const notif = (await dbTersimpan(page)).notif.find(n => n.to === 's1');
    expect(notif.pesan).toContain('40/50');
});

test('berkas yang tidak diizinkan langsung dibuang dari area unggah', async ({ page }) => {
    await isi(page, { users: [...guru, ...siswa], classes: [mapel('k1', 'Matematika', 'g1')] });
    await masuk(page, 'g1');
    await page.goto('/materi.html');
    await page
        .locator('#fl')
        .setInputFiles({ name: 'virus.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
    await expect(page.getByRole('alert').last()).toContainText('tidak bisa dipakai');
    expect(await page.locator('#fl').evaluate(i => i.files.length)).toBe(0);
    await expect(page.locator('#fl')).toHaveAttribute('data-kolom-salah');
});

test('presensi menaruh jadwal hari ini paling atas', async ({ page }) => {
    const hariIni = new Date().getDay();
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'Matematika', 'g1'), mapel('k2', 'Biologi', 'g1')],
        jadwal: [
            { id: 'j1', k: 'k1', r: 'r1', hari: (hariIni + 1) % 7, mulai: '07:00', selesai: '08:00' },
            { id: 'j2', k: 'k2', r: 'r1', hari: hariIni, mulai: '10:00', selesai: '11:00' }
        ]
    });
    await masuk(page, 'g1');
    await page.goto('/presensi.html');
    const pertama = page.locator('#pjl button').first();
    await expect(pertama).toContainText('Biologi');
    await expect(pertama).toContainText('hari ini');
});

test('tautan di teks menjadi link aman dan alamat tanpa skema dilengkapi https', async ({ page }) => {
    await isi(page, { users: guru });
    await masuk(page, 'g1');
    const hasil = await page.evaluate(() => {
        const wadah = document.createElement('div');
        wadah.innerHTML = '<p data-teks="isi" data-tautan></p>';
        const p = isi(wadah, { isi: 'Lihat https://contoh.id/a?b=1. Jangan javascript:alert(1) <b>x</b>' }).firstChild;
        return {
            href: [...p.querySelectorAll('a')].map(a => a.getAttribute('href')),
            teks: p.textContent,
            tebal: p.querySelector('b') != null,
            lengkap: ['  www.contoh.id ', 'http://a.id', 'ftp://x', ''].map(lengkapiTautan)
        };
    });
    expect(hasil.href).toEqual(['https://contoh.id/a?b=1']);
    expect(hasil.teks).toContain('<b>x</b>');
    expect(hasil.tebal).toBe(false);
    expect(hasil.lengkap).toEqual(['https://www.contoh.id', 'http://a.id', 'ftp://x', '']);
});

test('form ubah tugas dan kumpul ulang tetap menampilkan berkas yang sudah tersimpan', async ({ page, context }) => {
    const besok = new Date(Date.now() + 864e5).toISOString();
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'Matematika', 'g1')],
        tugas: [{ id: 't1', k: 'k1', judul: 'Esai', desk: 'Tulis esai', tenggat: besok, max: 100, file: 'soal.pdf' }],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'terkumpul', file: 'jawaban.pdf' }]
    });
    await masuk(page, 'g1');
    await page.goto('/tugas.html');
    await page.locator('[data-e="t1"]').click();
    // reset form saat modal dibuka tidak boleh menghapus nama lampiran yang tersimpan
    await page.waitForTimeout(50);
    await expect(page.locator('#tz span')).toHaveText('soal.pdf');

    const tabSiswa = await context.newPage();
    await masuk(tabSiswa, 's1');
    await tabSiswa.goto('/tugas.html');
    await tabSiswa.locator('[data-u="t1"]').click();
    await tabSiswa.waitForTimeout(50);
    await expect(tabSiswa.locator('#dz span')).toHaveText('Berkas sebelumnya: jawaban.pdf');
});
