# Airbender Arrow for OBS — installer — v1.0.0 — 2026-12-07
# 1. Starts the local page server now and at every Windows sign-in (hidden, no console window).
# 2. Adds "OBS Studio (Airbender Arrow)" shortcuts (Start Menu + Desktop) that launch OBS
#    with --enable-media-stream, which OBS needs before a Browser Source may open the webcam.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$node = (Get-Command node).Source
$obs  = 'C:\Program Files\obs-studio\bin\64bit\obs64.exe'

# --- hidden launcher for the server ---
$vbs = Join-Path $root 'start-server.vbs'
@"
' Airbender Arrow for OBS — starts the page server with no window — v1.0.0
CreateObject("WScript.Shell").Run """$node"" ""$root\server.js""", 0, False
"@ | Set-Content -Encoding ASCII $vbs

$startup = [Environment]::GetFolderPath('Startup')
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut((Join-Path $startup 'Airbender Arrow server.lnk'))
$lnk.TargetPath = "$env:WINDIR\System32\wscript.exe"
$lnk.Arguments = "`"$vbs`""
$lnk.Save()
Write-Host "Startup item: $startup\Airbender Arrow server.lnk"

# start it now (exits quietly if it is already running)
Start-Process "$env:WINDIR\System32\wscript.exe" -ArgumentList "`"$vbs`""

# --- OBS shortcuts with camera access for browser sources ---
if (Test-Path $obs) {
  foreach ($dir in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
    $s = $ws.CreateShortcut((Join-Path $dir 'OBS Studio (Airbender Arrow).lnk'))
    $s.TargetPath = $obs
    $s.Arguments = '--enable-media-stream'
    $s.WorkingDirectory = Split-Path $obs
    $s.IconLocation = "$obs,0"
    $s.Save()
    Write-Host "OBS shortcut: $dir\OBS Studio (Airbender Arrow).lnk"
  }
} else { Write-Warning "OBS not found at $obs; start OBS with --enable-media-stream yourself." }

Start-Sleep 1
try { $null = Invoke-WebRequest 'http://127.0.0.1:10877/' -UseBasicParsing -TimeoutSec 5; Write-Host 'Server is up: http://127.0.0.1:10877/' }
catch { Write-Warning "Server did not answer: $($_.Exception.Message)" }
