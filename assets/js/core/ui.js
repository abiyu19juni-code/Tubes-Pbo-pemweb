/* Komponen tampilan bersama: mesin templat (data -> HTML), animasi muncul, modal & dialog konfirmasi, area unggah, toast, ikon, warna mapel, kartu kelas */
// Grafik batang & batang progres mulai dari nol, lalu tumbuh saat pertama kali terlihat di layar (bukan saat halaman dimuat)
const io = 'IntersectionObserver' in window && new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target) } }), { threshold: .3 });
const reveal = () => $$('.chart,.pb').forEach(e => io ? io.observe(e) : e.classList.add('seen'));
// Kurung fokus Tab di dalam el dan panggil tutup() saat Escape; mengembalikan fungsi pelepas yang memulihkan fokus semula
// Didengarkan di dokumen (bukan di el) supaya Esc tetap bekerja saat fokus lepas ke area kosong; hanya dialog teratas yang aktif,
// dan dialog yang elemennya sudah hilang karena halaman dirender ulang dibuang dari tumpukan
const TR = []; document.addEventListener('keydown', e => { while (TR.length && !TR[TR.length - 1].el.isConnected) TR.pop(); const t = TR[TR.length - 1]; if (t && e.target.id !== 'qq') t.k(e) }, true);
const trap = (el, tutup) => {
    const prev = document.activeElement, t = {
        el, k: e => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tutup(); return } if (e.key !== 'Tab') return;
            const L = $$('button,[href],input:not([type=hidden]),select,textarea', el).filter(x => !x.disabled && x.offsetParent), a = L[0], z = L[L.length - 1], f = document.activeElement; if (!a) return;
            if (!el.contains(f) || (!e.shiftKey && f === z)) { e.preventDefault(); a.focus() } else if (e.shiftKey && f === a) { e.preventDefault(); z.focus() }
        }
    };
    TR.push(t); return () => { const i = TR.indexOf(t); if (i >= 0) TR.splice(i, 1); if (prev && prev.isConnected) prev.focus() }
};
/* ---------- Mesin templat ----------
   Seluruh tampilan ditulis di file .html. JavaScript hanya mengirim DATA ke elemen yang diberi tanda:
     data-teks="kunci"    isi teks elemen diambil dari data.kunci
     data-html="kunci"    isi elemen berupa komponen kecil (label status, pil mapel) atau salinan pola lain
     data-jika="kunci"    elemen hanya muncul bila data.kunci terisi ("!kunci" = kebalikannya)
     data-kelas="a:kunci" class "a" dipasang bila data.kunci terisi (pisahkan beberapa dengan ;)
     data-attr="href:kunci; title:kunci2"   atribut diisi dari data (null/false = atribut dihapus)
     data-ic="nama"       diganti ikon SVG
     <template id="...">  pola baris/kartu; digandakan sekali untuk tiap data lewat pola() / daftar() */
const isi = (root, d = {}, salinan) => {
    const ada = k => salinan || k in d, bagi = (s, f) => s.split(';').forEach(p => { const [a, k] = p.split(':').map(x => x.trim()); if (a) f(a, k) });
    $$('[data-jika]', root).forEach(e => { const k = e.dataset.jika, n = k[0] === '!', q = n ? k.slice(1) : k; if (!ada(q)) return; const tampil = n ? !d[q] : !!d[q]; salinan ? tampil || e.remove() : e.hidden = !tampil });
    $$('[data-attr]', root).forEach(e => bagi(e.dataset.attr, (a, k) => { if (!ada(k)) return; const v = d[k]; v == null || v === false ? e.removeAttribute(a) : e.setAttribute(a, v === true ? '' : v) }));
    $$('[data-kelas]', root).forEach(e => bagi(e.dataset.kelas, (c, k) => { if (ada(k)) e.classList.toggle(c, !!d[k]) }));
    $$('[data-teks]', root).forEach(e => { if (ada(e.dataset.teks)) e.textContent = d[e.dataset.teks] ?? '' });
    $$('[data-html]', root).forEach(e => { if (ada(e.dataset.html)) e.replaceChildren(...[d[e.dataset.html] ?? []].flat()) });
    $$('[data-ic]', root).forEach(e => { if (IC[e.dataset.ic]) e.outerHTML = ic(e.dataset.ic) });
    // salinan pola sudah final: tandanya dilepas agar tidak ikut terisi ulang saat bagian induknya diisi lagi
    if (salinan) $$('[data-jika],[data-attr],[data-kelas],[data-teks],[data-html]', root).forEach(e => ['jika', 'attr', 'kelas', 'teks', 'html'].forEach(a => e.removeAttribute('data-' + a)));
    return root
};
// pola(id, data): salinan <template id> yang sudah diisi data
const pola = (id, d) => isi($('#' + id).content.cloneNode(true), d, 1);
// daftar(wadah, idPola, data[]): wadah dikosongkan lalu diisi satu salinan pola per data.
// Elemen [data-kosong="<id wadah>"] tampil hanya saat data kosong, [data-berisi="<id wadah>"] hanya saat ada data.
const daftar = (w, id, L) => {
    w = typeof w === 'string' ? $(w) : w; w.replaceChildren(...L.map(x => pola(id, x)));
    $$(`[data-kosong="${w.id}"]`).forEach(e => e.hidden = L.length > 0); $$(`[data-berisi="${w.id}"]`).forEach(e => e.hidden = !L.length); reveal(); return w
};
// tampil(nama): dari beberapa elemen [data-tampilan="..."], hanya yang bernama itu yang terlihat
const tampil = n => $$('[data-tampilan]').forEach(e => e.hidden = e.dataset.tampilan !== n);
// Form pop-up: <form class="box modal"> dibuka tombol [data-buka="<id form>"], ditutup tombol [data-tutup], Esc, atau tutupModal() setelah simpan.
// Fokus pindah ke kolom pertama, Tab dikurung di dalam form, dan fokus kembali ke tombol pembuka saat ditutup.
let lepasModal;
const tutupModal = () => { $$('.modal.show').forEach(f => f.classList.remove('show')); if (lepasModal) { lepasModal(); lepasModal = null } };
const bukaModal = (f, baru) => {
    if (baru) { f.reset(); $$('input[type=hidden]', f).forEach(i => i.value = ''); $$('.dz span', f).forEach(s => s.textContent = '') }
    if (lepasModal) return; f.classList.add('show'); lepasModal = trap(f, tutupModal); const i = $('input:not([type=hidden]):not([type=file]),select,textarea', f); if (i) i.focus()
};
const pasangModal = () => { $$('[data-buka]').forEach(b => b.onclick = () => { const f = $('#' + b.dataset.buka); bukaModal(f, 1); f.dispatchEvent(new Event('dibuka')) }); $$('[data-tutup]').forEach(b => b.onclick = tutupModal) };
// Dialog konfirmasi bergaya website (pengganti confirm()): kalimat tanya jadi judul, sisanya penjelasan, kata pertamanya jadi label tombol
const tanya = msg => new Promise(res => {
    const i = msg.indexOf('?') + 1, s = i ? msg.slice(i).trim() : '', aksi = msg.split(' ')[0], o = document.createElement('div'); o.className = 'qo';
    o.append(pola('t-tanya', { judul: i ? msg.slice(0, i) : msg, ket: s, desk: s ? 'kfs' : null, aksi, bahaya: /^(Hapus|Keluarkan|Kosongkan|Ganti)/.test(aksi) }));
    document.body.appendChild(o); const lepas = trap(o, () => tutup(false)), tutup = v => { lepas(); o.remove(); res(v) };
    o.onclick = e => { const b = e.target.closest('[data-v]'); if (b) tutup(!!b.dataset.v); else if (e.target === o) tutup(false) }; $('[data-v=""]', o).focus()
});
// Area unggah (.dz berisi input file + span nama berkas): klik atau tarik-lepas, lalu tampilkan nama berkas terpilih
const dzBind = z => { const fi = $('input', z), sh = () => $('span', z).textContent = fi.files[0] ? fi.files[0].name : ''; fi.onchange = sh; z.ondragover = e => { e.preventDefault(); z.classList.add('on') }; z.ondragleave = () => z.classList.remove('on'); z.ondrop = e => { e.preventDefault(); z.classList.remove('on'); fi.files = e.dataTransfer.files; sh() } };
const flash = (m, ok) => { const t = document.createElement('div'); t.className = 'toast ' + (ok ? 'ok' : 'bad'); t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 3500) };
const IC = { dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z', kelas: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM20 17v4H6.5', materi: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6', forum: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', tugas: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11', penilaian: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z', riwayat: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2', notifikasi: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0', laporan: 'M3 3v18h18M7 14l4-4 3 3 5-6', pengguna: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8' };
Object.assign(IC, { pengumuman: 'M3 11l18-5v12L3 14zM11.6 16.8a3 3 0 1 1-5.8-1.6', cari: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3', kunci: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', buku: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7M8 11h5', keluar: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9', profil: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8', kamera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8', menu: 'M3 6h18M3 12h18M3 18h18', data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3', mata: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', mataTutup: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2', bulan: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z', kembali: 'M19 12H5M12 19l-7-7 7-7', tautan: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1', cek: 'M20 6L9 17l-5-5', awas: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z' });
// Foto profil disimpan di IndexedDB dengan kunci 'av:<id pengguna>'; setiap elemen [data-av] diganti fotonya bila ada
const fotoAv = () => $$('[data-av]').forEach(e => fget('av:' + e.dataset.av).then(b => { e.classList.toggle('ft', !!b); if (b) { const g = new Image(); g.src = URL.createObjectURL(b); g.alt = ''; e.replaceChildren(g) } }).catch(() => { }));
const ic = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[k]}"/></svg>`;
const HUE = [221, 172, 262, 24, 340];
const MHM = { 'matematika': 215, 'bahasa indonesia': 8, 'fisika': 265, 'biologi': 150, 'kimia': 28, 'ips': 190, 'ipa': 170, 'bahasa inggris': 330, 'sejarah': 40, 'ekonomi': 95 };
const MH = m => { const k = String(m).toLowerCase(); if (MHM[k] != null) return MHM[k]; let h = 0; for (const c of k) h = (h * 31 + c.charCodeAt(0)) % 360; return h };
// Komponen kecil yang dipakai di banyak tempat; bentuknya ada di <template> pada tiap halaman
const mp = m => pola('t-mp', { teks: m, gaya: '--h:' + MH(m) });
const tag = (teks, jenis) => pola('t-tag', { teks, kls: 'tag' + (jenis ? ' ' + jenis : '') });
const stat = x => tag(x || 'belum dikumpulkan', x === 'sudah dinilai' ? 'dinilai' : x);
// Terlambat dihitung dari waktu kumpul vs tenggat, bukan dari st, supaya tetap tercatat setelah jawaban dinilai
const telat = x => { const t = db.tugas.find(y => y.id === x.t); return !!t && new Date(x.waktu) > new Date(t.tenggat) };
const statK = x => x && x.st === 'sudah dinilai' && telat(x) ? [stat(x.st), ' ', tag('terlambat', 'terlambat')] : stat(x && x.st);
// Status tugas t bagi satu siswa (x = jawabannya bila ada): tanpa jawaban dan tenggat sudah lewat = terlewat. Dipakai semua halaman agar sama.
const stT = (t, x) => x ? statK(x) : new Date(t.tenggat) < new Date() ? tag('terlewat', 'terlambat') : stat();
// Data kartu kelas untuk pola #t-kcard: tahun, mapel, kelas, guru, progres (siswa) atau ringkasan, dan tautan masuk
const kcard = k => {
    const u = me(), ms = db.materi.filter(m => m.k === k.id), dn = ms.filter(m => m.done.includes(u.id)).length, sis = u.r === 'siswa', pr = sis && ms.length ? Math.round(dn / ms.length * 100) : null, g = nm(k.guru);
    return {
        link: sis || u.r === 'guru' ? 'kelas.html?k=' + encodeURIComponent(k.id) : null, bisaMasuk: sis || u.r === 'guru', gaya: '--h:' + MH(k.mapel), tahun: k.tahun, mapel: k.mapel, nama: k.nama, guru: g, inisial: g[0],
        adaProgres: pr != null, progres: `${dn} dari ${ms.length} materi selesai`, lebar: `width:${pr}%`, persen: pr + '% selesai',
        ringkas: sis ? 'Belum ada materi di kelas ini' : `${k.members.length} siswa · ${ms.length} materi`, aktif: db.tugas.filter(t => t.k === k.id && new Date(t.tenggat) > new Date()).length + ' tugas aktif'
    }
};
const home = r => 'dashboard.html';
