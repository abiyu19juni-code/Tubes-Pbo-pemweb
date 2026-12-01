// Tampilan HP: di lebar 320–414px tidak ada halaman yang bisa digeser ke samping,
// dan tombol di bilah atas tidak terjepit di bawah 24px (WCAG 2.2 SC 2.5.8).
const { test, expect } = require('@playwright/test');

const set = (() => {
    const n = new Date(),
        y = n.getFullYear();
    return n.getMonth() >= 6 ? { tahun: `${y}/${y + 1}`, sem: 'Ganjil' } : { tahun: `${y - 1}/${y}`, sem: 'Genap' };
})();
const besok = new Date(Date.now() + 864e5).toISOString();
const data = {
    users: [
        { id: 'a1', u: 'admin', p: 'admin123', n: 'Admin Sekolah', r: 'admin' },
        { id: 'g1', u: 'guru1', p: 'guru123', n: 'Bu Sari Wulandari', r: 'guru' },
        { id: 's1', u: 'siswa1', p: 'siswa123', n: 'Andi Pratama', r: 'siswa' },
        { id: 'o1', u: 'ortu1', p: 'ortu1234', n: 'Bu Rina', r: 'ortu', anak: ['s1'], hub: 'ibu' }
    ],
    rombel: [{ id: 'r1', nama: 'XI IPA 1', tingkat: 11, wali: 'g1', members: ['s1'], tahun: set.tahun }],
    classes: [{ id: 'k1', nama: 'XI IPA 1', mapel: 'Matematika', guru: 'g1', members: ['s1'], rombel: 'r1', ...set }],
    tugas: [
        {
            id: 't1',
            k: 'k1',
            judul: 'Latihan Limit Fungsi Aljabar',
            desk: 'Soal 1-10',
            tenggat: besok,
            max: 100,
            file: ''
        }
    ],
    materi: [],
    kumpul: [],
    forum: [
        { id: 'f1', k: 'k1', dari: 'g1', judul: 'Selamat datang', isi: 'Halo', tipe: 'diskusi', t: besok, balas: [] }
    ],
    notif: [],
    pengumuman: [],
    kuis: [],
    kuisJ: [],
    presensi: [],
    jadwal: [{ id: 'j1', r: 'r1', hari: 1, mulai: '07:00', selesai: '08:30', k: 'k1' }],
    catatan: [],
    set
};
const halaman = {
    admin: ['dashboard', 'pengguna', 'rombel', 'kelas', 'jadwal', 'laporan', 'data', 'forum', 'rapor', 'profil'],
    guru: ['dashboard', 'kelas', 'materi', 'tugas', 'penilaian', 'kuis', 'presensi', 'forum', 'rapor'],
    siswa: ['dashboard', 'kelas', 'tugas', 'kuis', 'presensi', 'jadwal', 'rapor', 'riwayat', 'notifikasi'],
    ortu: ['dashboard', 'presensi', 'jadwal', 'rapor', 'riwayat']
};
const akun = { admin: 'admin123', guru1: 'guru123', siswa1: 'siswa123', ortu1: 'ortu1234' };

test.skip(({ isMobile }) => isMobile, 'lebar layar diatur sendiri di tes ini');

for (const [peran, daftar] of Object.entries(halaman)) {
    test(`halaman ${peran} rapi di layar HP`, async ({ page }) => {
        const u = peran === 'admin' ? 'admin' : peran + '1';
        await page.goto('/index.html');
        await page.evaluate(d => localStorage.setItem('lms_db_v2', JSON.stringify(d)), data);
        await page.goto('/index.html');
        await page.locator('#u').fill(u);
        await page.locator('#p').fill(akun[u]);
        await page.locator('#go').click();
        await expect(page).toHaveURL(/dashboard/);
        for (const lebar of [320, 375, 414]) {
            await page.setViewportSize({ width: lebar, height: 800 });
            for (const h of daftar) {
                await page.goto(`/${h}.html`);
                const r = await page.evaluate(() => ({
                    geser: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                    jepit: [...document.querySelectorAll('.top button, .top a')]
                        .filter(e => e.offsetWidth > 0 && e.offsetWidth < 24)
                        .map(e => e.id || e.className)
                }));
                expect(r.geser, `${h} di ${lebar}px bisa digeser ke samping`).toBeLessThanOrEqual(1);
                expect(r.jepit, `${h} di ${lebar}px: tombol bilah atas terjepit`).toEqual([]);
            }
        }
    });
}
