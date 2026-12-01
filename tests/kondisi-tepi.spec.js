// Kondisi tepi yang aturannya sudah diputuskan sebelum backend dibuat:
// 1) status terlambat tetap sejak dikumpulkan, 2) ganti guru pengampu tidak boleh bentrok jadwal,
// 3) hapus akun membersihkan presensi tetapi menyimpan postingan dengan nama "Akun dihapus",
// 4) guru tanpa jadwal diberi arahan di Presensi, 5) wali kelas tahun lalu tidak bisa diubah perannya.
const { test, expect } = require('@playwright/test');

const semester = () => {
    const n = new Date(),
        y = n.getFullYear();
    return n.getMonth() >= 6 ? { tahun: `${y}/${y + 1}`, sem: 'Ganjil' } : { tahun: `${y - 1}/${y}`, sem: 'Genap' };
};
const jam = 3600e3;
const iso = ms => new Date(Date.now() + ms).toISOString();

// data awal yang ditulis langsung ke db lalu disimpan, sama seperti tes regresi lain
const siapkan = async (page, isi) => {
    await page.goto('/index.html');
    await page.evaluate(
        ([isi, set]) => {
            Object.assign(db, { set });
            for (const [k, v] of Object.entries(isi)) db[k].push(...v);
            save();
        },
        [isi, semester()]
    );
};
const masuk = async (page, username, password) => {
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/index.html');
    await page.locator('#u').fill(username);
    await page.locator('#p').fill(password);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html/);
};
const guru = (id, n, u) => ({ id, n, u, p: 'guru123', r: 'guru' });
const siswa = (id, n, u) => ({ id, n, u, p: 'siswa123', r: 'siswa' });

test.skip(({ isMobile }) => isMobile, 'aturan data, cukup diuji di desktop');

test('status terlambat ditetapkan saat dikumpulkan dan tidak berubah', async ({ page }) => {
    const set = semester();
    await siapkan(page, {
        users: [guru('g1', 'Bu Sari', 'sari'), siswa('s1', 'Andi', 'andi'), siswa('s2', 'Bela', 'bela')],
        classes: [{ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: ['s1', 's2'], ...set }],
        // tenggat dimajukan setelah jawaban masuk: Andi dulu tepat waktu, Bela dulu terlambat
        tugas: [{ id: 't1', k: 'k1', judul: 'Latihan', desk: 'x', tenggat: iso(-3 * jam), max: 100, file: '' }],
        kumpul: [
            { id: 'p1', t: 't1', s: 's1', waktu: iso(-jam), terlambat: false, st: 'sudah dinilai', nilai: 80, fb: '' },
            {
                id: 'p2',
                t: 't1',
                s: 's2',
                waktu: iso(-5 * jam),
                terlambat: true,
                st: 'sudah dinilai',
                nilai: 70,
                fb: ''
            }
        ]
    });
    await masuk(page, 'sari', 'guru123');
    await page.goto('/penilaian.html');
    const baris = nama => page.locator('#rows tr', { hasText: nama });
    await expect(baris('Andi')).not.toContainText('terlambat');
    await expect(baris('Bela')).toContainText('terlambat');
});

test('jawaban baru mencatat kolom terlambat', async ({ page }) => {
    const set = semester();
    await siapkan(page, {
        users: [guru('g1', 'Bu Sari', 'sari'), siswa('s1', 'Andi', 'andi')],
        classes: [{ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: ['s1'], ...set }],
        tugas: [{ id: 't1', k: 'k1', judul: 'Latihan', desk: 'x', tenggat: iso(24 * jam), max: 100, file: '' }]
    });
    await masuk(page, 'andi', 'siswa123');
    await page.goto('/tugas.html');
    await page.locator('[data-u="t1"]').click();
    await page.locator('#jt').fill('Jawaban saya');
    await page.locator('#uf button[type=submit]').click();
    await expect(page.getByRole('status').filter({ hasText: 'berhasil dikumpulkan' })).toBeVisible();
    expect(await page.evaluate(() => db.kumpul[0].terlambat)).toBe(false);
});

test('mengganti guru pengampu ditolak bila jadwalnya bentrok', async ({ page }) => {
    const set = semester();
    await siapkan(page, {
        users: [guru('g1', 'Bu Sari', 'sari'), guru('g2', 'Pak Budi', 'budi'), guru('g3', 'Bu Ani', 'ani')],
        rombel: [
            { id: 'r1', nama: 'XI A', tingkat: 'XI', wali: '', members: [], tahun: set.tahun },
            { id: 'r2', nama: 'XI B', tingkat: 'XI', wali: '', members: [], tahun: set.tahun }
        ],
        classes: [
            { id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: [], rombel: 'r1', ...set },
            { id: 'k2', nama: 'XI B', mapel: 'Fisika', guru: 'g2', members: [], rombel: 'r2', ...set }
        ],
        jadwal: [
            { id: 'j1', r: 'r1', hari: 1, mulai: '07:00', selesai: '08:00', k: 'k1' },
            { id: 'j2', r: 'r2', hari: 1, mulai: '07:30', selesai: '08:30', k: 'k2' }
        ]
    });
    await masuk(page, 'admin', 'admin123');
    await page.goto('/kelas.html');
    const simpanDenganGuru = async nama => {
        await page.locator('[data-e="k2"]').click();
        await page.locator('#gr').selectOption({ label: nama });
        await page.locator('#f button:not([type=button])').first().click();
    };
    await simpanDenganGuru('Bu Sari');
    await expect(page.getByRole('alert')).toContainText(
        'Bu Sari sudah mengajar Matematika di XI A pada Senin 07:00–08:00'
    );
    expect(await page.evaluate(() => db.classes.find(k => k.id === 'k2').guru)).toBe('g2');

    await page.goto('/kelas.html');
    await simpanDenganGuru('Bu Ani');
    await expect(page.getByRole('status').filter({ hasText: 'disimpan' })).toBeVisible();
    expect(await page.evaluate(() => db.classes.find(k => k.id === 'k2').guru)).toBe('g3');
});

test('hapus akun membersihkan presensi dan menandai postingannya sebagai akun dihapus', async ({ page }) => {
    const set = semester();
    await siapkan(page, {
        users: [guru('g1', 'Bu Sari', 'sari'), siswa('s1', 'Andi', 'andi'), siswa('s2', 'Bela', 'bela')],
        classes: [{ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: ['s1', 's2'], ...set }],
        presensi: [
            {
                id: 'ps1',
                k: 'k1',
                tgl: '2026-01-05',
                topik: 'Bab 1',
                data: { s1: 'H', s2: 'A' },
                ket: { s2: 'tanpa kabar' }
            }
        ],
        forum: [
            {
                id: 'f1',
                k: 'k1',
                dari: 's2',
                tipe: 'diskusi',
                judul: 'Pertanyaan soal 3',
                isi: 'Kenapa hasilnya negatif?',
                t: iso(-jam),
                balas: [{ dari: 'g1', isi: 'Karena limit dari kiri.', t: iso(-jam / 2) }]
            }
        ]
    });
    await masuk(page, 'admin', 'admin123');
    await page.goto('/pengguna.html');
    await page.locator('[data-d="s2"]').click();
    await expect(page.getByRole('alertdialog')).toContainText('Akun dihapus');
    await page.locator('.qo [data-v="1"]').click();
    await expect(page.getByRole('status').filter({ hasText: 'dihapus' })).toBeVisible();
    const presensi = await page.evaluate(() => db.presensi[0]);
    expect(presensi.data).toEqual({ s1: 'H' });
    expect(presensi.ket).toEqual({});

    await masuk(page, 'sari', 'guru123');
    await page.goto('/forum.html');
    const post = page.locator('.post', { hasText: 'Pertanyaan soal 3' });
    await expect(post).toContainText('Akun dihapus');
    await expect(post).toContainText('Karena limit dari kiri.');
});

test('guru tanpa jadwal diarahkan untuk meminta jadwal ke admin', async ({ page }) => {
    const set = semester();
    await siapkan(page, {
        users: [guru('g1', 'Bu Sari', 'sari')],
        classes: [{ id: 'k1', nama: 'XI A', mapel: 'Matematika', guru: 'g1', members: [], ...set }]
    });
    await masuk(page, 'sari', 'guru123');
    await page.goto('/presensi.html');
    await expect(page.locator('#isi')).toContainText('minta admin menambahkan jadwal Anda di menu Jadwal Pelajaran');
});

test('peran guru yang pernah menjadi wali kelas tahun lalu terkunci', async ({ page }) => {
    await siapkan(page, {
        users: [guru('g1', 'Bu Sari', 'sari')],
        rombel: [{ id: 'r0', nama: 'X IPA 1', tingkat: 'X', wali: 'g1', members: [], tahun: '2020/2021' }]
    });
    await masuk(page, 'admin', 'admin123');
    await page.goto('/pengguna.html');
    await page.locator('[data-e="g1"]').click();
    await expect(page.locator('#r')).toBeDisabled();
    await expect(page.locator('#rp')).toContainText('wali kelas X IPA 1 (2020/2021)');
});
