# Airbender build - v1.0.0 - 2026-12-07
# Builds dist\Airbender\Airbender.exe (PyInstaller, one folder) and then the installer
# installer\Output\Airbender-Setup-<version>.exe (Inno Setup). Run from anywhere:
#   pwsh -File C:\fable5\software\2026-12-airbender-arrow-obs-v1\app\build.ps1
$ErrorActionPreference = 'Stop'
$app = $PSScriptRoot
$root = Split-Path $app
$version = (Select-String "$app\airbender.py" -Pattern "^VERSION = '([^']+)'").Matches[0].Groups[1].Value
Write-Host "Airbender $version"

# 1. Controller (Angular) into web\controller
Push-Location "$root\controller"; npx ng build | Out-Host; Pop-Location

# 2. Stage the web files the app serves (no test clips)
$stage = "$app\build\web"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
robocopy "$root\web" $stage /E /XD _test /NFL /NDL /NJH /NJS | Out-Null

# 3. Exe
& "$app\.venv\Scripts\pyinstaller.exe" --noconfirm --clean --windowed --name Airbender `
  --icon "$app\assets\airbender.ico" --add-data "$stage;web" --add-data "$app\assets\airbender.ico;." `
  --distpath "$app\dist" --workpath "$app\build\pyi" --specpath "$app\build" `
  --exclude-module tkinter --exclude-module cv2 "$app\airbender.py" | Out-Host
if (-not (Test-Path "$app\dist\Airbender\Airbender.exe")) { throw 'PyInstaller did not produce Airbender.exe' }

# 4. Installer
$iscc = "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
if (-not (Test-Path $iscc)) { $iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" }
& $iscc "/DAppVersion=$version" "$root\installer\airbender.iss" | Out-Host
Get-ChildItem "$root\installer\Output" | Select-Object Name, Length
