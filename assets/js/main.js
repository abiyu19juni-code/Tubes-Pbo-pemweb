/* Titik masuk: cek login dan hak akses (RBAC), lalu tampilkan halaman. Dimuat paling akhir. */
/* Guard akses (RBAC) lalu render */
const hapusSesiLama = () => {
    if (!sessionStorage.getItem('me')) return;
    sessionStorage.clear();
    sessionStorage.setItem('msg', 'Akun ini sudah dihapus. Silakan masuk dengan akun lain.');
};
if (!me()) hapusSesiLama();
if (PAGE === 'login') {
    if (me()) location.replace(home(me().r));
    else P.login();
} else {
    const u = me();
    if (!u) {
        sessionStorage.setItem('next', PAGE);
        location.replace('index.html');
    } else if (!MENU[PAGE][1].includes(u.r)) {
        sessionStorage.setItem('msg', 'Halaman itu tidak tersedia untuk peran Anda.');
        location.replace(home(u.r));
    } else {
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
}
const cekSesiTab = () => {
    if (PAGE === 'login') return;
    const akun = me(),
        terkini = JSON.parse(localStorage.getItem(K) || 'null') || empty(),
        profil = akun && terkini.users.find(x => x.id === akun.id);
    if (!profil) {
        hapusSesiLama();
        location.replace('index.html');
    } else if (profil.r !== akun.r || JSON.stringify(profil.anak) !== JSON.stringify(akun.anak)) {
        location.reload();
    }
};
addEventListener('storage', e => {
    if (e.storageArea === localStorage && (e.key === K || e.key === null)) cekSesiTab();
});
// Tombol Back setelah logout tidak boleh menampilkan halaman dari cache.
addEventListener('pageshow', e => {
    if (e.persisted) cekSesiTab();
});
