// Konfigurasi Playwright: tes otomatis alur ELMA di browser sungguhan.
// Jalankan: npm test   (atau: npm run test:ui untuk mode visual)
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
    testDir: './tests',
    timeout: 30_000,
    // shortcut: tes dijalankan berurutan karena server Python bawaan menjatuhkan permintaan saat banyak browser paralel;
    // ganti ke server yang lebih kuat (mis. npx serve) bila jumlah tes sudah banyak dan butuh paralel
    fullyParallel: false,
    workers: 1,
    reporter: [['list'], ['html', { open: 'never' }]],
    use: {
        baseURL: 'http://127.0.0.1:5519',
        channel: process.env.ELMA_CHROME_CHANNEL || undefined,
        trace: 'on-first-retry',
        screenshot: 'only-on-failure'
    },
    projects: [
        { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
        { name: 'hp', use: { ...devices['Pixel 7'] } }
    ],
    // Server statis khusus tes (port 5519, terpisah dari preview 5518). Setiap tes memakai browser baru,
    // jadi localStorage selalu kosong: hanya akun admin bawaan yang ada.
    webServer: {
        command: 'python -m http.server 5519 --bind 127.0.0.1',
        url: 'http://127.0.0.1:5519/index.html',
        reuseExistingServer: !process.env.CI
    }
});
