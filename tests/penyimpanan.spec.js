// Lapisan penyimpanan (core/penyimpanan.js): save() menulis lewat Penyimpanan dan menyediakan daftar perubahan per baris
// yang nanti dipakai adaptor API untuk memanggil endpoint REST.
const { test, expect } = require('@playwright/test');

test.skip(({ isMobile }) => isMobile, 'logika data, cukup diuji di desktop');

test('hitungPerubahan melaporkan tambah, ubah, dan hapus per baris', async ({ page }) => {
    await page.goto('/index.html');
    const hasil = await page.evaluate(() =>
        hitungPerubahan(
            {
                set: { tahun: '2026/2027', sem: 'Ganjil' },
                tugas: [
                    { id: 't1', judul: 'A' },
                    { id: 't2', judul: 'B' }
                ],
                catatan: [{ s: 's1', tahun: '2026/2027', sem: 'Ganjil', isi: 'lama' }]
            },
            {
                set: { tahun: '2026/2027', sem: 'Genap' },
                tugas: [
                    { id: 't1', judul: 'A' },
                    { id: 't3', judul: 'C' }
                ],
                catatan: [{ s: 's1', tahun: '2026/2027', sem: 'Ganjil', isi: 'baru' }],
                kuis: []
            }
        )
    );
    expect(hasil).toEqual([
        { koleksi: 'set', jenis: 'ubah', data: { tahun: '2026/2027', sem: 'Genap' } },
        { koleksi: 'tugas', jenis: 'tambah', id: 't3', data: { id: 't3', judul: 'C' } },
        { koleksi: 'tugas', jenis: 'hapus', id: 't2' },
        {
            koleksi: 'catatan',
            jenis: 'ubah',
            id: 's1|2026/2027|Ganjil',
            data: { s: 's1', tahun: '2026/2027', sem: 'Ganjil', isi: 'baru' }
        }
    ]);
});

test('save menulis lewat Penyimpanan dengan perubahan sejak simpanan terakhir', async ({ page }) => {
    await page.goto('/index.html');
    const hasil = await page.evaluate(() => {
        save(); // titik awal: penyimpanan baru belum berisi akun admin bawaan dan semester aktif
        const catat = [];
        const asli = Penyimpanan.tulis;
        Penyimpanan.tulis = (teks, perubahan) => {
            catat.push(perubahan());
            asli(teks, perubahan);
        };
        db.users.push({ id: 'g9', u: 'guru9', p: 'sandi123', n: 'Guru Sembilan', r: 'guru' });
        save();
        db.users.find(x => x.id === 'g9').n = 'Guru Sembilan Baru';
        save();
        save(); // tanpa perubahan
        Penyimpanan.tulis = asli;
        return { catat, tersimpan: JSON.parse(localStorage.lms_db_v2).users.find(x => x.id === 'g9').n };
    });
    expect(hasil.catat.map(p => p.map(x => `${x.koleksi}:${x.jenis}:${x.id}`))).toEqual([
        ['users:tambah:g9'],
        ['users:ubah:g9'],
        []
    ]);
    expect(hasil.tersimpan).toBe('Guru Sembilan Baru');
});
