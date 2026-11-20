/* Data: konfigurasi, data awal, penyimpanan (localStorage untuk data, IndexedDB untuk berkas), dan fungsi bantu umum */
document.documentElement.dataset.th = localStorage.getItem('th') || '';
const K = 'lms_db_v2', PAGE = document.body.dataset.page;
// Halaman disembunyikan (class "memuat") sampai main.js selesai; bila ada skrip yang gagal, halaman tetap ditampilkan apa adanya
addEventListener('error', () => document.body.classList.remove('memuat'));
localStorage.removeItem('lms_db_v1');// data dummy versi lama
// Data awal kosong: hanya akun admin. Akun guru, siswa, orang tua, kelas, dan lainnya dibuat sendiri lewat website.
const empty = () => ({ users: [{ id: 'a1', u: 'admin', p: 'admin123', n: 'Admin Sekolah', r: 'admin' }], classes: [], materi: [], tugas: [], kumpul: [], forum: [], notif: [], pengumuman: [] });
const IDB = () => new Promise((r, j) => { const q = indexedDB.open('lms_files', 1); q.onupgradeneeded = () => q.result.createObjectStore('f'); q.onsuccess = () => r(q.result); q.onerror = j });
const fput = (k, v) => IDB().then(d => new Promise((r, j) => { const t = d.transaction('f', 'readwrite'); t.objectStore('f').put(v, k); t.oncomplete = r; t.onerror = j }));
const fget = k => IDB().then(d => new Promise((r, j) => { const q = d.transaction('f').objectStore('f').get(k); q.onsuccess = () => r(q.result); q.onerror = j }));
const fdel = k => IDB().then(d => { d.transaction('f', 'readwrite').objectStore('f').delete(k) }).catch(() => { });
const openF = async (id, name) => { try { const b = await fget(id); if (!b) return flash('Berkas ini tidak tersimpan di browser ini (misalnya data hasil impor JSON). Unggah ulang agar bisa dibuka.'); const u = URL.createObjectURL(b); if (/\.pdf$/i.test(name)) window.open(u, '_blank'); else { const a = document.createElement('a'); a.href = u; a.download = name; a.click() } } catch (e) { flash('Berkas tidak dapat dibuka.') } };
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const db = JSON.parse(localStorage.getItem(K) || 'null') || empty();
db.pengumuman ||= [];// data yang tersimpan sebelum fitur Pengumuman Sekolah belum punya daftar ini
const save = () => localStorage.setItem(K, JSON.stringify(db));
const me = () => JSON.parse(sessionStorage.getItem('me') || 'null');
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const nm = id => (db.users.find(u => u.id === id) || {}).n || '-';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const d = x => x ? new Date(x).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '-';
