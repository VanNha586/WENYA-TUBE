# Wenya-Tube — Script Hỗ Trợ Cài Đặt Lên TV Samsung UA43U8500H (Tizen OS)
param(
    [Parameter(Mandatory = $false)]
    [string]$TvIp,
    [Parameter(Mandatory = $false)]
    [string]$CertProfile
)

$ErrorActionPreference = "Stop"
$sdkRoot = "C:\Users\Nhax\.tizen-extension-platform\server\sdktools\data"
$sdb = Join-Path $sdkRoot "tools\sdb.exe"
$tizen = Join-Path $sdkRoot "tools\ide\bin\tizen.bat"

if (-not (Test-Path $sdb) -or -not (Test-Path $tizen)) {
    Write-Error "Khong tim thay Tizen SDK tools tai $sdkRoot. Vui long kiem tra lai Tizen Studio / VS Code Tizen Extension."
}

if (-not $TvIp) {
    $TvIp = Read-Host "Nhap dia chi IP cua Tivi Samsung UA43U8500H (vi du 192.168.1.50)"
}

Write-Host "`n[1/4] Ket noi SDB toi Tivi $TvIp:26101 ..." -ForegroundColor Cyan
& $sdb connect "${TvIp}:26101"
& $sdb devices

$duidOut = & $sdb -s "${TvIp}:26101" shell 0 getduid 2>&1
Write-Host "DUID cua Tivi: $duidOut" -ForegroundColor Yellow

Write-Host "`n[2/4] Build goi ung dung..." -ForegroundColor Cyan
npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw "Build that bai" }

$buildDir = Join-Path $PSScriptRoot ".buildResult"
if (Test-Path $buildDir) { Remove-Item $buildDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $buildDir | Out-Null
Copy-Item "config.xml", "index.html", "icon.png" -Destination $buildDir
Copy-Item "dist", "assets", "licenses" -Destination $buildDir -Recurse -Force

if (-not $CertProfile) {
    Write-Host "`nDanh sach chung chi (Certificate Profile) hien co:" -ForegroundColor Cyan
    & $tizen certificate-list 2>&1
    $CertProfile = Read-Host "Nhap ten Certificate Profile Samsung cua ban (de trong neu da dat mac dinh)"
}

Write-Host "`n[3/4] Ky chung chi & dong goi .wgt..." -ForegroundColor Cyan
$pkgArgs = @("package", "-t", "wgt")
if ($CertProfile) {
    $pkgArgs += @("-s", $CertProfile)
}
$pkgArgs += @("--", $buildDir)
& $tizen @pkgArgs
if ($LASTEXITCODE -ne 0) { throw "Ky chung chi & dong goi that bai. Hay dam bao ban da tao Samsung Certificate voi DUID cua Tivi." }

$wgt = Get-ChildItem $buildDir -Filter "*.wgt" | Select-Object -First 1
if (-not $wgt) { throw "Khong tim thay file .wgt sau khi package." }

Write-Host "`n[4/4] Cai dat $($wgt.Name) len Tivi $TvIp ..." -ForegroundColor Cyan
& $tizen install -n $wgt.FullName -t "${TvIp}:26101" -- $buildDir
if ($LASTEXITCODE -ne 0) { throw "Cai dat len Tivi that bai." }

Write-Host "`nHOAN TAT! Hay mo muc Apps tren Tivi Samsung UA43U8500H de su dung Wenya Tube!" -ForegroundColor Green
