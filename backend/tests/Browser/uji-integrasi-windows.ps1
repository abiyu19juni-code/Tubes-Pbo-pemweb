param(
    [string]$MariaDbBin = 'D:\app\mysql\bin',
    [string[]]$BrowserSpecs = @(
        'integrasi-laravel.spec.js', 'laravel-sesi.spec.js', 'laravel-pengguna.spec.js',
        'laravel-rapor.spec.js', 'laravel-rombel.spec.js', 'laravel-mapel.spec.js',
        'laravel-tugas.spec.js', 'laravel-materi.spec.js', 'laravel-laporan.spec.js',
        'laravel-beranda.spec.js', 'laravel-forum.spec.js', 'laravel-jadwal.spec.js',
        'laravel-kuis.spec.js', 'laravel-data.spec.js'
    )
)
$ErrorActionPreference = 'Stop'

$elmaRepo = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$elmaBackend = Join-Path $elmaRepo 'backend'
$elmaTmp = Join-Path $env:TEMP ('elma-integrasi-' + [guid]::NewGuid().ToString('N'))
$elmaData = Join-Path $elmaTmp 'mariadb'
$elmaDbProcess = $null
$elmaHttpProcess = $null
$elmaPhp = (Get-Command php.exe).Source
$elmaNode = (Get-Command node.exe).Source
$elmaPort = {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    try {
        $listener.Start()
        return $listener.LocalEndpoint.Port
    } finally {
        $listener.Stop()
    }
}

function Pastikan-Lulus([string]$Langkah) {
    if ($LASTEXITCODE -ne 0) {
        throw "Gagal pada $Langkah (kode $LASTEXITCODE)."
    }
}

$elmaVars = @{
    APP_ENV = 'testing'
    APP_DEBUG = 'false'
    APP_URL = ''
    APP_KEY = ''
    APP_CONFIG_CACHE = (Join-Path $elmaTmp 'config.php')
    LARAVEL_STORAGE_PATH = (Join-Path $elmaTmp 'storage')
    DB_CONNECTION = 'mariadb'
    DB_HOST = '127.0.0.1'
    DB_PORT = [string](& $elmaPort)
    DB_DATABASE = 'elma_audit'
    DB_USERNAME = 'root'
    DB_PASSWORD = [guid]::NewGuid().ToString('N')
    DB_URL = ''
    SESSION_DRIVER = 'database'
    CACHE_STORE = 'database'
    BCRYPT_ROUNDS = '4'
    ELMA_INTEGRATION_URL = ''
    ELMA_INTEGRATION_TEMP = $elmaTmp
}
$elmaOriginal = @{}
foreach ($nama in $elmaVars.Keys) {
    $elmaOriginal[$nama] = [Environment]::GetEnvironmentVariable($nama, 'Process')
}
$elmaVars.DB_URL = "mariadb://root:$($elmaVars.DB_PASSWORD)@127.0.0.1:$($elmaVars.DB_PORT)/elma_audit"
$elmaHttpPort = & $elmaPort
if ($elmaHttpPort -eq [int]$elmaVars.DB_PORT) { $elmaHttpPort = & $elmaPort }
$elmaVars.ELMA_INTEGRATION_URL = "http://127.0.0.1:$elmaHttpPort"
$elmaVars.APP_URL = $elmaVars.ELMA_INTEGRATION_URL
# Kunci dibuat di PowerShell: Windows PowerShell 5.1 membuang kutip ganda dalam argumen untuk php -r.
$elmaKunci = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($elmaKunci)
$elmaVars.APP_KEY = 'base64:' + [Convert]::ToBase64String($elmaKunci)

try {
    New-Item -ItemType Directory -Path $elmaTmp | Out-Null
    foreach ($dir in @('framework/cache/data','framework/sessions','framework/views','app/private','logs')) {
        New-Item -ItemType Directory -Path (Join-Path $elmaVars.LARAVEL_STORAGE_PATH $dir) -Force | Out-Null
    }
    foreach ($nama in $elmaVars.Keys) {
        [Environment]::SetEnvironmentVariable($nama, $elmaVars[$nama], 'Process')
    }

    $elmaMariaInit = Join-Path $MariaDbBin 'mysql_install_db.exe'
    $null = & $elmaMariaInit "--datadir=$elmaData" "--password=$env:DB_PASSWORD" "--port=$env:DB_PORT" --silent
    Pastikan-Lulus 'inisialisasi MariaDB terisolasi'
    $elmaBase = Split-Path -Parent (Resolve-Path -LiteralPath $MariaDbBin).Path
    $elmaDbProcess = Start-Process -FilePath (Join-Path $MariaDbBin 'mysqld.exe') -ArgumentList @(
        '--no-defaults', ('--basedir="' + $elmaBase + '"'), ('--datadir="' + $elmaData + '"'),
        '--bind-address=127.0.0.1', "--port=$env:DB_PORT", '--console'
    ) -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $elmaTmp 'mariadb.log')

    $elmaCreate = Join-Path $elmaTmp 'create.php'
    @'
<?php
for ($attempt = 0; $attempt < 40; ++$attempt) {
    try {
        $pdo = new PDO('mysql:host=127.0.0.1;port='.getenv('DB_PORT'), 'root', getenv('DB_PASSWORD'));
        break;
    } catch (PDOException $e) {
        if ($attempt === 39) {
            fwrite(STDERR, 'MariaDB uji tidak bisa dihubungi.'.PHP_EOL);
            exit(1);
        }
        usleep(250000);
    }
}
if ((string) $pdo->query('SELECT @@port')->fetchColumn() !== getenv('DB_PORT')) {
    exit(1);
}
$pdo->exec('CREATE DATABASE elma_audit CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
echo $pdo->query('SELECT VERSION()')->fetchColumn(), PHP_EOL;
'@ | Set-Content -LiteralPath $elmaCreate -Encoding utf8
    & $elmaPhp $elmaCreate
    Pastikan-Lulus 'koneksi ke MariaDB uji'

    Push-Location -LiteralPath $elmaBackend
    try {
        & $elmaPhp artisan migrate --force --no-interaction
        Pastikan-Lulus 'migrasi basis data kosong'
        $elmaBootstrap = Join-Path $elmaTmp 'phpunit.php'
        $env:ELMA_INTEGRATION_BACKEND = $elmaBackend
        '<?php require getenv("ELMA_INTEGRATION_BACKEND")."/vendor/autoload.php";' | Set-Content -LiteralPath $elmaBootstrap -Encoding utf8
        & $elmaPhp vendor/bin/phpunit --bootstrap $elmaBootstrap --do-not-cache-result
        Pastikan-Lulus 'tes fitur Laravel di MariaDB'
        # Tes boleh meninggalkan data; impor cadangan hanya berjalan pada database kosong.
        & $elmaPhp artisan migrate:fresh --force --no-interaction
        Pastikan-Lulus 'reset database uji sebelum impor'
        $elmaFixture = Join-Path $elmaTmp 'cadangan-browser.json'
        # Add-Member dan WriteAllText agar jalan di Windows PowerShell 5.1 (tanpa -AsHashtable; utf8 di 5.1 menulis BOM)
        $data = Get-Content -Raw -LiteralPath 'tests/Fixtures/cadangan-lama-tugas.json' | ConvertFrom-Json
        $data.classes[0] | Add-Member -NotePropertyName rombel -NotePropertyValue 'r1' -Force
        $data | Add-Member -NotePropertyName rombel -Force -NotePropertyValue @(
            @{ id = 'r1'; nama = 'XI A'; tingkat = 'XI'; tahun = '2026/2027'; wali = 'g1'; members = @('s1') })
        $data | Add-Member -NotePropertyName jadwal -Force -NotePropertyValue @(
            @{ id = 'slot0'; r = 'r1'; k = 'k1'; hari = 1; mulai = '07:00'; selesai = '08:00' })
        $elmaJson = @{ format = 'elma-cadangan'; versi = 1; data = $data; berkas = @() } | ConvertTo-Json -Depth 30
        [IO.File]::WriteAllText($elmaFixture, $elmaJson, (New-Object Text.UTF8Encoding $false))
        & $elmaPhp artisan elma:impor-cadangan $elmaFixture
        Pastikan-Lulus 'pemulihan cadangan lengkap untuk tes browser'
    } finally {
        Pop-Location
    }

    $env:APP_ENV = 'local'
    $elmaHttpProcess = Start-Process -FilePath $elmaPhp -ArgumentList @(
        '-d', 'upload_max_filesize=10M', '-d', 'post_max_size=12M',
        '-S', "127.0.0.1:$elmaHttpPort", '../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php'
    ) -WorkingDirectory (Join-Path $elmaBackend 'public') -WindowStyle Hidden -PassThru -RedirectStandardError (Join-Path $elmaTmp 'laravel.log') -RedirectStandardOutput (Join-Path $elmaTmp 'laravel-access.log')
    $elmaReady = $false
    for ($i = 0; $i -lt 30; ++$i) {
        try {
            $elmaReady = (Invoke-WebRequest -Uri "$env:ELMA_INTEGRATION_URL/integrasi" -UseBasicParsing -TimeoutSec 2).Content -match 'Masuk ke ELMA'
        } catch {
            Start-Sleep -Milliseconds 200
        }
        if ($elmaReady) { break }
    }
    if (-not $elmaReady) { throw 'Server Laravel uji belum siap.' }

    $elmaConfig = Join-Path $elmaTmp 'playwright.cjs'
    @'
const path = require("node:path");
const root = process.cwd();
const base = require(path.join(root, "playwright.config.js"));
module.exports = {
    ...base, webServer: undefined, testDir: path.join(root, "tests"),
    outputDir: path.join(process.env.ELMA_INTEGRATION_TEMP, "playwright"),
    reporter: "list", workers: 1, retries: 0, timeout: 75000,
    use: { ...base.use, baseURL: process.env.ELMA_INTEGRATION_URL, channel: "chrome" },
};
'@ | Set-Content -LiteralPath $elmaConfig -Encoding utf8
    Push-Location -LiteralPath $elmaRepo
    try {
        & $elmaNode node_modules/@playwright/test/cli.js test --config $elmaConfig --project=desktop @BrowserSpecs
        Pastikan-Lulus 'tes browser alur tugas dan akademik'
    } finally {
        Pop-Location
    }

    Stop-Process -Id $elmaHttpProcess.Id
    $null = $elmaHttpProcess.WaitForExit(4000)
    Push-Location -LiteralPath $elmaBackend
    try {
        & $elmaPhp artisan migrate:rollback --step=3 --force --no-interaction
        Pastikan-Lulus 'rollback ketiga migrasi ELMA pada database uji'
    } finally {
        Pop-Location
    }

    $elmaSchema = Get-Content -Raw -LiteralPath (Join-Path $elmaRepo 'docs/skema-database.sql')
    $elmaPresensiSql = Get-Content -Raw -LiteralPath (Join-Path $elmaRepo 'tests/skema-presensi.sql')
    ($elmaSchema + [Environment]::NewLine + $elmaPresensiSql) |
        & (Join-Path $MariaDbBin 'mysql.exe') --host=127.0.0.1 "--port=$env:DB_PORT" --user=root "--password=$env:DB_PASSWORD" --batch
    Pastikan-Lulus 'tes skema referensi MariaDB'
} catch {
    foreach ($nama in @('mariadb.log','laravel.log')) {
        $log = Join-Path $elmaTmp $nama
        if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 16 }
    }
    throw
} finally {
    foreach ($proses in @($elmaHttpProcess,$elmaDbProcess)) {
        if ($proses -and -not $proses.HasExited) {
            Stop-Process -Id $proses.Id -ErrorAction SilentlyContinue
            $null = $proses.WaitForExit(4000)
        }
    }
    if (Test-Path -LiteralPath $elmaTmp) {
        $target = (Resolve-Path -LiteralPath $elmaTmp).Path
        $tempRoot = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
        if ($target.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -and [IO.Path]::GetFileName($target).StartsWith('elma-integrasi-')) {
            Remove-Item -LiteralPath $target -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
    foreach ($nama in $elmaOriginal.Keys) {
        [Environment]::SetEnvironmentVariable($nama, $elmaOriginal[$nama], 'Process')
    }
    Remove-Item Env:ELMA_INTEGRATION_BACKEND -ErrorAction SilentlyContinue
}
