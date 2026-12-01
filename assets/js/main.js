/* Titik masuk: cek login dan hak akses (RBAC), lalu tampilkan halaman. Dimuat paling akhir. */
/* Guard akses (RBAC) lalu render */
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
// Tombol Back setelah logout tidak boleh menampilkan halaman dari cache
addEventListener('pageshow', e => {
    if (e.persisted && PAGE !== 'login' && !me()) location.replace('index.html');
});
