/* Komponen tampilan bersama: mesin templat (data -> HTML), animasi muncul, modal & dialog konfirmasi, area unggah, toast, ikon, warna mapel, kartu kelas */
// Grafik batang & batang progres mulai dari nol, lalu tumbuh saat pertama kali terlihat di layar (bukan saat halaman dimuat)
const io =
    'IntersectionObserver' in window &&
    new IntersectionObserver(
        es =>
            es.forEach(e => {
                if (e.isIntersecting) {
                    e.target.classList.add('seen');
                    io.unobserve(e.target);
                }
            }),
        { threshold: 0.3 }
    );
const reveal = () => $$('.chart,.pb').forEach(e => (io ? io.observe(e) : e.classList.add('seen')));
// Invalid dipanggil untuk setiap kolom. Arahkan fokus sekali, ke kolom pertama.
let kolomInvalid;
document.addEventListener(
    'invalid',
    e => {
        if (!e.target.form || kolomInvalid) return;
        kolomInvalid = e.target;
        setTimeout(() => {
            const kolom = kolomInvalid;
            kolomInvalid = null;
            if (kolom.isConnected && !kolom.validity.valid) sorotKolom(kolom);
        });
    },
    true
);
const bersihkanSorot = kolom => {
    if (!kolom.hasAttribute('data-kolom-salah')) return;
    kolom.removeAttribute('data-kolom-salah');
    kolom.removeAttribute('aria-invalid');
};
const sorotKolom = (kolom, pesan) => {
    const ulang = kolom.hasAttribute('data-kolom-salah');
    $$('[data-kolom-salah]', kolom.form || document).forEach(bersihkanSorot);
    if (ulang) void kolom.offsetWidth; // mulai ulang animasi saat kolom yang sama ditolak lagi
    kolom.setAttribute('aria-invalid', 'true');
    kolom.setAttribute('data-kolom-salah', '');
    kolom.focus({ preventScroll: true });
    (kolom.closest('.dz') || kolom).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (pesan) flash(pesan);
};
document.addEventListener(
    'submit',
    e => {
        const f = e.target;
        if (f.noValidate || e.submitter?.formNoValidate) return;
        const kosong = $$('input[required], textarea[required]', f).find(
            kolom => ['text', 'search', 'textarea'].includes(kolom.type) && kolom.willValidate && !kolom.value.trim()
        );
        if (!kosong) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        sorotKolom(kosong, 'Isi kolom ini.');
    },
    true
);
// fase capture: sorotan lama dihapus dulu, baru handler kolom (mis. berkas terlarang) boleh menyorot ulang.
// Kolom yang masih tidak sah menurut browser (mis. nilai 150 > max) tetap disorot.
['input', 'change', 'reset'].forEach(jenis =>
    document.addEventListener(
        jenis,
        e => {
            if (jenis === 'reset') $$('[data-kolom-salah]', e.target).forEach(bersihkanSorot);
            else if (e.target.validity?.valid !== false) bersihkanSorot(e.target);
        },
        true
    )
);
// Kurung fokus Tab di dalam el dan panggil tutup() saat Escape; mengembalikan fungsi pelepas yang memulihkan fokus semula
// Didengarkan di dokumen (bukan di el) supaya Esc tetap bekerja saat fokus lepas ke area kosong; hanya dialog teratas yang aktif,
// dan dialog yang elemennya sudah hilang karena halaman dirender ulang dibuang dari tumpukan
const tumpukanDialog = [];
document.addEventListener(
    'keydown',
    e => {
        while (tumpukanDialog.length && !tumpukanDialog[tumpukanDialog.length - 1].el.isConnected) tumpukanDialog.pop();
        const t = tumpukanDialog[tumpukanDialog.length - 1];
        if (t) t.k(e);
    },
    true
);
const trap = (el, tutup) => {
    const prev = document.activeElement,
        t = {
            el,
            k: e => {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    tutup();
                    return;
                }
                if (e.key !== 'Tab') return;
                const L = $$('button,[href],input:not([type=hidden]),select,textarea', el).filter(
                        x => !x.disabled && x.offsetParent
                    ),
                    a = L[0],
                    z = L[L.length - 1],
                    f = document.activeElement;
                if (!a) return;
                if (!el.contains(f) || (!e.shiftKey && f === z)) {
                    e.preventDefault();
                    a.focus();
                } else if (e.shiftKey && f === a) {
                    e.preventDefault();
                    z.focus();
                }
            }
        };
    tumpukanDialog.push(t);
    return () => {
        const i = tumpukanDialog.indexOf(t);
        if (i >= 0) tumpukanDialog.splice(i, 1);
        if (prev && prev.isConnected) prev.focus();
    };
};
/* ---------- Mesin templat ----------
   Seluruh tampilan ditulis di file .html. JavaScript hanya mengirim DATA ke elemen yang diberi tanda:
     data-teks="kunci"    isi teks elemen diambil dari data.kunci
     data-html="kunci"    isi elemen berupa komponen kecil (label status, pil mapel) atau salinan pola lain
     data-jika="kunci"    elemen hanya muncul bila data.kunci terisi ("!kunci" = kebalikannya)
     data-kelas="a:kunci" class "a" dipasang bila data.kunci terisi (pisahkan beberapa dengan ;)
     data-attr="href:kunci; title:kunci2"   atribut diisi dari data (null/false = atribut dihapus)
     data-tautan          (bersama data-teks) alamat http(s) di dalam teks jadi tautan yang bisa diklik
     data-ic="nama"       diganti ikon SVG
     <template id="...">  pola baris/kartu; digandakan sekali untuk tiap data lewat pola() / daftar() */
// Teks -> potongan teks dan <a>; dibangun sebagai node (bukan innerHTML) dan hanya http/https, jadi aman dari skrip
const teksBertautan = s =>
    s.split(/(https?:\/\/[^\s<>"]+)/i).flatMap((b, i) => {
        if (i % 2 === 0) return b ? [b] : [];
        const url = b.replace(/[.,;:!?)\]]+$/, ''), // tanda baca penutup kalimat bukan bagian alamat
            a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = url;
        return b.length > url.length ? [a, b.slice(url.length)] : [a];
    });
const isi = (root, d = {}, salinan) => {
    const ada = k => salinan || k in d,
        bagi = (s, f) =>
            s.split(';').forEach(p => {
                const [a, k] = p.split(':').map(x => x.trim());
                if (a) f(a, k);
            });
    $$('[data-jika]', root).forEach(e => {
        const k = e.dataset.jika,
            n = k[0] === '!',
            q = n ? k.slice(1) : k;
        if (!ada(q)) return;
        const tampil = n ? !d[q] : !!d[q];
        salinan ? tampil || e.remove() : (e.hidden = !tampil);
    });
    $$('[data-attr]', root).forEach(e =>
        bagi(e.dataset.attr, (a, k) => {
            if (!ada(k)) return;
            const v = d[k];
            // tautan dari data pengguna/impor JSON tidak boleh menjalankan skrip (javascript:, data:, vbscript:)
            const bahaya = /^(href|src|action|formaction)$/i.test(a) && /^\s*(javascript|data|vbscript):/i.test(v);
            v == null || v === false || bahaya ? e.removeAttribute(a) : e.setAttribute(a, v === true ? '' : v);
        })
    );
    $$('[data-kelas]', root).forEach(e =>
        bagi(e.dataset.kelas, (c, k) => {
            if (ada(k)) e.classList.toggle(c, !!d[k]);
        })
    );
    $$('[data-teks]', root).forEach(e => {
        if (!ada(e.dataset.teks)) return;
        const v = String(d[e.dataset.teks] ?? '');
        e.hasAttribute('data-tautan') ? e.replaceChildren(...teksBertautan(v)) : (e.textContent = v);
    });
    $$('[data-html]', root).forEach(e => {
        if (ada(e.dataset.html)) e.replaceChildren(...[d[e.dataset.html] ?? []].flat());
    });
    $$('[data-ic]', root).forEach(e => {
        if (IC[e.dataset.ic]) e.outerHTML = ic(e.dataset.ic);
    });
    // salinan pola sudah final: tandanya dilepas agar tidak ikut terisi ulang saat bagian induknya diisi lagi
    if (salinan)
        $$('[data-jika],[data-attr],[data-kelas],[data-teks],[data-html]', root).forEach(e =>
            ['jika', 'attr', 'kelas', 'teks', 'html'].forEach(a => e.removeAttribute('data-' + a))
        );
    return root;
};
// pola(id, data): salinan <template id> yang sudah diisi data
const pola = (id, d) => isi($('#' + id).content.cloneNode(true), d, 1);
// daftar(wadah, idPola, data[]): wadah dikosongkan lalu diisi satu salinan pola per data.
// Elemen [data-kosong="<id wadah>"] tampil hanya saat data kosong, [data-berisi="<id wadah>"] hanya saat ada data.
const daftar = (w, id, L) => {
    w = typeof w === 'string' ? $(w) : w;
    w.replaceChildren(...L.map(x => pola(id, x)));
    $$(`[data-kosong="${w.id}"]`).forEach(e => (e.hidden = L.length > 0));
    $$(`[data-berisi="${w.id}"]`).forEach(e => (e.hidden = !L.length));
    reveal();
    return w;
};
// Tabel .tumpuk tampil sebagai kartu di layar sempit: tiap sel diberi label dari judul kolom yang tampil (lihat style.css),
// dan role ARIA dipasang agar pembaca layar tetap mengenali struktur tabel walau display-nya diubah CSS
const labelKolom = tabel => {
    tabel.setAttribute('role', 'table');
    const judul = $$('thead th', tabel).map(th => {
        th.setAttribute('role', 'columnheader');
        return th.textContent.trim();
    });
    $$('tr', tabel).forEach(tr => tr.setAttribute('role', 'row'));
    $$('tbody td', tabel).forEach(td => {
        td.setAttribute('role', 'cell');
        const i = td.cellIndex;
        if (judul[i] && td.colSpan === 1) td.dataset.label = judul[i];
    });
};
// tampil(nama): dari beberapa elemen [data-tampilan="..."], hanya yang bernama itu yang terlihat
const tampil = n => $$('[data-tampilan]').forEach(e => (e.hidden = e.dataset.tampilan !== n));
// Form pop-up: <form class="box modal"> dibuka tombol [data-buka="<id form>"], ditutup tombol [data-tutup], Esc, atau tutupModal() setelah simpan.
// Fokus pindah ke kolom pertama, Tab dikurung di dalam form, dan fokus kembali ke tombol pembuka saat ditutup.
let lepasModal;
const tutupModal = () => {
    $$('.modal.show').forEach(f => f.classList.remove('show'));
    if (lepasModal) {
        lepasModal();
        lepasModal = null;
    }
};
const bukaModal = (f, baru) => {
    if (baru) {
        f.reset();
        $$('input[type=hidden]', f).forEach(i => (i.value = ''));
        $$('.dz span', f).forEach(s => (s.textContent = ''));
    }
    if (lepasModal) return;
    f.classList.add('show');
    lepasModal = trap(f, tutupModalCek);
    const i = $('input:not([type=hidden]):not([type=file]),select,textarea', f);
    if (i) i.focus();
    // "berubah" hanya karena aksi pengguna (isTrusted); isian awal mode Ubah diisi kode dan tidak dihitung
    f.berubah = false;
    if (!f.dataset.pantau) {
        f.dataset.pantau = 1;
        ['input', 'change'].forEach(jenis => f.addEventListener(jenis, e => e.isTrusted && (f.berubah = true)));
    }
};
// Tutup oleh pengguna (Esc / Batal): minta konfirmasi bila ada isian yang belum disimpan
const tutupModalCek = async () => {
    const f = $('.modal.show');
    if (f && f.berubah && !(await tanya('Tutup formulir? Isian yang belum disimpan akan hilang.'))) return;
    tutupModal();
};
const pasangModal = () => {
    $$('[data-buka]').forEach(
        b =>
            (b.onclick = () => {
                const f = $('#' + b.dataset.buka);
                bukaModal(f, 1);
                f.dispatchEvent(new Event('dibuka'));
            })
    );
    $$('[data-tutup]').forEach(b => (b.onclick = tutupModalCek));
};
// Dialog konfirmasi bergaya website (pengganti confirm()): kalimat tanya jadi judul, sisanya penjelasan, kata pertamanya jadi label tombol
const tanya = msg =>
    new Promise(res => {
        const i = msg.indexOf('?') + 1,
            s = i ? msg.slice(i).trim() : '',
            aksi = msg.split(' ')[0],
            o = document.createElement('div');
        o.className = 'qo';
        o.append(
            pola('t-tanya', {
                judul: i ? msg.slice(0, i) : msg,
                ket: s,
                desk: s ? 'kfs' : null,
                aksi,
                bahaya: /^(Hapus|Keluarkan|Kosongkan|Ganti)/.test(aksi)
            })
        );
        document.body.appendChild(o);
        const lepas = trap(o, () => tutup(false)),
            tutup = v => {
                lepas();
                o.remove();
                res(v);
            };
        o.onclick = e => {
            const b = e.target.closest('[data-v]');
            if (b) tutup(!!b.dataset.v);
            else if (e.target === o) tutup(false);
        };
        $('[data-v=""]', o).focus();
    });
// Area unggah (.dz berisi input file + span nama berkas): klik atau tarik-lepas, lalu tampilkan nama berkas terpilih
const dzBind = z => {
    const fi = $('input', z),
        lepas =
            $('.dz-lepas', z) ||
            z.appendChild(Object.assign(document.createElement('button'), { type: 'button', className: 'dz-lepas' })),
        sh = () => {
            const f = fi.files[0];
            // berkas yang salah langsung ditolak dan dilepas, agar tidak menahan jawaban tertulis/tautan saat dikirim
            if (f && !berkasValid(f)) {
                fi.value = '';
                sorotKolom(fi, `${f.name} tidak bisa dipakai. Gunakan ${FMT.teks}.`);
            }
            // tanpa berkas baru, tampilkan berkas yang sudah tersimpan (data-lama diisi form ubah/kumpul ulang)
            $('span', z).textContent = fi.files[0] ? fi.files[0].name : z.dataset.lama || '';
            lepas.hidden = !fi.files[0];
        };
    z.dzSh = sh;
    lepas.textContent = 'Hapus berkas';
    lepas.onclick = e => {
        e.preventDefault();
        fi.value = '';
        bersihkanSorot(fi);
        if (fi.form?.classList.contains('modal')) fi.form.berubah = true;
        sh();
    };
    // dzBind bisa dipanggil berulang untuk area yang sama: pendengar reset cukup sekali.
    // Reset (mis. dari bukaModal) mengosongkan data-lama seketika; pemanggil lalu mengisinya untuk form ubah.
    if (!z.dzReset && fi.form) {
        z.dzReset = true;
        fi.form.addEventListener('reset', () => {
            delete z.dataset.lama;
            setTimeout(() => z.dzSh());
        });
    }
    sh();
    fi.onchange = sh;
    z.ondragover = e => {
        e.preventDefault();
        z.classList.add('on');
    };
    z.ondragleave = () => z.classList.remove('on');
    z.ondrop = e => {
        e.preventDefault();
        z.classList.remove('on');
        const files = e.dataTransfer.files;
        if (!files.length) return;
        fi.files = files;
        bersihkanSorot(fi);
        if (fi.form?.classList.contains('modal')) fi.form.berubah = true;
        sh();
    };
};
// satu pesan sekaligus: pesan lama diganti agar tidak bertumpuk di posisi yang sama
// Pesan error tampil lebih lama (biasanya berisi langkah perbaikan) dan bisa ditutup; pesan sukses hilang sendiri
const flash = (m, ok) => {
    $$('.toast').forEach(t => t.remove());
    const t = document.createElement('div'),
        teks = document.createElement('span'),
        tutup = document.createElement('button');
    t.setAttribute('role', ok ? 'status' : 'alert');
    t.className = 'toast ' + (ok ? 'ok' : 'bad');
    teks.textContent = m;
    tutup.type = 'button';
    tutup.className = 'toast-x';
    tutup.setAttribute('aria-label', 'Tutup pesan');
    tutup.innerHTML = ic('x');
    tutup.onclick = () => t.remove();
    t.append(teks, tutup);
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ok ? 3500 : 7500);
};
const IC = {
    dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
    kelas: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM20 17v4H6.5',
    materi: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6',
    forum: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
    tugas: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
    penilaian: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
    riwayat: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
    notifikasi: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
    laporan: 'M3 3v18h18M7 14l4-4 3 3 5-6',
    pengguna:
        'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8'
};
Object.assign(IC, {
    pengumuman: 'M3 11l18-5v12L3 14zM11.6 16.8a3 3 0 1 1-5.8-1.6',
    cari: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
    kunci: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
    buku: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7M8 11h5',
    keluar: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
    profil: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
    kamera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
    menu: 'M3 6h18M3 12h18M3 18h18',
    data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
    mata: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    mataTutup:
        'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
    bulan: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
    kembali: 'M19 12H5M12 19l-7-7 7-7',
    tautan: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
    cek: 'M20 6L9 17l-5-5',
    bawah: 'M6 9l6 6 6-6',
    kiri: 'm15 6-6 6 6 6',
    kanan: 'm9 6 6 6-6 6',
    info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
    x: 'M18 6L6 18M6 6l12 12',
    jadwal: 'M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    kuis: 'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
    presensi: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M16 11l2 2 4-4',
    rapor: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.2 13.9L7 23l5-3 5 3-1.2-9.1',
    rombel: 'M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6',
    wa: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
    jam: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
    unduh: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
    awas: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z'
});
// Foto profil disimpan di IndexedDB dengan kunci 'av:<id pengguna>'; setiap elemen [data-av] diganti fotonya bila ada
// Mode API: foto dari server, hanya untuk akun yang profilnya menyatakan punya foto (field foto = penanda versi)
const fotoAvApi = e => {
    const versi = db.users.find(x => x.id === e.dataset.av)?.foto;
    e.classList.remove('ft');
    if (!versi) return;
    const g = new Image();
    g.alt = '';
    g.onload = () => {
        e.classList.add('ft');
        e.replaceChildren(g);
    };
    g.src = '/api/foto/' + encodeURIComponent(e.dataset.av) + '?v=' + encodeURIComponent(versi);
};
const fotoAv = () =>
    $$('[data-av]').forEach(e =>
        PAKAI_API
            ? fotoAvApi(e)
            : fget('av:' + e.dataset.av)
                  .then(b => {
                      e.classList.toggle('ft', !!b);
                      if (b) {
                          const g = new Image();
                          g.src = URL.createObjectURL(b);
                          g.alt = '';
                          e.replaceChildren(g);
                      }
                  })
                  .catch(() => {})
    );
const ic = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[k]}"/></svg>`;
const HUE = [221, 172, 262, 24, 340];
const HUE_MAPEL = {
    matematika: 215,
    'bahasa indonesia': 8,
    fisika: 265,
    biologi: 150,
    kimia: 28,
    ips: 190,
    ipa: 170,
    'bahasa inggris': 330,
    sejarah: 40,
    ekonomi: 95
};
const hueMapel = m => {
    const k = String(m).toLowerCase();
    if (HUE_MAPEL[k] != null) return HUE_MAPEL[k];
    let h = 0;
    for (const c of k) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
};
// Komponen kecil yang dipakai di banyak tempat; bentuknya ada di <template> pada tiap halaman
const mp = m => pola('t-mp', { teks: m, gaya: '--h:' + hueMapel(m) });
const tag = (teks, jenis) => pola('t-tag', { teks, kls: 'tag' + (jenis ? ' ' + jenis : '') });
const stat = x => tag(x || 'belum dikumpulkan', x === 'sudah dinilai' ? 'dinilai' : x);
// Terlambat dihitung dari waktu kumpul vs tenggat, bukan dari st, supaya tetap tercatat setelah jawaban dinilai
// Terlambat ditetapkan saat jawaban dikumpulkan (kolom terlambat) dan tidak berubah walau tenggat diubah kemudian.
// Data lama tanpa kolom itu: pakai status tersimpan, lalu hitung dari tenggat.
const telat = x => {
    if (typeof x.terlambat === 'boolean') return x.terlambat;
    if (x.st === 'terlambat') return true;
    const t = db.tugas.find(y => y.id === x.t);
    return !!t && new Date(x.waktu) > new Date(t.tenggat);
};
const statK = x =>
    x?.st === 'terlambat'
        ? tag('terkumpul terlambat', 'terlambat')
        : x?.st === 'sudah dinilai' && telat(x)
          ? [stat(x.st), ' ', tag('terlambat', 'terlambat')]
          : stat(x?.st);
// Status tugas t bagi satu siswa (x = jawabannya bila ada): tanpa jawaban dan tenggat sudah lewat = terlewat. Dipakai semua halaman agar sama.
const statusTugas = (t, x) => (x ? statK(x) : new Date(t.tenggat) < new Date() ? tag('terlewat', 'terlambat') : stat());
const alasanKunciJawaban = (tugas, jawaban, waktu = Date.now()) => {
    if (!jawaban) return '';
    if (jawaban.st === 'sudah dinilai') return 'Jawaban ini sudah dinilai dan tidak bisa diubah.';
    return waktu >= Date.parse(tugas.tenggat)
        ? 'Tenggat sudah berakhir. Jawaban yang sudah dikumpulkan tetap tersimpan.'
        : '';
};
// Sembunyikan aksi pengumpulan ulang saat tenggat tercapai meski daftar tetap terbuka.
const pantauTenggatUlang = wadah => {
    clearTimeout(wadah._tenggatUlang);
    const aksi = $$('[data-batas-ulang]', wadah);
    const segar = () => {
        const waktu = Date.now();
        let berikut = Infinity;
        for (const tombol of aksi) {
            if (tombol.hidden) continue;
            const batas = Date.parse(tombol.dataset.batasUlang);
            if (waktu >= batas) {
                if (document.activeElement === tombol) tombol.closest('[tabindex="-1"]')?.focus();
                tombol.hidden = true;
            } else if (batas < berikut) berikut = batas;
        }
        if (berikut < Infinity) wadah._tenggatUlang = setTimeout(segar, Math.min(berikut - waktu, 2147483647));
    };
    segar();
};
// Nilai jawaban tugas pada skala 0-100 (tugas bisa bernilai maks 50, dst.) agar rata-rata dan KKM adil
const n100 = x => {
    const t = db.tugas.find(y => y.id === x.t);
    return Math.round((x.nilai / ((t && t.max) || 100)) * 100);
};
const rata = a => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
// "www.contoh.com" -> "https://www.contoh.com"; skema lain (javascript:, ftp:) dibiarkan agar ditolak validasi http(s)
const lengkapiTautan = v => ((v = v.trim()) && !/^[a-z][a-z\d+.-]*:/i.test(v) ? 'https://' + v : v);
// Nilai satu siswa di satu mata pelajaran, rumus yang sama untuk rapor, laporan, dan beranda orang tua.
// saring (opsional) membatasi tugas/kuis, mis. menurut periode tenggat di Laporan.
const nilaiMapel = (k, s, tampilkanNilaiTersembunyi, saring = () => true) => {
    const tugasMapel = db.tugas.filter(t => t.k === k.id && saring(t)),
        jawabanSiswa = db.kumpul.filter(x => x.s === s && tugasMapel.some(t => t.id === x.t)),
        tg = rata(jawabanSiswa.filter(x => x.nilai != null).map(n100)),
        kuisMapel = new Map(db.kuis.filter(q => q.k === k.id && saring(q)).map(q => [q.id, q])),
        jawabanKuis = db.kuisJ.filter(j => j.s === s && j.selesai && kuisMapel.has(j.q)),
        nilaiTersembunyi = jawabanKuis.some(j => !nilaiKuisTerlihat(kuisMapel.get(j.q))),
        ditahan = !tampilkanNilaiTersembunyi && nilaiTersembunyi,
        qz = ditahan ? null : rata(jawabanKuis.map(j => j.skor)),
        akhir = ditahan ? null : tg != null && qz != null ? Math.round(tg * 0.6 + qz * 0.4) : (tg ?? qz),
        bolong = k.members.includes(s)
            ? tugasMapel.filter(t => new Date(t.tenggat) < new Date() && !jawabanSiswa.some(x => x.t === t.id)).length
            : 0;
    return { tg, qz, akhir, bolong, nilaiTersembunyi, ditahan };
};
// KKM kelas (default 75) dan label tuntas/belum untuk nilai skala 0-100
const kkm = k => +(k && k.kkm) || 75;
const tuntas = (n, k) =>
    n == null ? '' : n >= kkm(k) ? tag('tuntas', 'dinilai') : tag('di bawah KKM ' + kkm(k), 'terlambat');
// Tautan WhatsApp (nomor 08xx / +62xx -> 62xx) dengan pesan terisi; null bila nomor tidak valid
const tautanWhatsApp = (hp, pesan) => {
    const n = String(hp || '')
        .replace(/\D/g, '')
        .replace(/^0/, '62');
    return n.length >= 10 ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(pesan) : null;
};
const ortuDari = s => db.users.filter(o => o.r === 'ortu' && (o.anak || []).includes(s));
// Unduh teks sebagai berkas; CSV diberi BOM agar huruf Indonesia/simbol terbaca benar di Excel (JSON tidak, agar bisa diimpor lagi)
const unduh = (nama, isi, tipe = 'text/csv') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([(tipe === 'text/csv' ? '﻿' : '') + isi], { type: tipe }));
    a.download = nama;
    a.click();
};
// Sel yang diawali = + - @ dijalankan Excel/Sheets sebagai rumus (CSV injection): beri awalan ' kecuali angka biasa
const selAman = v => {
    const s = String(v ?? '');
    return /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? "'" + s : s;
};
const csv = rows => rows.map(r => r.map(v => `"${selAman(v).replace(/"/g, '""')}"`).join(',')).join('\n');
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
// Siswa harus membuka materi dulu sebelum bisa menandainya selesai, agar progres belajar bermakna
const lihatM = async (id, segar) => {
    const u = me(),
        m = db.materi.find(x => x.id === id);
    if (u.r !== 'siswa' || !m) return;
    m.lihat ||= [];
    if (!m.lihat.includes(u.id)) {
        if (PAKAI_API) {
            const hasil = await api('PUT', `materi/${m.id}/dilihat`);
            if (!hasil.ok) return flash(hasil.galat);
            m.lihat.push(u.id);
        } else {
            m.lihat.push(u.id);
            if (!(await save())) return;
        }
        setTimeout(segar, 300);
    }
};
// Siswa menandai atau membatalkan tanda selesai satu materi; true bila tersimpan
const tandaiMateri = async m => {
    const u = me(),
        selesai = !m.done.includes(u.id);
    if (PAKAI_API) {
        const hasil = await api('PUT', `materi/${m.id}/selesai`, { selesai });
        if (!hasil.ok) return flash(hasil.galat), false;
    }
    m.done = selesai ? [...m.done, u.id] : m.done.filter(x => x !== u.id);
    return PAKAI_API || save();
};
// Mode API: simpan materi (tambah bila id kosong) dari halaman Materi atau Tugas; peta = kolom server -> selektor formulir
const simpanMateriApi = async ({ id, k, judul, jenis, src, f }, tombol, peta) => {
    if (tombol.disabled) return;
    const isi = new FormData();
    isi.append('judul', judul);
    isi.append('jenis', jenis);
    if (jenis === 'tautan') isi.append('tautan', src);
    else if (f) isi.append('berkas', f);
    if (id) isi.append('_method', 'PUT');
    else isi.append('k', k);
    tombol.disabled = true;
    const hasil = await api('POST', 'materi' + (id ? '/' + id : ''), isi);
    tombol.disabled = false;
    if (!hasil.ok) return tampilkanGalat(hasil, peta);
    segarkanHalaman(id ? 'Materi diperbarui.' : 'Materi ditambahkan dan siswa diberi notifikasi.');
};
const hapusMateriApi = async id => {
    const hasil = await api('DELETE', 'materi/' + id);
    return hasil.ok || hasil.status === 404
        ? segarkanHalaman(hasil.ok ? 'Materi dihapus.' : hasil.galat, hasil.ok)
        : flash(hasil.galat);
};
// Komentar privat satu jawaban tugas (siswa <-> guru pengampu). Dipakai halaman Tugas dan Penilaian; pola #t-kom & #t-kmsg ada di keduanya.
const komentar = (kid, segar) => {
    const x = db.kumpul.find(y => y.id === kid),
        t = db.tugas.find(y => y.id === x.t),
        k = db.classes.find(y => y.id === t.k),
        u = me(),
        o = document.createElement('div');
    o.className = 'qo';
    x.kom ||= [];
    o.append(
        pola('t-kom', {
            judul: 'Komentar privat · ' + t.judul,
            ket: 'Percakapan dengan ' + (u.id === x.s ? nm(k.guru) + ' (guru)' : nm(x.s))
        })
    );
    document.body.appendChild(o);
    const l = $('#kml', o),
        muat = () => {
            daftar(
                l,
                't-kmsg',
                x.kom.map(m => ({
                    nama: m.dari === u.id ? 'Anda' : nm(m.dari),
                    isi: m.isi,
                    waktu: d(m.t),
                    aku: m.dari === u.id
                }))
            );
            l.scrollTop = l.scrollHeight;
        };
    const tutup = () => {
            lepas();
            o.remove();
            if (segar) segar();
        },
        lepas = trap(o, tutup);
    o.onclick = e => {
        if (e.target === o || e.target.closest('[data-v]')) tutup();
    };
    $('#kmf', o).onsubmit = async e => {
        e.preventDefault();
        const v = $('#kmi', o).value.trim();
        if (!v) return;
        if (PAKAI_API) {
            const hasil = await api('POST', `jawaban/${x.id}/komentar`, { isi: v });
            if (!hasil.ok) return flash(hasil.galat);
            x.kom = hasil.data.kom;
            $('#kmi', o).value = '';
            return muat();
        }
        x.kom.push({ dari: u.id, isi: v, t: new Date().toISOString() });
        notify(
            u.id === x.s ? k.guru : x.s,
            `${u.n} mengomentari tugas "${t.judul}": ${v.length > 60 ? v.slice(0, 60) + '…' : v}`,
            u.id === x.s ? 'penilaian' : 'tugas',
            k.id
        );
        if (!(await save())) return;
        $('#kmi', o).value = '';
        muat();
    };
    muat();
    $('#kmi', o).focus();
};
// Data kartu kelas untuk pola #t-kcard: tahun, mapel, kelas, guru, progres (siswa) atau ringkasan, dan tautan masuk
const kcard = k => {
    const u = me(),
        ms = db.materi.filter(m => m.k === k.id),
        dn = ms.filter(m => m.done.includes(u.id)).length,
        sis = u.r === 'siswa',
        pr = sis && ms.length ? Math.round((dn / ms.length) * 100) : null,
        g = nm(k.guru);
    return {
        link: sis || u.r === 'guru' ? 'kelas.html?k=' + encodeURIComponent(k.id) : null,
        bisaMasuk: sis || u.r === 'guru',
        gaya: '--h:' + hueMapel(k.mapel),
        tahun: k.tahun,
        mapel: k.mapel,
        nama: k.nama,
        guru: g,
        inisial: g[0],
        adaProgres: pr != null,
        progres: `${dn} dari ${ms.length} materi selesai`,
        lebar: `width:${pr}%`,
        persen: pr + '% selesai',
        ringkas: sis ? 'Belum ada materi di kelas ini' : `${k.members.length} siswa · ${ms.length} materi`,
        aktif: db.tugas.filter(t => t.k === k.id && new Date(t.tenggat) > new Date()).length + ' tugas aktif'
    };
};
const home = r => 'dashboard.html';
