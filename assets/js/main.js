/* Titik masuk: cek login dan hak akses (RBAC), lalu tampilkan halaman. Dimuat paling akhir. */
/* Guard akses (RBAC) lalu render */
const hapusSesiLama = () => {
    if (!sessionStorage.getItem('me')) return;
    sessionStorage.clear();
    sessionStorage.setItem('msg', 'Akun ini sudah dihapus. Silakan masuk dengan akun lain.');
};
const mulaiHalaman = async () => {
    if (!me()) hapusSesiLama();
    if (PAGE === 'login') {
        if (me()) location.replace(home(me().r));
        else P.login();
        return;
    }
    const u = me();
    if (!u) {
        sessionStorage.setItem('next', PAGE);
        location.replace('index.html');
    } else if (!MENU[PAGE][1].includes(u.r)) {
        sessionStorage.setItem('msg', 'Halaman itu tidak tersedia untuk peran Anda.');
        location.replace(home(u.r));
    } else {
        if (PAKAI_API) {
            try {
                await Promise.all([muatData[PAGE]?.(), muatNotifikasi()]);
            } catch (e) {
                sessionStorage.setItem('msg', e.message); // halaman tetap tampil, kosong, dengan pesan galat
            }
        }
        remind();
        shell();
        P[PAGE]();
        if (typeof pasangKalender === 'function') pasangKalender();
        document.body.classList.remove('memuat');
        document.body.classList.add('enter');
        setTimeout(() => document.body.classList.remove('enter'), 900);
        const mm = sessionStorage.getItem('msg');
        if (mm) {
            sessionStorage.removeItem('msg');
            flash(mm);
        }
    }
};
if (PAKAI_API) {
    // Formulir masuk dipasang langsung: klik sebelum sesi selesai dimuat tidak boleh mengirim formulir bawaan browser
    if (PAGE === 'login') P.login();
    api('GET', 'sesi').then(r => {
        if (r.ok) pakaiSesi(r.data);
        else {
            sessionStorage.removeItem('me');
            sessionStorage.setItem('msg', r.galat);
        }
        if (PAGE !== 'login') return mulaiHalaman();
        if (me()) return location.replace(home(me().r));
        const mm = sessionStorage.getItem('msg'),
            e = $('#mt');
        if (!mm) return;
        sessionStorage.removeItem('msg');
        e.hidden = false;
        e.textContent = mm;
        e.className = 'ok';
    });
} else mulaiHalaman();
const cekSesiTab = () => {
    if (PAGE === 'login') return;
    if (PAKAI_API) return location.reload(); // sesi diperiksa ulang oleh server saat halaman dimuat
    const akun = me(),
        terkini = JSON.parse(Penyimpanan.baca() || 'null') || empty(),
        profil = akun && terkini.users.find(x => x.id === akun.id);
    if (!profil) {
        hapusSesiLama();
        location.replace('index.html');
    } else if (profil.r !== akun.r || JSON.stringify(profil.anak) !== JSON.stringify(akun.anak)) {
        location.reload();
    }
};
addEventListener('storage', e => {
    if (Penyimpanan.diubahTabLain(e)) cekSesiTab();
});
// Tombol Back setelah logout tidak boleh menampilkan halaman dari cache.
addEventListener('pageshow', e => {
    if (e.persisted) cekSesiTab();
});
