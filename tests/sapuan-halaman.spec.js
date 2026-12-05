// Sapuan semua halaman untuk semua peran (data lengkap, data kosong, dan setelah hapus):
// tidak boleh ada galat JavaScript, halaman meluber, teks undefined/NaN, tombol/kolom tanpa nama, atau id ganda.
const { test, expect } = require('@playwright/test');

const set = (() => {
    const n = new Date(),
        y = n.getFullYear();
    return n.getMonth() >= 6 ? { tahun: `${y}/${y + 1}`, sem: 'Ganjil' } : { tahun: `${y - 1}/${y}`, sem: 'Genap' };
})();
const iso = h => new Date(Date.now() + h * 864e5).toISOString();
const tgl = h => new Date(Date.now() + h * 864e5).toLocaleDateString('sv');
const hari = new Date().getDay();
const data = {
    users: [
        { id: 'a1', u: 'admin', p: 'admin123', n: 'Admin Sekolah', r: 'admin' },
        { id: 'g1', u: 'guru1', p: 'guru123', n: 'Bu Sari Wulandari', r: 'guru' },
        { id: 'g2', u: 'guru2', p: 'guru123', n: 'Pak Budi', r: 'guru' },
        { id: 's1', u: 'siswa1', p: 'siswa123', n: 'Andi Pratama', r: 'siswa' },
        { id: 's2', u: 'siswa2', p: 'siswa123', n: 'Bela Putri', r: 'siswa' },
        { id: 'o1', u: 'ortu1', p: 'ortu1234', n: 'Bu Rina', r: 'ortu', anak: ['s1', 's2'], hub: 'ibu' }
    ],
    rombel: [{ id: 'r1', nama: 'XI IPA 1', tingkat: 11, wali: 'g1', members: ['s1', 's2'], tahun: set.tahun }],
    classes: [
        {
            id: 'k1',
            nama: 'XI IPA 1',
            mapel: 'Matematika',
            guru: 'g1',
            members: ['s1', 's2'],
            rombel: 'r1',
            kkm: 75,
            ...set
        },
        {
            id: 'k2',
            nama: 'XI IPA 1',
            mapel: 'Fisika',
            guru: 'g2',
            members: ['s1', 's2'],
            rombel: 'r1',
            kkm: 70,
            ...set
        }
    ],
    tugas: [
        { id: 't1', k: 'k1', judul: 'Latihan Limit', desk: 'Soal 1-10 https://contoh.id', tenggat: iso(2), max: 100 },
        { id: 't2', k: 'k1', judul: 'Esai Turunan', desk: 'Tulis esai', tenggat: iso(-2), max: 50 },
        { id: 't3', k: 'k2', judul: 'Laporan Praktikum', desk: 'Unggah laporan', tenggat: iso(-1), max: 100 }
    ],
    materi: [
        {
            id: 'm1',
            k: 'k1',
            judul: 'Video Limit',
            jenis: 'tautan',
            src: 'https://youtu.be/abc',
            done: ['s1'],
            lihat: ['s1']
        },
        { id: 'm2', k: 'k1', judul: 'Modul Turunan', jenis: 'berkas', src: 'modul.pdf', done: [] }
    ],
    kumpul: [
        {
            id: 'p1',
            t: 't2',
            s: 's1',
            waktu: iso(-3),
            st: 'sudah dinilai',
            nilai: 42,
            fb: 'Bagus',
            teks: 'Jawaban',
            kom: [{ dari: 'g1', isi: 'Mantap', t: iso(-1) }]
        },
        { id: 'p2', t: 't2', s: 's2', waktu: iso(-1), st: 'terlambat', link: 'https://drive.google.com/x' },
        { id: 'p3', t: 't3', s: 's1', waktu: iso(-2), st: 'sudah dinilai', nilai: 65 }
    ],
    forum: [
        {
            id: 'f1',
            k: 'k1',
            dari: 'g1',
            judul: 'Selamat datang',
            isi: 'Halo, lihat https://contoh.id.',
            tipe: 'pengumuman',
            t: iso(-1),
            balas: [{ dari: 's1', isi: 'Siap bu', t: iso(0) }]
        },
        {
            id: 'f2',
            k: 'k1',
            dari: 's1',
            judul: 'Tanya soal 3',
            isi: 'Bagaimana caranya?',
            tipe: 'diskusi',
            t: iso(0),
            balas: []
        }
    ],
    pengumuman: [
        {
            id: 'pg1',
            dari: 'a1',
            judul: 'Libur semester',
            isi: 'Info di https://sekolah.id',
            untuk: 'semua',
            t: iso(-1)
        }
    ],
    notif: [
        { id: 'n1', to: 's1', pesan: 'Tugas baru: Latihan Limit', ke: 'tugas', k: 'k1', baca: false, t: iso(0) },
        { id: 'n2', to: 'o1', pesan: 'Andi Pratama alpa', ke: 'presensi', k: 'k1', anak: 's1', baca: false, t: iso(0) },
        {
            id: 'n3',
            to: 'g1',
            pesan: 'Bela Putri mengumpulkan Esai Turunan',
            ke: 'penilaian',
            k: 'k1',
            baca: false,
            t: iso(0)
        }
    ],
    kuis: [
        {
            id: 'q1',
            k: 'k1',
            judul: 'Kuis Limit',
            buka: iso(-3),
            tutup: iso(-1),
            durasi: 30,
            acak: false,
            tampilkanNilai: true,
            izinkanTinjauan: true,
            soal: [
                { q: '1+1', o: ['1', '2', '3', '4'], a: 1 },
                { q: '2+2', o: ['3', '4', '5', '6'], a: 1 }
            ]
        },
        {
            id: 'q2',
            k: 'k1',
            judul: 'Kuis Turunan',
            buka: iso(-1),
            tutup: iso(3),
            durasi: 20,
            soal: [{ q: 'd/dx x', o: ['0', '1', 'x', '2'], a: 1 }]
        }
    ],
    kuisJ: [{ id: 'j1', q: 'q1', s: 's1', jawab: [1, 0], skor: 50, mulai: iso(-2), selesai: iso(-2) }],
    presensi: [
        {
            id: 'ps1',
            k: 'k1',
            slot: 'j1',
            tgl: tgl(-7),
            topik: 'Pertemuan 1',
            data: { s1: 'H', s2: 'A' },
            ket: {},
            jam: { mulai: '07:00', selesai: '08:30' }
        }
    ],
    jadwal: [
        { id: 'j1', r: 'r1', hari, mulai: '07:00', selesai: '08:30', k: 'k1' },
        { id: 'j2', r: 'r1', hari: (hari + 1) % 7, mulai: '09:00', selesai: '10:30', k: 'k2' }
    ],
    catatan: [],
    set
};
const HALAMAN = {
    admin: 'dashboard kelas forum laporan pengguna data profil rombel jadwal rapor',
    guru: 'dashboard kelas materi forum tugas penilaian laporan notifikasi profil jadwal kuis presensi rapor',
    siswa: 'dashboard kelas materi forum tugas riwayat notifikasi profil jadwal kuis presensi rapor',
    ortu: 'dashboard forum riwayat laporan notifikasi profil jadwal presensi rapor'
};
const MASUK = {
    admin: ['admin', 'admin123'],
    guru: ['guru1', 'guru123'],
    siswa: ['siswa1', 'siswa123'],
    ortu: ['ortu1', 'ortu1234']
};

test('sapuan setelah admin menghapus siswa dan mapel', async ({ page }) => {
    test.setTimeout(240000);
    const galat = [];
    page.on('pageerror', e => galat.push(`${page.url()} pageerror: ${e.message}`));
    page.on(
        'console',
        m => m.type() === 'error' && !/fonts\.g/.test(m.text()) && galat.push(`${page.url()} console: ${m.text()}`)
    );
    const masuk = async peran => {
        await page.evaluate(() => sessionStorage.clear());
        await page.goto('/index.html');
        await page.locator('#u').fill(MASUK[peran][0]);
        await page.locator('#p').fill(MASUK[peran][1]);
        await page.locator('#go').click();
        await expect(page).toHaveURL(/dashboard/);
    };
    await page.goto('/index.html');
    await page.evaluate(d => localStorage.setItem('lms_db_v2', JSON.stringify(d)), data);
    await masuk('admin');
    await page.goto('/pengguna.html');
    await page.locator('[data-d="s2"]').click();
    await page.locator('.qo [data-v="1"]').click();
    await expect(page.getByRole('status').last()).toContainText('dihapus');
    await page.goto('/kelas.html');
    await page.locator('#mp').click();
    await page.locator('[data-pk="k2"]').check();
    await page.locator('#hb').click();
    await page.locator('.qo [data-v="1"]').click();
    await expect(page.locator('body')).not.toContainText('Fisika');
    const temuan = [];
    for (const [peran, daftar] of Object.entries(HALAMAN)) {
        await masuk(peran);
        for (const h of daftar.split(' ')) {
            await page.goto(`/${h}.html`);
            await expect(page.locator('body')).not.toHaveClass(/memuat/);
            const aneh = await page.evaluate(() => {
                const teks = document.querySelector('main')?.innerText || '';
                const m = teks.match(/.{0,40}\b(undefined|NaN|\[object Object\]|null|Bela Putri|Fisika)\b.{0,40}/);
                return m ? m[0] : '';
            });
            // riwayat notifikasi lama boleh tetap menyebut akun yang sudah dihapus
            if (aneh && !(h === 'notifikasi' && aneh.includes('Bela Putri'))) temuan.push(`${peran}/${h}: "${aneh}"`);
        }
    }
    console.log('\n=== setelah hapus ===\n' + [...temuan, ...galat].join('\n'));
    expect([...temuan, ...galat]).toEqual([]);
});

const kosong = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Array.isArray(v) ? [] : v]));
kosong.users = data.users;
for (const [jenis, isiData] of Object.entries({ lengkap: data, kosong }))
    for (const [peran, daftar] of Object.entries(HALAMAN)) {
        test(`sapuan ${jenis} ${peran}`, async ({ page }) => {
            test.setTimeout(120000);
            const galat = [];
            page.on('pageerror', e => galat.push(`${page.url()} pageerror: ${e.message}`));
            page.on(
                'console',
                m =>
                    m.type() === 'error' &&
                    !/fonts\.g/.test(m.text()) &&
                    galat.push(`${page.url()} console: ${m.text()}`)
            );
            await page.goto('/index.html');
            await page.evaluate(d => localStorage.setItem('lms_db_v2', JSON.stringify(d)), isiData);
            await page.goto('/index.html');
            await page.locator('#u').fill(MASUK[peran][0]);
            await page.locator('#p').fill(MASUK[peran][1]);
            await page.locator('#go').click();
            await expect(page).toHaveURL(/dashboard/);
            const temuan = [];
            for (const h of daftar.split(' ')) {
                await page.goto(`/${h}.html`);
                await expect(page.locator('body')).not.toHaveClass(/memuat/);
                const r = await page.evaluate(() => {
                    const teks = document.querySelector('main')?.innerText || '';
                    const aneh = teks.match(/.{0,40}\b(undefined|NaN|\[object Object\]|null)\b.{0,40}/);
                    const nama = e =>
                        (
                            e.getAttribute('aria-label') ||
                            (e.getAttribute('aria-labelledby') &&
                                document.getElementById(e.getAttribute('aria-labelledby'))?.textContent) ||
                            e.labels?.[0]?.textContent ||
                            e.title ||
                            e.textContent ||
                            ''
                        ).trim();
                    const terlihat = e => e.offsetWidth > 0 || e.offsetHeight > 0;
                    const a11y = [
                        ...[...document.querySelectorAll('button, a[href]')]
                            .filter(e => terlihat(e) && !nama(e))
                            .map(e => 'tanpa nama: ' + e.outerHTML.slice(0, 80)),
                        ...[...document.querySelectorAll('input:not([type=hidden]):not(.sr), select, textarea')]
                            .filter(e => terlihat(e) && !nama(e) && !e.placeholder)
                            .map(e => 'kolom tanpa label: ' + e.outerHTML.slice(0, 80)),
                        ...[
                            ...new Set(
                                [...document.querySelectorAll('[id]')]
                                    .map(e => e.id)
                                    .filter((id, i, arr) => arr.indexOf(id) !== i)
                            )
                        ].map(id => 'id ganda: ' + id)
                    ];
                    return {
                        a11y,
                        geser: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                        url: location.pathname,
                        aneh: aneh ? aneh[0] : ''
                    };
                });
                if (!r.url.includes(h)) temuan.push(`${h}: dialihkan ke ${r.url}`);
                if (r.geser > 1) temuan.push(`${h}: meluber ${r.geser}px`);
                r.a11y.forEach(x => temuan.push(`${h}: ${x}`));
                if (r.aneh) temuan.push(`${h}: teks aneh "${r.aneh}"`);
            }
            console.log(
                `\n=== ${jenis} ${peran} (${test.info().project.name}) ===\n` + [...temuan, ...galat].join('\n')
            );
            expect([...temuan, ...galat]).toEqual([]);
        });
    }
