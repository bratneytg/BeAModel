# Prepara la carpeta que se instala y crea el instalador. Se ejecuta en GitHub Actions, desde la raíz del repositorio.
param([string]$Version = '1.0.0')
$ErrorActionPreference = 'Stop'; $PSNativeCommandUseErrorActionPreference = $true
$W = Join-Path $PWD 'windows'; $P = Join-Path $W 'paquete'
Remove-Item $P -Recurse -Force -ErrorAction SilentlyContinue; New-Item "$P\app\server", "$P\app\shared", "$P\app\web" -ItemType Directory -Force | Out-Null
npm run build
foreach ($f in 'package.json', 'package-lock.json', 'server/package.json', 'shared/package.json', 'web/package.json') { Copy-Item $f "$P\app\$f" }
Push-Location "$P\app"; npm ci --omit=dev --workspace=server --no-audit --no-fund; Pop-Location
Remove-Item "$P\app\node_modules\@beamodel" -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item server/dist "$P\app\server\dist" -Recurse; Copy-Item web/dist "$P\app\web\dist" -Recurse
Copy-Item (node -p process.execPath) "$P\BeAModelServidor.exe"
Copy-Item deploy/claves.env.example $P; Copy-Item docs/LICENCIAS.md $P
New-Item "$env:RUNNER_TEMP\ff" -ItemType Directory -Force | Out-Null; Push-Location "$env:RUNNER_TEMP\ff"; npm init -y | Out-Null; npm install ffmpeg-static@5.3.0 --no-audit --no-fund; Copy-Item node_modules/ffmpeg-static/ffmpeg.exe $P; Copy-Item node_modules/ffmpeg-static/ffmpeg.exe.LICENSE "$P\ffmpeg.LICENSE.txt" -ErrorAction SilentlyContinue; Pop-Location
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 "/win32icon:$W\BeAModel.ico" "/out:$P\BeAModel.exe" /r:System.Windows.Forms.dll "$W\Lanzador.cs"
$iscc = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { choco install innosetup -y --no-progress; $iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" }
& $iscc /Qp "/DVersion=$Version" "$W\instalador.iss"
Get-Item "$W\salida\*.exe" | Format-Table Name, Length
