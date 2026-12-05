const { test, expect } = require('@playwright/test');

const set = { tahun: '2026/2027', sem: 'Ganjil' };
const waktu = new Date('2026-11-02T01:00:00Z').toISOString();
const akun = (id, n, r, extra = {}) => ({ id, n, r, u: id, p: 'sandi123', ...extra });
const guru = [akun('g1', 'Bu Sari', 'guru'), akun('g2', 'Pak Budi', 'guru')];
const siswa = [akun('s1', 'Dina', 'siswa'), akun('s2', 'Raka', 'siswa')];
const orangTua = akun('o1', 'Bu Rina', 'ortu', { anak: ['s1', 's2'], hub: 'ibu' });
const rombel = (id, nama, members, wali = '', tahun = set.tahun) => ({ id, nama, members, wali, tahun, tingkat: 'XI' });
const mapel = (id, nama, pelajaran, pengampu, members, r, sem = set.sem, tahun = set.tahun) => ({
    id,
    nama,
    mapel: pelajaran,
    guru: pengampu,
    members,
    rombel: r,
    sem,
    tahun,
    kkm: 75
});
const jadwal = (id, k, r, mulai = '07:00', selesai = '08:00') => ({ id, k, r, hari: 1, mulai, selesai });
const isi = async (page, data, periode = set) => {
    await page.goto('/index.html');
    await page.evaluate(
        ([data, set]) => {
            db.set = set;
            for (const [key, entries] of Object.entries(data)) db[key].push(...entries);
            save();
        },
        [data, periode]
    );
};
const masuk = async (page, username = 'admin', password = username === 'admin' ? 'admin123' : 'sandi123') => {
    await page.goto('/index.html');
    await page.locator('#u').fill(username);
    await page.locator('#p').fill(password);
    await page.locator('#go').click();
    await expect(page).toHaveURL(/dashboard\.html/);
};
const konfirmasi = page => page.locator('.qo [data-v="1"]').click();
const simpanForm = page => page.locator('#f button:not([type=button])').first().click();
const gantiSemester = async (page, semester) => {
    await page.goto('/data.html');
    await page.locator('#ss').selectOption(semester);
    await page.locator('#sf button').click();
    await konfirmasi(page);
    await expect(page.getByRole('status')).toContainText('Semester aktif sekarang ' + semester);
};
const imporCadangan = async (page, data) => {
    // Pesan status impor sebelumnya bisa masih tampil; tunggu prosesnya benar-benar selesai.
    await expect(page.locator('#impb')).toBeEnabled();
    await page.locator('#imp').setInputFiles({
        name: 'cadangan.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(data))
    });
    await konfirmasi(page);
};
const bacaUnduhan = async (page, tombol) => {
    const [unduhan] = await Promise.all([page.waitForEvent('download'), page.locator(tombol).click()]);
    const potongan = [];
    for await (const chunk of await unduhan.createReadStream()) potongan.push(chunk);
    return Buffer.concat(potongan).toString('utf8');
};
const unduhCadangan = async page => JSON.parse(await bacaUnduhan(page, '#exp'));

test('pindah rombel mempertahankan rekam akademik tanpa memberi akses ke tugas lama', async ({ page, context }) => {
    const tenggat = new Date(Date.now() - 60_000).toISOString();
    await isi(page, {
        users: [...guru, ...siswa, orangTua],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1'), rombel('r2', 'XI B', ['s2'], 'g2')],
        classes: [
            mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1'),
            mapel('k2', 'XI B', 'Fisika', 'g2', ['s2'], 'r2'),
            mapel('k3', 'XI A', 'Kimia', 'g1', ['s1'], 'r1'),
            mapel('k4', 'XI A', 'Biologi', 'g1', ['s1'], 'r1')
        ],
        tugas: [
            { id: 't1', k: 'k1', judul: 'Tugas yang sudah dinilai', tenggat, max: 100 },
            { id: 't2', k: 'k1', judul: 'Tugas kelas lama yang tidak dikumpulkan', tenggat, max: 100 }
        ],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'sudah dinilai', nilai: 87 }],
        kuis: [
            {
                id: 'q1',
                k: 'k3',
                judul: 'Kuis Kimia',
                buka: waktu,
                tutup: tenggat,
                durasi: 20,
                tampilkanNilai: false,
                soal: [{ q: 'Satuan jumlah zat?', o: ['mol', 'kg', 'm', 's'], a: 0 }]
            }
        ],
        kuisJ: [{ id: 'j1', q: 'q1', s: 's1', mulai: waktu, selesai: tenggat, jawab: [0], urut: [0], skor: 100 }],
        presensi: [
            { id: 'ps1', k: 'k4', tgl: '2026-11-02', data: { s1: 'A' }, ket: { s1: 'Tanpa kabar' } },
            { id: 'ps2', k: 'k4', tgl: '2026-11-09', data: { s2: 'I' }, ket: { s2: 'Izin Raka' } }
        ],
        notif: [
            {
                id: 'n1',
                to: 'o1',
                pesan: 'Dina tercatat alpa di Biologi',
                ke: 'presensi',
                k: 'k4',
                anak: 's1',
                pertemuan: 'ps1',
                baca: false,
                t: waktu
            }
        ]
    });
    await masuk(page);
    await page.goto('/rombel.html');
    await page.locator('[data-e=r2]').click();
    await page.locator('#swl input[value=s1]').check();
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('XI B disimpan dengan 2 siswa');

    const ortu = await context.newPage();
    await masuk(ortu, 'o1');
    await ortu.goto('/rapor.html');
    await expect(ortu.locator('#rp dd[data-teks=rombel]')).toContainText('XI B');
    await expect(ortu.locator('#rp dd[data-teks=wali]')).toHaveText('Pak Budi');
    await expect(ortu.locator('#rp dd[data-teks=hadir]')).toHaveText('0% dari 1 pertemuan');
    const matematika = ortu.locator('#rows tr').filter({ hasText: 'Matematika' });
    await expect(matematika).toContainText('87');
    await expect(matematika).not.toContainText('tugas tidak dikumpulkan');
    await expect(ortu.locator('#rows tr').filter({ hasText: 'Biologi' })).toBeVisible();
    await expect(ortu.locator('#rows tr').filter({ hasText: 'Kimia' })).toContainText(
        'Ada nilai kuis yang belum ditampilkan'
    );
    await ortu.goto('/riwayat.html');
    await expect(ortu.locator('#rows')).toContainText('Tugas yang sudah dinilai');
    await expect(ortu.locator('#rows')).not.toContainText('Tugas kelas lama yang tidak dikumpulkan');
    await ortu.goto('/laporan.html');
    await ortu.locator('#lm').selectOption('siswa');
    await ortu.locator('#lsw').selectOption('s1');
    const laporan = ortu.locator('#rows');
    await expect(laporan.getByRole('row').filter({ hasText: 'Tugas yang sudah dinilai' })).toContainText('87');
    await expect(laporan).not.toContainText('Tugas kelas lama yang tidak dikumpulkan');
    const csv = await bacaUnduhan(ortu, '#csv');
    expect(csv).toContain('Tugas yang sudah dinilai');
    expect(csv).toContain('87');
    expect(csv).not.toContain('Tugas kelas lama yang tidak dikumpulkan');
    await ortu.locator('#lsw').selectOption('s2');
    await expect(laporan).not.toContainText('Tugas yang sudah dinilai');
    await ortu.goto('/notifikasi.html');
    await ortu.locator('#nl [data-nb=n1]').click();
    await expect(ortu.locator('#ak')).toHaveValue('s1');
    await expect(ortu.locator('.dpi[open]')).toContainText('Tanpa kabar');
    const detail = ortu.getByRole('dialog', { name: 'Detail Pertemuan' });
    await expect(detail).toContainText('Menampilkan 1 dari 1 total pertemuan');
    await expect(detail).not.toContainText('Izin Raka');

    const tabSiswa = await context.newPage();
    await masuk(tabSiswa, 's1');
    await tabSiswa.goto('/tugas.html');
    await expect(tabSiswa.locator('#rows')).not.toContainText('Tugas yang sudah dinilai');
    await tabSiswa.goto('/riwayat.html');
    await expect(tabSiswa.locator('#rows')).toContainText('87');

    const pengampu = await context.newPage();
    await masuk(pengampu, 'g1');
    await pengampu.goto('/penilaian.html');
    await pengampu.locator('#ts').selectOption('t1');
    await expect(pengampu.locator('#rk')).toContainText('1 dari 1 siswa mengumpulkan');
    await expect(pengampu.locator('#rows')).toContainText('Dina');
    await pengampu.goto('/laporan.html');
    await pengampu.locator('#lm').selectOption('siswa');
    await expect(pengampu.locator('#lsw')).toHaveValue('s1');
    await expect(pengampu.locator('#rows')).toContainText('Tugas yang sudah dinilai');
});

test('mengubah topik presensi lama mempertahankan siswa per pertemuan setelah pindah rombel', async ({
    page,
    context
}) => {
    const presensi = [
        { id: 'ps1', k: 'k1', slot: 'j1', tgl: '2026-11-02', data: { s1: 'A' }, ket: { s1: 'Tanpa kabar' } },
        { id: 'ps2', k: 'k2', slot: 'j2', tgl: '2026-11-02', data: { s2: 'I' }, ket: { s2: 'Izin acara keluarga' } }
    ];
    await isi(page, {
        users: [...guru, ...siswa, orangTua],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1'), rombel('r2', 'XI B', ['s2'], 'g2')],
        classes: [
            mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1'),
            mapel('k2', 'XI B', 'Fisika', 'g2', ['s2'], 'r2')
        ],
        jadwal: [jadwal('j1', 'k1', 'r1'), jadwal('j2', 'k2', 'r2')],
        presensi
    });
    await masuk(page);
    await page.goto('/rombel.html');
    await page.locator('[data-e=r2]').click();
    await page.locator('#swl input[value=s1]').check();
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('XI B disimpan dengan 2 siswa');

    for (const [pengampu, pertemuan, nama] of [
        ['g1', 'ps1', 'Dina'],
        ['g2', 'ps2', 'Raka']
    ]) {
        const tab = await context.newPage();
        await masuk(tab, pengampu);
        await tab.goto('/presensi.html');
        await tab.locator('#pjl button').click();
        await tab.getByText('Riwayat pertemuan dan rekap kelas').click();
        await tab.locator(`#pr [data-e=${pertemuan}]`).click();
        await expect(tab.locator('#pl tr')).toHaveCount(1);
        await expect(tab.getByRole('radiogroup', { name: 'Kehadiran ' + nama })).toBeVisible();
        await tab.locator('#tp').fill('Topik diperbarui');
        await tab.locator('#simpan-presensi').click();
        await expect(tab.getByRole('status')).toContainText(/Presensi .* disimpan/);
    }
    await page.goto('/data.html');
    const data = JSON.parse(await page.locator('#js').inputValue());
    expect(data.presensi).toEqual(
        presensi.map(p => ({ ...p, topik: 'Topik diperbarui', jam: { mulai: '07:00', selesai: '08:00' } }))
    );
    expect(data.notif.filter(n => n.ke === 'presensi')).toHaveLength(0);
});

test('impor menolak satu siswa di dua rombel pada periode yang sama, termasuk data lama', async ({ page }) => {
    await isi(
        page,
        {
            users: [...guru, ...siswa],
            rombel: [rombel('r1', 'XI A', ['s1'], 'g1'), rombel('r2', 'XI B', ['s2'], 'g2')],
            classes: [
                mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1'),
                mapel('k2', 'XI B', 'Fisika', 'g2', ['s2'], 'r2')
            ]
        },
        { ...set, sem: 'Genap' }
    );
    await masuk(page);
    await page.goto('/data.html');
    const tersimpan = await page.locator('#js').inputValue(),
        cadangan = JSON.parse(tersimpan);
    cadangan.rombel[0].anggotaSemester = { Ganjil: ['s1'] };
    cadangan.rombel[1].anggotaSemester = { Ganjil: ['s1', 's2'] };
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('alert')).toContainText('tercatat di rombel XI A dan XI B pada semester Ganjil');

    const lama = JSON.parse(tersimpan);
    lama.classes[1].members.push('s1');
    await imporCadangan(page, lama);
    await expect(page.getByRole('alert')).toContainText('tercatat di rombel XI A dan XI B pada semester Ganjil');
    await page.reload();
    await expect(page.locator('#js')).toHaveValue(tersimpan);

    cadangan.rombel[1].anggotaSemester = { Ganjil: ['s2'], Genap: ['s1', 's2'] };
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('status')).toContainText('Data disimpan');

    const aktif = JSON.parse(tersimpan);
    aktif.set.sem = 'Ganjil';
    aktif.rombel[0].anggotaSemester = { Ganjil: ['s1'] };
    aktif.rombel[0].members = [];
    aktif.rombel[1].members = ['s1', 's2'];
    aktif.classes[0].members = [];
    aktif.classes[1].members = ['s1', 's2'];
    await imporCadangan(page, aktif);
    await expect(page.getByRole('status')).toContainText('Data disimpan');

    aktif.rombel[0].members.push('s1');
    await imporCadangan(page, aktif);
    await expect(page.getByRole('alert')).toContainText(
        'tercatat di rombel XI A dan XI B pada daftar anggota saat ini'
    );
});

test('impor memvalidasi skor kuis selesai dengan perhitungan yang sama seperti layar kuis', async ({ page }) => {
    const tutup = '2026-11-02T01:30:00.000Z';
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
        kuis: [
            {
                id: 'q1',
                k: 'k1',
                judul: 'Kuis hitung',
                buka: waktu,
                tutup,
                durasi: 20,
                soal: [{ q: '1 + 1?', o: ['2', '3', '4', '5'], a: 0 }]
            }
        ],
        kuisJ: [{ id: 'j1', q: 'q1', s: 's1', mulai: waktu, selesai: tutup, jawab: [0], urut: [0], skor: 100 }]
    });
    await masuk(page);
    await page.goto('/data.html');
    const tersimpan = await page.locator('#js').inputValue(),
        cadangan = JSON.parse(tersimpan);
    cadangan.kuisJ[0].skor = 20;
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('alert')).toContainText('Jawaban dan kunci menghasilkan skor 100');
    await page.reload();
    await expect(page.locator('#js')).toHaveValue(tersimpan);

    delete cadangan.kuisJ[0].skor;
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('status')).toContainText('Data disimpan');
    expect(JSON.parse(await page.locator('#js').inputValue()).kuisJ[0].skor).toBe(100);
});

test('impor menolak presensi sesi ganda dan tetap menerima dua sesi yang berbeda pada satu tanggal', async ({
    page
}) => {
    await isi(page, {
        users: [...guru, ...siswa],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1')],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1')],
        jadwal: [jadwal('j2', 'k1', 'r1', '09:00', '10:00'), jadwal('j1', 'k1', 'r1')],
        presensi: [{ id: 'ps1', k: 'k1', slot: 'j1', tgl: '2026-11-02', data: { s1: 'H' } }]
    });
    await masuk(page);
    await page.goto('/data.html');
    const tersimpan = await page.locator('#js').inputValue(),
        cadangan = JSON.parse(tersimpan);
    cadangan.presensi.push({ ...cadangan.presensi[0], id: 'ps2', data: { s1: 'A' } });
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('alert')).toContainText('Presensi ganda untuk mapel, tanggal, dan sesi yang sama');

    delete cadangan.presensi[1].slot;
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('alert')).toContainText('Presensi ganda untuk mapel, tanggal, dan sesi yang sama');
    await page.reload();
    await expect(page.locator('#js')).toHaveValue(tersimpan);

    cadangan.presensi[1].slot = 'j2';
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('status')).toContainText('Data disimpan');
    expect(JSON.parse(await page.locator('#js').inputValue()).presensi).toHaveLength(2);
});

test('cadangan presensi lama tetap dapat dipulihkan setelah jadwal dihapus atau diubah', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1')],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1')],
        jadwal: [
            jadwal('j1', 'k1', 'r1'),
            jadwal('j2', 'k1', 'r1', '09:00', '10:00'),
            { ...jadwal('j3', 'k1', 'r1'), hari: 2 }
        ],
        presensi: [
            { id: 'ps1', k: 'k1', tgl: '2026-11-02', data: { s1: 'H' } },
            { id: 'ps2', k: 'k1', slot: 'j2', tgl: '2026-11-02', data: { s1: 'A' } },
            { id: 'ps3', k: 'k1', tgl: '2026-11-03', data: { s1: 'I' } },
            { id: 'ps4', k: 'k1', tgl: '2026-11-04', data: { s1: 'S' } }
        ]
    });
    await masuk(page);
    await page.goto('/jadwal.html');
    await page.locator('[data-e=j3]').click();
    await page.locator('#hr').selectOption('3');
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('Jadwal disimpan');
    await page.locator('[data-d=j1]').click();
    await konfirmasi(page);
    await expect(page.getByRole('status')).toContainText('Jam pelajaran dihapus');

    await page.goto('/data.html');
    const paket = await unduhCadangan(page);
    expect(paket.data.presensi.map(p => p.slot)).toEqual(['j1', 'j2', 'j3', null]);
    expect(paket.data.presensi.map(p => p.jam)).toEqual([
        { mulai: '07:00', selesai: '08:00' },
        { mulai: '09:00', selesai: '10:00' },
        { mulai: '07:00', selesai: '08:00' },
        null
    ]);
    await imporCadangan(page, paket);
    await expect(page.getByRole('status')).toContainText('Data disimpan');
    expect(JSON.parse(await page.locator('#js').inputValue()).presensi).toEqual(paket.data.presensi);
});

test('riwayat tanpa jadwal hanya mengubah presensi yang tersimpan dan mempertahankan jam asli', async ({
    page,
    context
}) => {
    await isi(page, {
        users: [...guru, ...siswa, orangTua],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1')],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1')],
        jadwal: [jadwal('j1', 'k1', 'r1')]
    });
    const pengampu = await context.newPage();
    await masuk(pengampu, 'g1');
    await pengampu.goto('/presensi.html');
    await pengampu.locator('#pjl button').click();
    await pengampu.locator('#tp').fill('Pertemuan jam tujuh');
    await pengampu.locator('#simpan-presensi').click();
    await expect(pengampu.getByRole('status')).toContainText(/Presensi .* disimpan/);

    await masuk(page);
    await page.goto('/jadwal.html');
    await page.locator('[data-e=j1]').click();
    await page.locator('#jm').fill('10:00');
    await page.locator('#sl').fill('11:00');
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('Jadwal disimpan');

    await pengampu.goto('/presensi.html');
    await pengampu.locator('#pjl button').click();
    await pengampu.getByText('Riwayat pertemuan dan rekap kelas').click();
    const pertemuan = pengampu.locator('#pr tr').filter({ hasText: 'Pertemuan jam tujuh' });
    await expect(pertemuan).toContainText('07:00–08:00');

    await page.locator('[data-d=j1]').click();
    await konfirmasi(page);
    await expect(page.getByRole('status')).toContainText('Jam pelajaran dihapus');
    await pengampu.goto('/presensi.html');
    await pengampu.locator('#pjh button').click();
    await expect(pengampu.locator('#tg')).toBeDisabled();
    await expect(pengampu.getByRole('button', { name: 'Buka kalender Tanggal' })).toBeHidden();
    await expect(pertemuan).toContainText('07:00–08:00');
    await pertemuan.getByRole('button', { name: 'Ubah' }).click();
    await expect(pengampu.locator('#pfw')).toContainText('07:00–08:00');
    await pengampu.locator('#tp').fill('Topik diperbarui');
    await pengampu.locator('#simpan-presensi').click();
    await expect(pengampu.getByRole('status')).toContainText(/Presensi .* disimpan/);
    await expect(pengampu.locator('#pr tr')).toHaveCount(1);
    await expect(pengampu.locator('#pr tr')).toContainText('Topik diperbarui');
});

test('catatan wali pada semester tanpa mapel tetap dapat dibuka setelah berganti semester', async ({
    page,
    context
}) => {
    await isi(page, {
        users: [...guru, ...siswa, { ...orangTua, anak: ['s1'] }],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1')],
        catatan: [{ s: 's2', tahun: '2025/2026', sem: 'Genap', isi: 'Catatan Raka' }]
    });
    const wali = await context.newPage();
    await masuk(wali, 'g1');
    await wali.goto('/rapor.html');
    await wali.locator('#ct').fill('Rajin mengikuti kegiatan sekolah.');
    await wali.getByRole('button', { name: 'Simpan catatan' }).click();
    await expect(wali.getByRole('status')).toContainText('Catatan wali kelas disimpan.');
    expect(await bacaUnduhan(wali, '#csvr')).toContain('Rajin mengikuti kegiatan sekolah.');
    await wali.locator('#ct').fill('Aktif mengikuti kegiatan sekolah.');
    await wali.getByRole('button', { name: 'Simpan catatan' }).click();
    // toast simpanan pertama bisa masih tampil, jadi tunggu catatan barunya benar-benar tersimpan
    await expect
        .poll(() => wali.evaluate(() => JSON.parse(localStorage.lms_db_v2).catatan.map(c => c.isi)))
        .toContain('Aktif mengikuti kegiatan sekolah.');
    expect(await bacaUnduhan(wali, '#csvr')).toContain('Aktif mengikuti kegiatan sekolah.');

    await masuk(page);
    await gantiSemester(page, 'Genap');
    const ortu = await context.newPage();
    await masuk(ortu, 'o1');
    await ortu.goto('/rapor.html');
    await expect(ortu.locator('#sm option[value="2025/2026|Genap"]')).toHaveCount(0);
    await ortu.locator('#sm').selectOption('2026/2027|Ganjil');
    await expect(ortu.locator('#rp [data-teks=catatan]')).toHaveText('Aktif mengikuti kegiatan sekolah.');

    await wali.reload();
    await wali.locator('#sm').selectOption('2026/2027|Ganjil');
    await expect(wali.locator('#ct')).toHaveValue('Aktif mengikuti kegiatan sekolah.');
    await page.goto('/data.html');
    const paket = await unduhCadangan(page);
    expect(paket.data.catatan.filter(c => c.s === 's1')).toEqual([
        expect.objectContaining({ s: 's1', tahun: set.tahun, sem: 'Ganjil', isi: 'Aktif mengikuti kegiatan sekolah.' })
    ]);
});

test('rapor membaca catatan lama yang terbaru dan menyatukan catatan ganda saat disimpan', async ({
    page,
    context
}) => {
    const catatan = { s: 's1', tahun: set.tahun, sem: 'Ganjil' };
    await isi(page, {
        users: [...guru, ...siswa, { ...orangTua, anak: ['s1'] }],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1')],
        catatan: [
            { ...catatan, t: waktu, isi: 'Koreksi sebelum pembaruan' },
            { ...catatan, isi: 'Catatan lama tanpa waktu' }
        ]
    });
    await masuk(page, 'o1');
    await page.goto('/rapor.html');
    await expect(page.locator('#rp [data-teks=catatan]')).toHaveText('Koreksi sebelum pembaruan');

    const admin = await context.newPage();
    await masuk(admin);
    await admin.goto('/rapor.html');
    await admin.locator('#ct').fill('Catatan terverifikasi');
    await admin.getByRole('button', { name: 'Simpan catatan' }).click();
    await expect(admin.getByRole('status')).toContainText('Catatan wali kelas disimpan.');
    await admin.goto('/data.html');
    expect((await unduhCadangan(admin)).data.catatan).toEqual([
        expect.objectContaining({ ...catatan, isi: 'Catatan terverifikasi' })
    ]);
});

test('jadwal pengganti dengan jam yang sama membuka presensi yang sudah tersimpan', async ({ page, context }) => {
    await isi(page, {
        users: [...guru, ...siswa, { ...orangTua, anak: ['s1'] }],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1')],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1')],
        jadwal: [jadwal('j1', 'k1', 'r1')],
        presensi: [{ id: 'ps1', k: 'k1', slot: 'j1', tgl: '2026-11-02', topik: 'Pertemuan pecahan', data: { s1: 'H' } }]
    });
    await masuk(page);
    await page.goto('/jadwal.html');
    await page.locator('[data-d=j1]').click();
    await konfirmasi(page);
    await expect(page.getByRole('status')).toContainText('Jam pelajaran dihapus');
    await page.locator('#tb').click();
    await page.locator('#hr').selectOption('1');
    await page.locator('#jm').fill('07:00');
    await page.locator('#sl').fill('08:00');
    await page.locator('#kk').selectOption('k1');
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('Jadwal disimpan');

    const pengampu = await context.newPage();
    await masuk(pengampu, 'g1');
    await pengampu.goto('/presensi.html');
    await pengampu.locator('#pjl button').click();
    await pengampu.locator('#tg').fill('2026-11-02');
    await expect(pengampu.locator('#tp')).toHaveValue('Pertemuan pecahan');
    await expect(pengampu.locator('#pfw')).toContainText('Ubah presensi');
    await pengampu.getByRole('radiogroup', { name: 'Kehadiran Dina' }).getByRole('radio', { name: 'Alpa' }).check();
    await pengampu.locator('#simpan-presensi').click();
    await expect(pengampu.getByRole('status')).toContainText(/Presensi .* disimpan/);
    await pengampu.getByText('Riwayat pertemuan dan rekap kelas').click();
    await expect(pengampu.locator('#pr tr')).toHaveCount(1);

    const ortu = await context.newPage();
    await masuk(ortu, 'o1');
    await ortu.goto('/rapor.html');
    await expect(ortu.locator('#rp dd[data-teks=hadir]')).toHaveText('0% dari 1 pertemuan');
    await expect(ortu.locator('#rp dd[data-teks=A]')).toHaveText('1 kali');
});

test('impor menolak jam terbalik serta bentrok rombel dan guru dalam satu semester', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1'), rombel('r2', 'XI B', ['s2'], 'g2')],
        classes: [
            mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1'),
            mapel('k2', 'XI B', 'Fisika', 'g1', ['s2'], 'r2'),
            mapel('k3', 'XI A', 'Kimia', 'g2', ['s1'], 'r1'),
            mapel('k4', 'XI A', 'Matematika Genap', 'g1', ['s1'], 'r1', 'Genap')
        ],
        jadwal: [jadwal('j1', 'k1', 'r1')]
    });
    await masuk(page);
    await page.goto('/data.html');
    const cadangan = await unduhCadangan(page);
    for (const [slot, pesan] of [
        [jadwal('j2', 'k1', 'r1', '11:00', '10:00'), 'Jam selesai harus setelah jam mulai'],
        [jadwal('j2', 'k2', 'r2', '07:30', '08:30'), 'Jadwal bentrok untuk guru yang sama'],
        [jadwal('j2', 'k3', 'r1', '07:30', '08:30'), 'Jadwal bentrok untuk rombel yang sama']
    ]) {
        await imporCadangan(page, { ...cadangan, data: { ...cadangan.data, jadwal: [...cadangan.data.jadwal, slot] } });
        await expect(page.getByRole('alert')).toContainText(pesan);
        await page.reload();
        expect(JSON.parse(await page.locator('#js').inputValue()).jadwal).toEqual(cadangan.data.jadwal);
    }
    const presensiTerbalik = {
        id: 'ps1',
        k: 'k1',
        slot: 'j1',
        jam: { mulai: '09:00', selesai: '08:00' },
        tgl: '2026-11-02',
        data: {}
    };
    await imporCadangan(page, { ...cadangan, data: { ...cadangan.data, presensi: [presensiTerbalik] } });
    await expect(page.getByRole('alert')).toContainText('presensi[0].jam');

    cadangan.data.jadwal.push(jadwal('j2', 'k4', 'r1'), jadwal('j3', 'k2', 'r2', '08:00', '09:00'));
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('status')).toContainText('Data disimpan');
    expect(JSON.parse(await page.locator('#js').inputValue()).jadwal).toEqual(cadangan.data.jadwal);
});

test('beranda orang tua menampilkan nilai yang baru diberikan untuk jawaban paling lama', async ({ page, context }) => {
    const tugas = Array.from({ length: 6 }, (_, i) => ({
        id: 't' + i,
        k: 'k1',
        judul: i ? 'Latihan ' + i : 'Tugas yang baru dinilai',
        tenggat: waktu,
        max: 100
    }));
    await isi(page, {
        users: [...guru, ...siswa, { ...orangTua, anak: ['s1'] }],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
        tugas,
        kumpul: tugas.map((t, i) => ({
            id: 'p' + i,
            t: t.id,
            s: 's1',
            waktu: new Date(Date.parse(waktu) - 86_400_000 * (6 - i)).toISOString(),
            ...(i ? { st: 'sudah dinilai', nilai: 70 + i } : { st: 'terkumpul' })
        }))
    });
    await masuk(page, 'g1');
    await page.goto('/penilaian.html');
    await page.locator('#ts').selectOption('t0');
    await page.locator('[data-n=p0]').fill('95');
    await page.locator('[data-s=p0]').click();
    await expect(page.getByRole('status')).toContainText('Nilai Dina disimpan');

    const ortu = await context.newPage();
    await masuk(ortu, 'o1');
    const nilai = ortu.locator('#o-nilai > *');
    await expect(nilai).toHaveCount(5);
    await expect(nilai.first()).toContainText('Tugas yang baru dinilai');
    await expect(nilai.first()).toContainText('95');
    await expect(nilai.nth(1)).toContainText('Latihan 5');
});

test.describe('waktu lokal tugas, kuis, dan Laporan', () => {
    test.use({ timezoneId: 'Asia/Jakarta' });

    test('tenggat ISO mengikuti tanggal yang ditampilkan di laporan dan CSV', async ({ page, context }) => {
        await isi(page, {
            users: [...guru, ...siswa, { ...orangTua, anak: ['s1'] }],
            classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
            tugas: [{ id: 't1', k: 'k1', judul: 'Pecahan dini hari', tenggat: '2026-11-01T18:00:00.000Z', max: 100 }],
            kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'sudah dinilai', nilai: 87 }]
        });
        await masuk(page);
        await page.goto('/data.html');
        await imporCadangan(page, await unduhCadangan(page));
        await expect(page.getByRole('status')).toContainText('Data disimpan');

        const ortu = await context.newPage();
        await masuk(ortu, 'o1');
        await ortu.goto('/laporan.html');
        await ortu.locator('#ld').fill('2026-11-02');
        await ortu.locator('#ls').fill('2026-11-02');
        await expect(ortu.locator('#lh')).toContainText('Pecahan dini hari');
        await ortu.locator('#lm').selectOption('siswa');
        const baris = ortu.locator('#rows tr').filter({ hasText: 'Pecahan dini hari' });
        await expect(baris).toContainText(/2 Nov 2026.*01\.00/);
        expect(await bacaUnduhan(ortu, '#csv')).toContain('Pecahan dini hari');
        await ortu.locator('#ld').fill('2026-11-01');
        await ortu.locator('#ls').fill('2026-11-01');
        await expect(baris).toHaveCount(0);
    });

    test('laporan per siswa memberi label periode pada mapel semester lain', async ({ page }) => {
        await isi(
            page,
            {
                users: [...guru, ...siswa, { ...orangTua, anak: ['s1'] }],
                classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
                tugas: [{ id: 't1', k: 'k1', judul: 'Tugas Ganjil', tenggat: waktu, max: 100 }],
                kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'sudah dinilai', nilai: 80 }]
            },
            { ...set, sem: 'Genap' }
        );
        await masuk(page, 'o1');
        await page.goto('/laporan.html');
        await page.locator('#lm').selectOption('siswa');
        await expect(page.locator('#rows tr').filter({ hasText: 'Tugas Ganjil' })).toContainText(
            'XI A · Matematika (Ganjil 2026/2027)'
        );
    });

    test('waktu impor terisi di editor dan tetap sama saat judul tugas atau kuis diubah', async ({ page, context }) => {
        const buka = '2026-11-01T22:00:45+08:00',
            tutup = '2026-11-01T18:00:15.123Z';
        await isi(page, {
            users: [...guru, ...siswa],
            classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
            tugas: [{ id: 't1', k: 'k1', judul: 'Tugas lama', desk: 'Deskripsi', tenggat: tutup, max: 100 }],
            kuis: [
                {
                    id: 'q1',
                    k: 'k1',
                    judul: 'Kuis lama',
                    buka,
                    tutup,
                    durasi: 30,
                    soal: [{ q: 'Dua tambah dua?', o: ['2', '3', '4', '5'], a: 2 }]
                }
            ]
        });
        await masuk(page);
        await page.goto('/data.html');
        await imporCadangan(page, await unduhCadangan(page));
        await expect(page.getByRole('status')).toContainText('Data disimpan');

        const pengampu = await context.newPage();
        await pengampu.clock.setFixedTime(new Date('2026-12-01T03:00:00Z'));
        await masuk(pengampu, 'g1');
        await pengampu.goto('/tugas.html');
        await pengampu.locator('[data-e=t1]').click();
        await expect(pengampu.locator('#tg')).toHaveValue('2026-11-02T01:00');
        await pengampu.locator('#j').fill('Tugas diperbarui');
        await simpanForm(pengampu);
        await expect(pengampu.getByRole('status')).toContainText('Tugas disimpan');

        await pengampu.goto('/kuis.html');
        await pengampu.locator('[data-e=q1]').click();
        await expect(pengampu.locator('#bk')).toHaveValue('2026-11-01T21:00');
        await expect(pengampu.locator('#tt')).toHaveValue('2026-11-02T01:00');
        await pengampu.locator('#j').fill('Kuis diperbarui');
        await simpanForm(pengampu);
        await expect(pengampu.getByRole('status')).toContainText('Kuis diperbarui');

        await page.goto('/data.html');
        const data = (await unduhCadangan(page)).data;
        expect(data.tugas[0]).toMatchObject({ judul: 'Tugas diperbarui', tenggat: tutup });
        expect(data.kuis[0]).toMatchObject({ judul: 'Kuis diperbarui', buka, tutup });
    });
});

test('pengaktifan ulang semester memulihkan anggota rombel dan mempertahankan rapor', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1'), rombel('r2', 'XI B', ['s2'], 'g2')],
        classes: [
            mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1'),
            mapel('k2', 'XI A', 'Matematika Lanjut', 'g1', ['s1'], 'r1', 'Genap'),
            mapel('k3', 'XI B', 'Fisika Lanjut', 'g2', ['s2'], 'r2', 'Genap')
        ],
        tugas: [{ id: 't1', k: 'k1', judul: 'Tugas Ganjil', tenggat: waktu, max: 100 }],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'sudah dinilai', nilai: 88 }],
        presensi: [{ id: 'ps1', k: 'k1', tgl: '2026-11-02', data: { s1: 'H' } }]
    });
    await masuk(page);
    await gantiSemester(page, 'Genap');
    await page.goto('/rombel.html');
    await page.locator('[data-e=r2]').click();
    await page.locator('#swl input[value=s1]').check();
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('XI B disimpan dengan 2 siswa');

    await gantiSemester(page, 'Ganjil');
    await page.goto('/rapor.html');
    await page.locator('#rr').selectOption('r1');
    await expect(page.locator('#sw')).toHaveValue('s1');
    await expect(page.locator('#rows tr').filter({ hasText: 'Matematika' })).toContainText('88');
    await page.goto('/rombel.html');
    await page.locator('[data-e=r1]').click();
    await expect(page.locator('#swl input[value=s1]')).toBeChecked();
    await page.locator('#nama').fill('XI A Revisi');
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('XI A Revisi disimpan dengan 1 siswa');
    await page.goto('/rapor.html');
    await expect(page.locator('#rows tr').filter({ hasText: 'Matematika' })).toContainText('88');
    await expect(page.locator('#rp dd[data-teks=hadir]')).toHaveText('100% dari 1 pertemuan');

    await gantiSemester(page, 'Genap');
    await page.goto('/rapor.html');
    await page.locator('#rr').selectOption('r2');
    await expect(page.locator('#sw option')).toHaveCount(2);
    await page.locator('#sw').selectOption('s1');
    await expect(page.locator('#rows')).toContainText('Fisika Lanjut');
});

test('semester lama tanpa daftar anggota tersimpan memulihkan kelas dari riwayat mapel', async ({ page }) => {
    await isi(
        page,
        {
            users: [...guru, ...siswa],
            rombel: [rombel('r1', 'XI A', [], 'g1'), rombel('r2', 'XI B', ['s1', 's2'], 'g2')],
            classes: [
                mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1'),
                mapel('k2', 'XI B', 'Fisika', 'g2', ['s1', 's2'], 'r2', 'Genap')
            ]
        },
        { ...set, sem: 'Genap' }
    );
    await masuk(page);
    await gantiSemester(page, 'Ganjil');
    await page.goto('/rombel.html');
    await page.locator('[data-e=r1]').click();
    await expect(page.locator('#swl input[value=s1]')).toBeChecked();
    await page.locator('#f [data-tutup]').click();
    await page.locator('[data-e=r2]').click();
    await expect(page.locator('#swl input[value=s1]')).not.toBeChecked();
    await expect(page.locator('#swl input[value=s2]')).toBeChecked();
});

test('perpindahan rombel mapel yang sudah dinilai ditolak tanpa mengubah riwayat siswa asal', async ({
    page,
    context
}) => {
    await isi(page, {
        users: [...guru, ...siswa],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1'), rombel('r2', 'XI B', ['s2'], 'g2')],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1')],
        tugas: [{ id: 't1', k: 'k1', judul: 'Tugas sudah dinilai', tenggat: waktu, max: 100 }],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'sudah dinilai', nilai: 91 }]
    });
    await masuk(page);
    await page.goto('/kelas.html');
    await page.locator('[data-e=k1]').click();
    await page.locator('#rb').selectOption('r2');
    await simpanForm(page);
    await expect(page.getByRole('alert')).toContainText('sudah punya riwayat belajar');
    await expect(page.locator('#rb')).toBeFocused();
    const tabSiswa = await context.newPage();
    await masuk(tabSiswa, 's1');
    await tabSiswa.goto('/rapor.html');
    await expect(tabSiswa.locator('#rows tr').filter({ hasText: 'Matematika' })).toContainText('91');
    await tabSiswa.goto('/riwayat.html');
    await expect(tabSiswa.locator('#rows')).toContainText('Tugas sudah dinilai');
});

test('impor menolak dua percobaan untuk kuis dan siswa yang sama meski ID berbeda', async ({ page }) => {
    const tutup = '2026-11-02T01:30:00.000Z';
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
        kuis: [
            {
                id: 'q1',
                k: 'k1',
                judul: 'Kuis',
                buka: waktu,
                tutup,
                durasi: 20,
                soal: [{ q: '1 + 1?', o: ['2', '3', '4', '5'], a: 0 }]
            }
        ],
        kuisJ: [{ id: 'j1', q: 'q1', s: 's1', mulai: waktu, selesai: tutup, jawab: [0], urut: [0], skor: 100 }]
    });
    await masuk(page);
    await page.goto('/data.html');
    const tersimpan = await page.locator('#js').inputValue(),
        cadangan = JSON.parse(tersimpan);
    cadangan.kuisJ.push({ ...cadangan.kuisJ[0], id: 'j2', jawab: [1], skor: 0 });
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('alert')).toContainText(
        'Satu siswa hanya boleh memiliki satu percobaan untuk kuis yang sama'
    );
    await page.reload();
    await expect(page.locator('#js')).toHaveValue(tersimpan);
});

test('periode mapel yang punya rekam akademik tetap tercatat di rapor asal', async ({ page, context }) => {
    const lama = mapel('k1', 'XI A', 'Matematika lama', 'g1', ['s1'], 'r1');
    delete lama.sem;
    delete lama.tahun;
    await isi(page, {
        users: [...guru, ...siswa],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1')],
        classes: [lama, mapel('k2', 'XI A', 'Sejarah', 'g1', ['s1'], 'r1', 'Genap')],
        tugas: [{ id: 't1', k: 'k1', judul: 'Tugas lama', tenggat: waktu, max: 100 }],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'sudah dinilai', nilai: 88 }],
        presensi: [{ id: 'ps1', k: 'k1', tgl: '2026-11-02', data: { s1: 'H' } }]
    });
    await masuk(page);
    await gantiSemester(page, 'Genap');
    await page.goto('/kelas.html');
    await page.locator('#fsm').selectOption('');
    await page.locator('[data-e=k1]').click();
    await expect(page.locator('#sm')).toHaveValue('Ganjil');
    await page.locator('#sm').selectOption('Genap');
    await simpanForm(page);
    await expect(page.getByRole('alert')).toContainText('sudah punya riwayat belajar');
    await expect(page.locator('#sm')).toBeFocused();

    const tabSiswa = await context.newPage();
    await masuk(tabSiswa, 's1');
    await tabSiswa.goto('/rapor.html');
    const nilaiLama = tabSiswa.locator('#rows tr').filter({ hasText: 'Matematika lama' });
    await expect(nilaiLama).toHaveCount(0);
    await tabSiswa.locator('#sm').selectOption('2026/2027|Ganjil');
    await expect(nilaiLama).toContainText('88');
    await expect(tabSiswa.locator('#rp dd[data-teks=hadir]')).toHaveText('100% dari 1 pertemuan');
});

test('nama dan akses wali rapor mengikuti semester termasuk saat semester lama diaktifkan ulang', async ({
    page,
    context
}) => {
    await isi(page, {
        users: [...guru, ...siswa, orangTua],
        rombel: [rombel('r1', 'XI A', ['s1'], 'g1')],
        classes: [
            mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1'),
            mapel('k2', 'XI A', 'Matematika Lanjut', 'g2', ['s1'], 'r1', 'Genap')
        ]
    });
    await masuk(page);
    await gantiSemester(page, 'Genap');
    await page.goto('/rombel.html');
    await page.locator('[data-e=r1]').click();
    await page.locator('#wl').selectOption('g2');
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('Kelas XI A disimpan');
    await page.goto('/pengguna.html');
    await page.locator('[data-e=g1]').click();
    await expect(page.locator('#r')).toBeDisabled();
    await expect(page.locator('#rp')).toContainText('wali kelas XI A');

    const ortu = await context.newPage();
    await masuk(ortu, 'o1');
    await ortu.goto('/rapor.html');
    const wali = ortu.locator('#rp dd[data-teks=wali]');
    await expect(wali).toHaveText('Pak Budi');
    await ortu.locator('#sm').selectOption('2026/2027|Ganjil');
    await expect(wali).toHaveText('Bu Sari');

    const waliBaru = await context.newPage();
    await masuk(waliBaru, 'g2');
    await waliBaru.goto('/rapor.html');
    await expect(waliBaru.locator('#rp')).toBeVisible();
    await waliBaru.locator('#sm').selectOption('2026/2027|Ganjil');
    await expect(waliBaru.locator('#rk0')).toContainText('Anda belum menjadi wali kelas pada semester Ganjil');
    const waliLama = await context.newPage();
    await masuk(waliLama, 'g1');
    await waliLama.goto('/rapor.html');
    await waliLama.locator('#sm').selectOption('2026/2027|Ganjil');
    await expect(waliLama.locator('#ct')).toBeVisible();

    await gantiSemester(page, 'Ganjil');
    await ortu.reload();
    await expect(wali).toHaveText('Bu Sari');
    await gantiSemester(page, 'Genap');
    await ortu.reload();
    await expect(wali).toHaveText('Bu Sari');
    await ortu.locator('#sm').selectOption('2026/2027|Genap');
    await expect(wali).toHaveText('Pak Budi');
});

test('perubahan wali di data lama yang sudah Genap mempertahankan wali Ganjil', async ({ page }) => {
    await isi(
        page,
        {
            users: [...guru, ...siswa],
            rombel: [rombel('r1', 'XI A', ['s1'], 'g1')],
            classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1')]
        },
        { ...set, sem: 'Genap' }
    );
    await masuk(page);
    await page.goto('/rombel.html');
    await page.locator('[data-e=r1]').click();
    await page.locator('#wl').selectOption('g2');
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('Kelas XI A disimpan');
    await page.goto('/rapor.html');
    await page.locator('#sm').selectOption('2026/2027|Ganjil');
    await expect(page.locator('#rp dd[data-teks=wali]')).toHaveText('Bu Sari');
});

test('impor menolak jawaban dengan pasangan siswa dan tugas yang sama', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
        tugas: [{ id: 't1', k: 'k1', judul: 'Tugas tunggal', tenggat: waktu, max: 100 }],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'sudah dinilai', nilai: 80 }]
    });
    await masuk(page);
    await page.goto('/data.html');
    const tersimpan = await page.locator('#js').inputValue(),
        cadangan = JSON.parse(tersimpan);
    cadangan.kumpul.push({ ...cadangan.kumpul[0], id: 'p2', nilai: 20 });
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('alert')).toContainText(
        'Satu siswa hanya boleh memiliki satu jawaban untuk tugas yang sama'
    );
    await expect(page.locator('#js')).toHaveValue(tersimpan);
    await page.reload();
    await expect(page.locator('#js')).toHaveValue(tersimpan);
});

test('impor menolak nilai pecahan yang tidak bisa disunting di Penilaian', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
        tugas: [{ id: 't1', k: 'k1', judul: 'Tugas tunggal', tenggat: waktu, max: 100 }],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'sudah dinilai', nilai: 80 }]
    });
    await masuk(page);
    await page.goto('/data.html');
    const tersimpan = await page.locator('#js').inputValue(),
        cadangan = JSON.parse(tersimpan);
    cadangan.kumpul[0].nilai = 85.5;
    await imporCadangan(page, cadangan);
    await expect(page.getByRole('alert')).toContainText('kumpul[0].nilai');
    await expect(page.locator('#js')).toHaveValue(tersimpan);
});

test('pemulihan cadangan parsial melaporkan jumlah berkas yang ada dan lampiran yang hilang', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
        materi: [{ id: 'm1', k: 'k1', judul: 'Modul belum tersedia', jenis: 'berkas', src: 'modul.pdf', done: [] }],
        tugas: [{ id: 't1', k: 'k1', judul: 'Soal', tenggat: waktu, max: 100, file: 'soal.pdf' }]
    });
    await masuk(page);
    await page.goto('/data.html');
    const data = JSON.parse(await page.locator('#js').inputValue());
    await imporCadangan(page, { format: 'elma-cadangan', versi: 1, data, berkas: [] });
    await expect(page.getByRole('status')).toContainText('0 berkas dipulihkan. 2 lampiran tidak tersedia di cadangan.');
    await imporCadangan(page, {
        format: 'elma-cadangan',
        versi: 1,
        data,
        berkas: [{ id: 't1', isi: Buffer.from('Isi soal').toString('base64') }]
    });
    await expect(page.getByRole('status')).toContainText('1 berkas dipulihkan. 1 lampiran tidak tersedia di cadangan.');
    expect(await page.evaluate(async () => (await fget('t1')).text())).toBe('Isi soal');
});

test('cadangan lengkap memulihkan lampiran dan foto setelah reset serta menolak paket rusak', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
        materi: [{ id: 'm1', k: 'k1', judul: 'Modul latihan', jenis: 'berkas', src: 'modul.docx', done: [] }],
        tugas: [{ id: 't1', k: 'k1', judul: 'Latihan', tenggat: waktu, max: 100, file: 'soal.docx' }],
        kumpul: [{ id: 'p1', t: 't1', s: 's1', file: 'jawaban.docx', fileId: 'b1', waktu, st: 'terkumpul' }]
    });
    await page.evaluate(async () => {
        for (const [id, isi] of [
            ['m1', 'isi modul'],
            ['t1', 'isi soal'],
            ['b1', 'isi jawaban']
        ])
            await fput(id, new Blob([isi], { type: 'application/octet-stream' }));
        const foto = Uint8Array.from(
            atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xb4sAAAAASUVORK5CYII='),
            c => c.charCodeAt(0)
        );
        await fput('av:s1', new Blob([foto], { type: 'image/png' }));
    });
    await masuk(page);
    await page.goto('/data.html');
    const paket = await unduhCadangan(page);
    expect(paket.berkas.map(b => b.id).sort()).toEqual(['av:s1', 'b1', 'm1', 't1']);

    const rusak = structuredClone(paket);
    rusak.berkas.find(b => b.id === 'm1').isi = '!';
    rusak.data.materi[0].judul = 'Tidak boleh tersimpan';
    await imporCadangan(page, rusak);
    await expect(page.getByRole('alert')).toContainText('Data sebelumnya tetap tersimpan');
    await expect(page.locator('#js')).toHaveValue(/Modul latihan/);
    expect(await page.evaluate(async () => (await fget('m1')).text())).toBe('isi modul');

    const gagalSimpan = structuredClone(paket);
    gagalSimpan.data.materi[0].judul = 'Data pengganti';
    gagalSimpan.berkas.find(b => b.id === 'm1').isi = Buffer.from('berkas pengganti').toString('base64');
    await page.evaluate(() => {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (this === localStorage && key === K) {
                Storage.prototype.setItem = setItem;
                throw new DOMException('Penyimpanan penuh', 'QuotaExceededError');
            }
            return setItem.call(this, key, value);
        };
    });
    await imporCadangan(page, gagalSimpan);
    await expect(page.getByRole('alert')).toContainText('Data gagal disimpan');
    await page.reload();
    await expect(page.locator('#js')).toHaveValue(/Modul latihan/);
    expect(await page.evaluate(async () => (await fget('m1')).text())).toBe('isi modul');

    await page.locator('#kos').click();
    await konfirmasi(page);
    await expect(page.getByRole('status')).toContainText('Semua data dikosongkan');
    expect(await page.evaluate(() => fget('m1').then(b => !!b))).toBe(false);
    await imporCadangan(page, paket);
    await expect(page.getByRole('status')).toContainText('4 berkas dipulihkan');
    await expect(page.getByRole('status')).not.toContainText('lampiran tidak tersedia');
    await page.reload();
    expect(
        await page.evaluate(async () => {
            const lampiran = await Promise.all(['m1', 't1', 'b1'].map(async id => (await fget(id)).text()));
            return [...lampiran, (await fget('av:s1')).type];
        })
    ).toEqual(['isi modul', 'isi soal', 'isi jawaban', 'image/png']);
    await expect(page.locator('#js')).not.toHaveValue(/ruangBerkas/);
});

test('jadwal ikut pindah rombel dan perubahan periode yang bentrok ditolak', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa],
        rombel: [rombel('r1', 'XI A', ['s1']), rombel('r2', 'XI B', ['s2'])],
        classes: [
            mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1'),
            mapel('k2', 'XI A', 'Fisika', 'g1', ['s1'], 'r1', 'Genap'),
            mapel('k3', 'XI A', 'Biologi', 'g2', ['s1'], 'r1')
        ],
        jadwal: [jadwal('j1', 'k1', 'r1'), jadwal('j2', 'k2', 'r1', '07:30', '08:30')]
    });
    await masuk(page);
    await page.goto('/kelas.html');
    await page.locator('[data-e=k1]').click();
    await page.locator('#rb').selectOption('r2');
    await simpanForm(page);
    await expect(page.getByRole('status')).toContainText('Siswa kelas XI B otomatis terdaftar');
    await page.goto('/jadwal.html');
    await page.locator('#rs').selectOption('r2');
    await expect(page.locator('#jd')).toContainText('Matematika');
    await page.locator('[data-e=j1]').click();
    await expect(page.locator('#kk')).toHaveValue('k1');
    await page.goto('/jadwal.html');
    await page.locator('#rs').selectOption('r1');
    await expect(page.locator('#jd')).not.toContainText('Matematika');

    await page.goto('/kelas.html');
    await page.locator('#fsm').selectOption('');
    await page.locator('[data-e=k2]').click();
    await page.locator('#sm').selectOption('Ganjil');
    await simpanForm(page);
    await expect(page.getByRole('alert')).toContainText('Bu Sari sudah mengajar Matematika di XI B');
    await expect(page.locator('#sm')).toBeFocused();
    expect(
        await page.evaluate(() => [db.jadwal.find(j => j.id === 'j1').r, db.classes.find(k => k.id === 'k2').sem])
    ).toEqual(['r2', 'Genap']);
});

test('tab dengan akun yang telah dihapus diakhiri otomatis', async ({ page, context }) => {
    await isi(page, { users: siswa });
    const tabSiswa = await context.newPage();
    await masuk(tabSiswa, 's2');
    await tabSiswa.goto('/profil.html');
    await masuk(page);
    await page.goto('/pengguna.html');
    await page.locator('[data-d=s2]').click();
    await konfirmasi(page);
    await expect(page.getByRole('status')).toContainText('Raka dihapus');
    await expect(tabSiswa).toHaveURL(/index\.html/);
    await expect(tabSiswa.locator('#mt')).toContainText('Akun ini sudah dihapus');
    await tabSiswa.goto('/profil.html');
    await expect(tabSiswa).toHaveURL(/index\.html/);
});

test('wali kelas arsip tidak dapat dihapus dan tetap tercantum di rapor', async ({ page, context }) => {
    const tahun = '2025/2026';
    await isi(page, {
        users: [...guru, ...siswa, orangTua],
        rombel: [rombel('r0', 'X A', ['s1'], 'g2', tahun)],
        classes: [mapel('k0', 'X A', 'Fisika Arsip', 'g1', ['s1'], 'r0', 'Ganjil', tahun)]
    });
    await masuk(page);
    await page.goto('/pengguna.html');
    await page.locator('[data-d=g2]').click();
    await expect(page.getByRole('alert')).toContainText('Pak Budi masih tercatat sebagai wali kelas X A (2025/2026)');
    await expect(page.locator('[data-e=g2]')).toBeVisible();
    const ortu = await context.newPage();
    await masuk(ortu, 'o1');
    await ortu.goto('/rapor.html');
    await ortu.locator('#sm').selectOption(tahun + '|Ganjil');
    await expect(ortu.locator('#rp dd[data-teks=wali]')).toHaveText('Pak Budi');
});

test('notifikasi alpa membuka anak, semester, dan pertemuan yang dirujuk', async ({ page }) => {
    await isi(page, {
        users: [...guru, ...siswa, orangTua],
        classes: [
            mapel('k1', 'XI A', 'Fisika Arsip', 'g1', ['s2'], undefined, 'Genap'),
            mapel('k2', 'XI A', 'Matematika Aktif', 'g1', ['s2'])
        ],
        presensi: [
            {
                id: 'ps1',
                k: 'k1',
                tgl: '2027-01-11',
                topik: 'Pertemuan alpa',
                data: { s2: 'A' },
                ket: { s2: 'Tanpa kabar' }
            },
            { id: 'ps2', k: 'k1', tgl: '2027-01-11', topik: 'Pertemuan lain', data: { s2: 'H' } }
        ],
        notif: [
            {
                id: 'n1',
                to: 'o1',
                pesan: 'Raka tercatat alpa di Fisika Arsip',
                ke: 'presensi',
                k: 'k1',
                anak: 's2',
                pertemuan: 'ps1',
                baca: false,
                t: waktu
            },
            {
                id: 'n2',
                to: 'o1',
                pesan: 'Raka tercatat alpa (tidak hadir tanpa keterangan) di Fisika Arsip',
                ke: 'presensi',
                k: 'k1',
                baca: false,
                t: waktu
            }
        ]
    });
    await masuk(page, 'o1');
    const buka = async id => {
        await page.goto('/notifikasi.html');
        await page.locator('#nl [data-nb=' + id + ']').click();
        await expect(page.locator('#ak')).toHaveValue('s2');
        await expect(page.locator('#psm')).toHaveValue('2026/2027|Genap');
        await expect(page.getByRole('dialog', { name: 'Detail Pertemuan' })).toBeVisible();
    };
    await buka('n1');
    await expect(page.locator('.dpi[open]')).toContainText('Tanpa kabar');
    await buka('n2');
    await expect(page.getByRole('dialog', { name: 'Detail Pertemuan' })).toContainText('Pertemuan alpa');
});

test.describe('perbaikan hasil uji skenario', () => {
    test.skip(({ isMobile }) => isMobile, 'aturan data, cukup diuji di desktop');

    test('impor CSV memakai aturan NIS, nomor HP, dan hubungan yang sama dengan form', async ({ page }) => {
        await masuk(page);
        await page.goto('/pengguna.html');
        const csvAkun = [
            'nama;username;password;peran;nis;anak;hubungan;hp;email',
            'Dina;dina;sandi123;siswa;2425001;;;;dina@sekolah.sch.id',
            'Raka;raka;sandi123;siswa;2425001;;;;',
            'Bu Rina;rina;sandi123;ortu;;dina;ibu;12;',
            'Pak Joko;joko;sandi123;ortu;;dina;paman;081234567890;',
            'Sari;sari;sandi123;siswa;2425002;;;;bukan-email'
        ].join('\n');
        await page
            .locator('#impf')
            .setInputFiles({ name: 'akun.csv', mimeType: 'text/csv', buffer: Buffer.from(csvAkun) });
        await expect(page.locator('#hij')).toContainText('1 akun dibuat. 4 baris gagal.');
        await expect(page.locator('#hil')).toContainText('email tidak valid');
        await expect(page.locator('#hil')).toContainText('NIS 2425001 sudah dipakai akun lain');
        await expect(page.locator('#hil')).toContainText('nomor HP tidak valid');
        await expect(page.locator('#hil')).toContainText('kolom hubungan harus ayah, ibu, atau wali');
    });

    test('materi dari halaman Materi mengirim notifikasi ke anggota mapel', async ({ page }) => {
        await isi(page, { users: [...guru, ...siswa], classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])] });
        await masuk(page, 'g1');
        await page.goto('/materi.html');
        await page.getByRole('button', { name: '+ Tambah materi' }).click();
        await page.locator('#j').fill('  Video pecahan  ');
        await page.locator('#jn').selectOption('tautan');
        await page.locator('#ur').fill('https://example.com/pecahan');
        await page.getByRole('button', { name: 'Simpan materi' }).click();
        await expect(page.getByRole('status')).toContainText('Materi ditambahkan');
        const hasil = await page.evaluate(() => ({
            judul: db.materi[0].judul,
            notif: db.notif.map(n => [n.to, n.pesan])
        }));
        expect(hasil.judul).toBe('Video pecahan');
        expect(hasil.notif).toContainEqual(['s1', 'Materi baru: Video pecahan']);
    });

    test('presensi baru hanya bisa dicatat pada hari jadwalnya', async ({ page }) => {
        await isi(page, {
            users: [...guru, ...siswa],
            rombel: [rombel('r1', 'XI A', ['s1'], 'g1')],
            classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'], 'r1')],
            jadwal: [jadwal('j1', 'k1', 'r1')]
        });
        await masuk(page, 'g1');
        await page.goto('/presensi.html');
        await page.locator('#pjl button').click();
        const awal = await page.locator('#tg').inputValue();
        await page.locator('#tg').fill('2026-11-03'); // Selasa, jadwalnya Senin
        await expect(page.getByRole('alert')).toContainText('Jadwal ini hari Senin');
        await expect(page.locator('#tg')).toHaveValue(awal);
        await page.locator('#tg').fill('2026-11-02'); // Senin
        await expect(page.locator('#pfw')).toContainText('Senin, 2 November 2026');
    });

    test('rapor memberi nama kelas pada mapel bernama sama setelah pindah rombel', async ({ page }) => {
        await isi(page, {
            users: [...guru, ...siswa],
            rombel: [rombel('r1', 'XI A', [], 'g1'), rombel('r2', 'XI B', ['s1'], 'g2')],
            classes: [
                mapel('k1', 'XI A', 'Matematika', 'g1', [], 'r1'),
                mapel('k2', 'XI B', 'Matematika', 'g2', ['s1'], 'r2')
            ],
            tugas: [{ id: 't1', k: 'k1', judul: 'Pecahan', tenggat: waktu, max: 100 }],
            kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'sudah dinilai', nilai: 80 }]
        });
        await masuk(page, 's1');
        await page.goto('/rapor.html');
        await expect(page.locator('#rp')).toContainText('Matematika (XI A)');
        await expect(page.locator('#rp')).toContainText('Matematika (XI B)');
    });

    test('simpan nilai menolak nilai di luar 0 sampai maksimal walau kolom diisi tanpa mengetik', async ({ page }) => {
        await isi(page, {
            users: [...guru, ...siswa],
            classes: [mapel('k1', 'XI A', 'Matematika', 'g1', ['s1'])],
            tugas: [{ id: 't1', k: 'k1', judul: 'Pecahan', tenggat: waktu, max: 100 }],
            kumpul: [{ id: 'p1', t: 't1', s: 's1', waktu, st: 'terkumpul' }]
        });
        await masuk(page, 'g1');
        await page.goto('/penilaian.html?t=t1');
        for (const nilai of ['150', '85.5']) {
            await page.locator('[data-n]').evaluate((el, v) => (el.value = v), nilai);
            await page.locator('[data-s]').click();
            await expect(page.getByRole('alert')).toContainText('bilangan bulat 0 sampai 100');
        }
        await page.locator('[data-n]').evaluate(el => (el.value = '150'));
        await page.locator('#sa').click();
        await expect(page.getByRole('alert')).toContainText('bilangan bulat 0 sampai 100');
        expect(await page.evaluate(() => db.kumpul[0].nilai ?? null)).toBeNull();
    });

    test('memindahkan siswa antar-rombel menyebutkan siapa yang dipindahkan', async ({ page }) => {
        await isi(page, {
            users: [...guru, ...siswa],
            rombel: [rombel('r1', 'XI A', ['s1'], 'g1'), rombel('r2', 'XI B', [], 'g2')]
        });
        await masuk(page);
        await page.goto('/rombel.html');
        await page.locator('[data-e=r2]').click();
        await page.locator('input[value=s1]').check();
        await simpanForm(page);
        await expect(page.getByRole('status')).toContainText('Dipindahkan ke kelas ini: Dina (dari XI A)');
    });
});
