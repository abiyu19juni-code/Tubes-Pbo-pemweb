/* Pemilih tanggal bersama. Perubahan di dialog baru diterapkan setelah dikonfirmasi. */
const formatHariKalender = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'UTC' });
const tanggalISO = t => t.toISOString().slice(0, 10);
const tanggalUTC = s => new Date(s + 'T00:00:00Z');
const geserHari = (t, n) => {
    const berikut = new Date(t);
    berikut.setUTCDate(t.getUTCDate() + n);
    return berikut;
};
const pilihTanggal = (kolom, tombol) => {
    const pakaiJam = kolom.type === 'datetime-local',
        [tanggalAwal, jamAwal] = kolom.value.split('T'),
        hariIni = new Date().toLocaleDateString('sv'),
        jamIni = new Date().toTimeString().slice(0, 5),
        min = kolom.min.slice(0, 10) || '0001-01-01',
        maks = kolom.max.slice(0, 10) || '9999-12-31',
        boleh = s => s >= min && s <= maks;
    let dipilih = tanggalAwal,
        kursor = tanggalUTC(dipilih && boleh(dipilih) ? dipilih : [min, hariIni, maks].sort()[1]);
    const lapis = document.createElement('div');
    lapis.className = 'qo kalender-lapis';
    lapis.innerHTML = `
        <div class="qb kalender-dialog" role="dialog" aria-modal="true" aria-labelledby="judul-kalender">
            <h2 id="judul-kalender"></h2>
            <div class="kalender-bulan">
                <button type="button" class="s" data-geser="-1" aria-label="Bulan sebelumnya">${ic('kiri')}</button>
                <select aria-label="Bulan" data-bulan></select>
                <input type="number" aria-label="Tahun" min="1" max="9999" data-tahun>
                <button type="button" class="s" data-geser="1" aria-label="Bulan berikutnya">${ic('kanan')}</button>
            </div>
            <div class="kalender-grid" aria-hidden="true">
                <span>Sen</span><span>Sel</span><span>Rab</span><span>Kam</span><span>Jum</span><span>Sab</span><span>Min</span>
            </div>
            <div class="kalender-grid" role="group" aria-label="Tanggal" data-tanggal></div>
            <div class="kalender-waktu">
                <button type="button" class="s" data-hari-ini>Hari ini</button>
                <label data-label-jam hidden>Jam <input type="time" aria-describedby="pesan-kalender" data-jam></label>
            </div>
            <p id="pesan-kalender" class="mut" role="status"></p>
            <div class="kalender-aksi">
                <button type="button" class="s" data-hapus-tanggal hidden>Kosongkan</button>
                <button type="button" class="s" data-batal-tanggal>Batal</button>
                <button type="button" data-konfirmasi-tanggal>Konfirmasi</button>
            </div>
        </div>`;
    const tanggal = $('[data-tanggal]', lapis),
        bulan = $('[data-bulan]', lapis),
        tahun = $('[data-tahun]', lapis),
        jam = $('[data-jam]', lapis),
        pesan = $('#pesan-kalender', lapis),
        konfirmasi = $('[data-konfirmasi-tanggal]', lapis),
        sebelumnya = $('[data-geser="-1"]', lapis),
        berikutnya = $('[data-geser="1"]', lapis);
    $('#judul-kalender', lapis).textContent = tombol.getAttribute('aria-label').replace('Buka kalender', 'Pilih');
    const namaBulan = new Intl.DateTimeFormat('id-ID', { month: 'long', timeZone: 'UTC' });
    for (let i = 0; i < 12; i++) bulan.add(new Option(namaBulan.format(Date.UTC(2026, i)), i));
    $('[data-label-jam]', lapis).hidden = !pakaiJam;
    $('[data-hapus-tanggal]', lapis).hidden = kolom.required;
    $('[data-hari-ini]', lapis).disabled = !boleh(hariIni);
    jam.value = jamAwal || jamIni;
    const ringkasan = () => {
        const nilai = dipilih ? dipilih + (pakaiJam ? 'T' + jam.value : '') : '',
            valid = nilai
                ? boleh(dipilih) &&
                  (!pakaiJam || !!jam.value) &&
                  (!kolom.min || nilai >= kolom.min) &&
                  (!kolom.max || nilai <= kolom.max)
                : !kolom.required;
        konfirmasi.disabled = !valid;
        pesan.textContent = !dipilih
            ? kolom.required
                ? 'Pilih tanggal.'
                : 'Tanggal belum dipilih.'
            : valid
              ? formatHariKalender.format(tanggalUTC(dipilih)) + (pakaiJam ? ' · ' + jam.value : '')
              : 'Pilih tanggal dan waktu dalam rentang yang tersedia.';
        return valid ? nilai : null;
    };
    const gambar = (fokus = false) => {
        const awal = new Date(kursor);
        awal.setUTCDate(1);
        const akhir = new Date(awal);
        akhir.setUTCMonth(akhir.getUTCMonth() + 1, 0);
        bulan.value = kursor.getUTCMonth();
        tahun.value = kursor.getUTCFullYear();
        sebelumnya.disabled = tanggalISO(awal) <= min;
        berikutnya.disabled = tanggalISO(akhir) >= maks;
        const isi = Array.from({ length: (awal.getUTCDay() + 6) % 7 }, () => document.createElement('span'));
        let fokusHari;
        for (let i = 1; i <= akhir.getUTCDate(); i++) {
            const t = geserHari(awal, i - 1),
                iso = tanggalISO(t),
                hari = document.createElement('button');
            hari.className = 's';
            hari.type = 'button';
            hari.dataset.hari = iso;
            hari.textContent = i;
            hari.disabled = !boleh(iso);
            hari.tabIndex = -1;
            hari.setAttribute('aria-label', formatHariKalender.format(t));
            hari.setAttribute('aria-pressed', String(iso === dipilih));
            if (iso === hariIni) hari.setAttribute('aria-current', 'date');
            if (!hari.disabled && (!fokusHari || iso === tanggalISO(kursor))) fokusHari = hari;
            isi.push(hari);
        }
        if (fokusHari) fokusHari.tabIndex = 0;
        tanggal.replaceChildren(...isi);
        ringkasan();
        if (fokus) (fokusHari || bulan).focus();
    };
    const ubahBulan = (b, y) => {
        const t = new Date(kursor);
        t.setUTCFullYear(y, b, 1);
        kursor = t;
        gambar();
    };
    const tutup = () => {
        lapis.remove();
        lepas();
    };
    document.body.append(lapis);
    const lepas = trap(lapis, tutup);
    lapis.onclick = e => {
        if (e.target === lapis || e.target.closest('[data-batal-tanggal]')) return tutup();
        const hari = e.target.closest('[data-hari]'),
            geser = e.target.closest('[data-geser]');
        if (geser) {
            ubahBulan(kursor.getUTCMonth() + Number(geser.dataset.geser), kursor.getUTCFullYear());
            if (geser.disabled) bulan.focus();
        } else if (hari || e.target.closest('[data-hari-ini]')) {
            dipilih = hari ? hari.dataset.hari : hariIni;
            kursor = tanggalUTC(dipilih);
            gambar(true);
        } else if (e.target.closest('[data-hapus-tanggal]')) {
            dipilih = '';
            gambar();
        } else if (e.target === konfirmasi) {
            const nilai = ringkasan();
            if (nilai === null) return;
            tutup();
            if (nilai === kolom.value) return;
            kolom.value = nilai;
            kolom.dispatchEvent(new Event('input', { bubbles: true }));
            kolom.dispatchEvent(new Event('change', { bubbles: true }));
            // Perubahan terkonfirmasi berasal dari pengguna meski event nilainya dibuat lewat JavaScript.
            if (kolom.form?.classList.contains('modal')) kolom.form.berubah = true;
        }
    };
    bulan.onchange = () => ubahBulan(Number(bulan.value), kursor.getUTCFullYear());
    tahun.onchange = () => {
        if (tahun.value && tahun.validity.valid) ubahBulan(kursor.getUTCMonth(), Number(tahun.value));
    };
    jam.oninput = ringkasan;
    tanggal.onkeydown = e => {
        const arah = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
        if (!arah || !e.target.dataset.hari) return;
        e.preventDefault();
        const tujuan = geserHari(tanggalUTC(e.target.dataset.hari), arah);
        if (boleh(tanggalISO(tujuan))) {
            kursor = tujuan;
            gambar(true);
        }
    };
    gambar(true);
};
const pasangKalender = () =>
    $$('[data-kalender]').forEach(kolom => {
        const tombol = document.createElement('button'),
            // tanda wajib (*) diberi aria-hidden, jadi tidak ikut dibacakan di nama tombol
            label = [...kolom.labels[0].childNodes]
                .filter(n => !(n.nodeType === 1 && n.getAttribute('aria-hidden') === 'true'))
                .map(n => n.textContent)
                .join('')
                .trim();
        tombol.type = 'button';
        tombol.className = 's kalender-buka';
        tombol.setAttribute('aria-label', 'Buka kalender ' + label);
        tombol.setAttribute('aria-haspopup', 'dialog');
        tombol.title = 'Buka kalender';
        tombol.innerHTML = ic('jadwal');
        kolom.after(tombol);
        tombol.onclick = () => pilihTanggal(kolom, tombol);
        kolom.addEventListener('keydown', e => {
            if (e.key === 'F4' || (e.altKey && e.key === 'ArrowDown')) {
                e.preventDefault();
                pilihTanggal(kolom, tombol);
            }
        });
    });
