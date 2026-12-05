/* Lapisan penyimpanan: satu-satunya tempat yang tahu di mana data ELMA disimpan.
   Sekarang data ada di localStorage dan berkas di IndexedDB. Saat backend Laravel siap, isi objek Penyimpanan
   diganti dengan versi yang memanggil API (docs/api-endpoint.md, bagian "Bentuk data JSON"); halaman tetap
   memanggil save() seperti sekarang, dan adaptor API mengirim daftar perubahan per baris ke endpoint REST. */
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

const Penyimpanan = {
    // teks JSON seluruh data, atau null bila belum pernah disimpan
    baca: () => localStorage.getItem(K),
    // shortcut: localStorage menulis seluruh data sekaligus dan tidak memakai `perubahan`;
    // adaptor API memanggil perubahan() (dihitung hanya bila diminta) lalu mengirim tiap baris ke endpointnya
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
