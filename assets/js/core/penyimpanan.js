/* Penyimpanan prototipe: data di localStorage dan berkas di IndexedDB. Integrasi Laravel memakai
   endpoint per aksi sesuai docs/api-endpoint.md dan menunggu konfirmasi server sebelum memperbarui UI. */
const K = 'lms_db_v2';

// Kunci baris tiap koleksi. Semua koleksi memakai id, kecuali catatan wali (satu per siswa per semester).
const kunciBaris = koleksi => (koleksi === 'catatan' ? x => [x.s, x.tahun, x.sem].join('|') : x => x.id);

// Perubahan antara dua salinan data: [{ koleksi, jenis: 'tambah'|'ubah'|'hapus', id, data }].
// Nilai yang bukan daftar (mis. set = semester aktif) dilaporkan sebagai 'ubah' seluruh nilainya.
const hitungPerubahan = (lama, baru) => {
    const hasil = [];
    for (const koleksi of new Set([...Object.keys(lama || {}), ...Object.keys(baru || {})])) {
        const a = lama?.[koleksi],
            b = baru?.[koleksi];
        if (!Array.isArray(a) && !Array.isArray(b)) {
            if (JSON.stringify(a) !== JSON.stringify(b)) hasil.push({ koleksi, jenis: 'ubah', data: b });
            continue;
        }
        const kunci = kunciBaris(koleksi),
            petaLama = new Map((a || []).map(x => [kunci(x), JSON.stringify(x)])),
            kunciBaru = new Set();
        for (const x of b || []) {
            const id = kunci(x),
                isiLama = petaLama.get(id);
            kunciBaru.add(id);
            if (isiLama === undefined) hasil.push({ koleksi, jenis: 'tambah', id, data: x });
            else if (isiLama !== JSON.stringify(x)) hasil.push({ koleksi, jenis: 'ubah', id, data: x });
        }
        for (const id of petaLama.keys()) if (!kunciBaru.has(id)) hasil.push({ koleksi, jenis: 'hapus', id });
    }
    return hasil;
};

// Halaman yang disajikan Laravel membawa <meta name="elma-api">: data berasal dari server, bukan localStorage.
const PAKAI_API = !!document.querySelector('meta[name="elma-api"]');
let tokenCsrf = '';
// Panggilan API: { ok, status, data, galat, kolom }. Galat 422 membawa kolom yang perlu disorot (sorotKolom).
const api = async (metode, path, isi, ulang = true) => {
    const opsi = { method: metode, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (metode !== 'GET') opsi.headers['X-CSRF-TOKEN'] = tokenCsrf;
    if (isi instanceof FormData) opsi.body = isi;
    else if (isi !== undefined) {
        opsi.headers['Content-Type'] = 'application/json';
        opsi.body = JSON.stringify(isi);
    }
    let r;
    try {
        r = await fetch('/api/' + path, opsi);
    } catch {
        return { ok: false, status: 0, galat: 'Server ELMA tidak dapat dihubungi. Periksa koneksi, lalu coba lagi.' };
    }
    // token CSRF kedaluwarsa (419): ambil token baru sekali, lalu ulangi
    if (r.status === 419 && ulang && (await api('GET', 'sesi')).ok) return api(metode, path, isi, false);
    const data = r.status === 204 ? null : await r.json().catch(() => null);
    if (path === 'sesi' && data?.csrf) tokenCsrf = data.csrf;
    if (r.status === 401 && path !== 'sesi') {
        sessionStorage.removeItem('me');
        sessionStorage.setItem('msg', 'Sesi Anda sudah berakhir. Silakan masuk lagi.');
        location.replace('index.html');
    }
    const galat = r.ok
        ? ''
        : r.status === 429
          ? 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.'
          : data?.galat ||
            (r.status === 403
                ? 'Akun Anda tidak punya akses untuk tindakan ini.'
                : r.status === 404
                  ? 'Data tidak ditemukan. Mungkin sudah dihapus; muat ulang halaman.'
                  : 'Permintaan belum berhasil. Coba lagi.');
    return { ok: r.ok, status: r.status, data, galat, kolom: data?.kolom };
};

const Penyimpanan = PAKAI_API
    ? {
          // Data halaman dimuat dari API per fitur. Bagian yang belum tersambung menolak penyimpanan, bukan diam-diam
          // menyimpan ke browser.
          baca: () => null,
          tulis: () =>
              Promise.reject(new Error('Bagian ini belum tersambung ke server ELMA, jadi perubahan tidak disimpan.')),
          diubahTabLain: () => false
      }
    : {
          // teks JSON seluruh data, atau null bila belum pernah disimpan
          baca: () => localStorage.getItem(K),
          // localStorage menulis seluruh data sekaligus. Daftar perubahan tersedia bila adaptor memerlukannya untuk cache.
          tulis: (teks, perubahan) => localStorage.setItem(K, teks),
          // event 'storage' dari tab lain yang mengubah data ini
          diubahTabLain: e => e.storageArea === localStorage && (e.key === K || e.key === null)
      };

// Berkas (materi, lampiran, jawaban, foto) disimpan di IndexedDB; di backend menjadi unggahan multipart
const bukaPenyimpananBerkas = () =>
    new Promise((r, j) => {
        const q = indexedDB.open('lms_files', 1);
        q.onupgradeneeded = () => q.result.createObjectStore('f');
        q.onsuccess = () => r(q.result);
        q.onerror = j;
    });
