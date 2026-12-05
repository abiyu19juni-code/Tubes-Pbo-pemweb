// Matriks hak akses: tiap peran x tiap halaman, pada data kosong (akun saja) dan data berisi.
// Halaman yang boleh: tampil tanpa error JS/console, tanpa sisa elemen atau menu peran lain, dan tiap tombol modal bisa dibuka.
// Halaman yang tidak boleh: dialihkan ke Beranda.
const { test, expect } = require('@playwright/test');

const set = (() => {
    const n = new Date(),
        y = n.getFullYear();
    return n.getMonth() >= 6 ? { tahun: `${y}/${y + 1}`, sem: 'Ganjil' } : { tahun: `${y - 1}/${y}`, sem: 'Genap' };
})();
const iso = ms => new Date(Date.now() + ms).toISOString();
const akun = [
    { id: 'a1', u: 'admin', p: 'admin123', n: 'Admin Sekolah', r: 'admin' },
    { id: 'g1', u: 'guru1', p: 'guru123', n: 'Bu Sari', r: 'guru' },
    { id: 's1', u: 'siswa1', p: 'siswa123', n: 'Andi', r: 'siswa' },
    { id: 's2', u: 'siswa2', p: 'siswa123', n: 'Bela', r: 'siswa' },
    { id: 'o1', u: 'ortu1', p: 'ortu1234', n: 'Bu Rina', r: 'ortu', anak: ['s1', 's2'], hub: 'ibu' }
];
const kosong = { users: akun, set };
const berisi = {
    users: akun,
    set,
    rombel: [{ id: 'r1', nama: 'XI IPA 1', tingkat: 11, wali: 'g1', members: ['s1', 's2'], tahun: set.tahun }],
    classes: [
        { id: 'k1', nama: 'XI IPA 1', mapel: 'Matematika', guru: 'g1', members: ['s1', 's2'], rombel: 'r1', ...set },
        // mata pelajaran semester lalu: tidak tampil di semester aktif, tetapi tidak boleh membuat halaman rusak
        { id: 'k0', nama: 'X IPA 1', mapel: 'Fisika', guru: 'g1', members: ['s1'], tahun: '2000/2001', sem: 'Ganjil' }
    ],
    jadwal: [{ id: 'j1', r: 'r1', hari: 1, mulai: '07:00', selesai: '08:30', k: 'k1' }],
    materi: [{ id: 'm1', k: 'k1', done: ['s1'], judul: 'Video limit', jenis: 'tautan', src: 'https://example.com' }],
    tugas: [
        { id: 't1', k: 'k1', judul: 'Tugas aktif', desk: 'Soal', tenggat: iso(864e5), max: 100, file: '' },
        { id: 't2', k: 'k1', judul: 'Tugas lewat', desk: 'Soal', tenggat: iso(-864e5), max: 100, file: '' }
    ],
    kumpul: [
        {
            id: 'c1',
            t: 't2',
            s: 's1',
            file: '',
            teks: 'jawaban',
            link: '',
            waktu: iso(-2 * 864e5),
            terlambat: false,
            st: 'terkumpul',
            nilai: 80,
            fb: 'Bagus'
        }
    ],
    kuis: [
        {
            id: 'q1',
            k: 'k1',
            judul: 'Kuis limit',
            buka: iso(-3600e3).slice(0, 16),
            tutup: iso(864e5).slice(0, 16),
            durasi: 10,
            acak: false,
            soal: [{ q: '1+1?', o: ['1', '2', '3', '4'], a: 1 }]
        }
    ],
    kuisJ: [],
    presensi: [],
    forum: [
        { id: 'f1', k: 'k1', dari: 'g1', judul: 'Halo', isi: 'Selamat datang', tipe: 'diskusi', t: iso(0), balas: [] }
    ],
    pengumuman: [{ id: 'p1', dari: 'a1', judul: 'Libur', isi: 'Besok libur', untuk: 'semua', t: iso(0) }],
    notif: [{ id: 'n1', to: 's1', pesan: 'Tugas baru: Tugas aktif', ke: 'tugas', k: 'k1', baca: false, t: iso(0) }],
    catatan: []
};
// sama dengan MENU di assets/js/core/layout.js; ditulis ulang agar perubahan hak akses yang tidak sengaja ketahuan
const HALAMAN = {
    dashboard: 'siswa guru ortu admin',
    kelas: 'siswa guru admin',
    materi: 'siswa guru',
    forum: 'siswa guru ortu admin',
    tugas: 'siswa guru',
    penilaian: 'guru',
    riwayat: 'siswa ortu',
    laporan: 'guru ortu admin',
    pengguna: 'admin',
    data: 'admin',
    notifikasi: 'siswa guru ortu',
    profil: 'siswa guru ortu admin',
    rombel: 'admin',
    jadwal: 'siswa guru ortu admin',
    kuis: 'siswa guru',
    presensi: 'siswa guru ortu',
    rapor: 'siswa guru ortu admin'
};
const MASUK = {
    admin: ['admin', 'admin123'],
    guru: ['guru1', 'guru123'],
    siswa: ['siswa1', 'siswa123'],
    ortu: ['ortu1', 'ortu1234']
};

test.skip(({ isMobile }) => isMobile, 'aturan akses, cukup diuji di desktop');

for (const [kondisi, isi] of Object.entries({ kosong, berisi }))
    for (const [peran, [u, p]] of Object.entries(MASUK))
        test(`${peran} dengan data ${kondisi}: semua halaman sesuai hak akses`, async ({ page }) => {
            test.setTimeout(120_000);
            const err = [];
            page.on('pageerror', e => err.push(`${page.url()}: ${e.message}`));
            page.on('console', m => m.type() === 'error' && err.push(`${page.url()}: ${m.text()}`));
            await page.goto('/index.html');
            await page.evaluate(d => localStorage.setItem('lms_db_v2', JSON.stringify(d)), isi);
            await page.goto('/index.html');
            await page.locator('#u').fill(u);
            await page.locator('#p').fill(p);
            await page.locator('#go').click();
            await expect(page).toHaveURL(/dashboard\.html/);
            for (const [h, boleh] of Object.entries(HALAMAN)) {
                await page.goto(`/${h}.html`);
                if (!boleh.split(' ').includes(peran)) {
                    await expect(page, `${peran} tidak boleh membuka ${h}`).toHaveURL(/dashboard\.html/);
                    continue;
                }
                await expect(page, `${peran} boleh membuka ${h}`).toHaveURL(new RegExp(h + '\\.html'));
                await expect(page.locator('body')).not.toHaveClass(/memuat/);
                const sisa = await page.$$eval(
                    '[data-role]',
                    (es, r) => es.filter(e => !e.dataset.role.split(' ').includes(r)).length,
                    peran
                );
                expect(sisa, `${h}: elemen peran lain masih ada`).toBe(0);
                const menuLain = await page.$$eval(
                    '#sd nav a',
                    (as, [r, H]) =>
                        as
                            .map(a => a.getAttribute('href').replace('.html', ''))
                            .filter(k => !H[k].split(' ').includes(r)),
                    [peran, HALAMAN]
                );
                expect(menuLain, `${h}: menu yang tidak boleh masih tampil`).toEqual([]);
                // buka tiap modal yang tampil; muat ulang halaman sesudahnya agar modal berikutnya mulai bersih
                const n = await page.locator('[data-buka]:visible').count();
                for (let i = 0; i < n; i++) {
                    const b = page.locator('[data-buka]:visible').nth(i);
                    if (!(await b.isEnabled())) continue;
                    const id = await b.getAttribute('data-buka');
                    await b.click();
                    await expect(page.locator('#' + id), `${h}: modal #${id} tidak terbuka`).toBeVisible();
                    await page.goto(`/${h}.html`);
                }
            }
            expect(err, 'tidak boleh ada error').toEqual([]);
        });
