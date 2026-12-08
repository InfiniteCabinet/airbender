# Airbender Arrow for OBS — installer — v1.2.0 — 2026-12-07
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

# --- OBS scene collection "Airbender Arrow": one scene holding the arrow browser source ---
# Built from an existing collection so the file matches this OBS version. Never overwrites.
$scenes = "$env:APPDATA\obs-studio\basic\scenes"
$target = Join-Path $scenes 'Airbender_Arrow.json'
$template = Get-ChildItem "$scenes\*.json" -ErrorAction SilentlyContinue | Where-Object Name -ne 'Airbender_Arrow.json' | Select-Object -First 1
if ((Test-Path $target)) { Write-Host "Scene collection already there: $target" }
elseif (-not $template) { Write-Warning 'No OBS scene collection to copy from; add the Browser Source by hand (README).' }
else {
  $j = Get-Content $template.FullName -Raw | ConvertFrom-Json
  $sceneSrc = $j.sources | Where-Object id -eq 'scene' | Select-Object -First 1
  $browserUuid = [guid]::NewGuid().ToString()
  $browser = [pscustomobject]@{
    prev_ver = $sceneSrc.prev_ver; name = 'Airbender Arrow (camera)'; uuid = $browserUuid
    id = 'browser_source'; versioned_id = 'browser_source'
    settings = [pscustomobject]@{ url = 'http://127.0.0.1:10877/?cam=c922'; width = 1920; height = 1080; shutdown = $true; restart_when_active = $true; reroute_audio = $false }
    mixers = 255; sync = 0; flags = 0; volume = 1.0; balance = 0.5; enabled = $true; muted = $true
    hotkeys = [pscustomobject]@{}; private_settings = [pscustomobject]@{}
  }
  $scene = $sceneSrc | ConvertTo-Json -Depth 30 | ConvertFrom-Json
  $scene.name = 'Airbender Arrow'; $scene.uuid = [guid]::NewGuid().ToString()
  $scene.settings = [pscustomobject]@{ id_counter = 1; custom_size = $false; items = @([pscustomobject]@{
    name = $browser.name; source_uuid = $browserUuid; visible = $true; locked = $false; rot = 0.0
    align = 5; bounds_type = 2; bounds_align = 0; bounds_crop = $false; crop_left = 0; crop_top = 0; crop_right = 0; crop_bottom = 0
    id = 1; group_item_backup = $false; pos = @{ x = 0.0; y = 0.0 }; scale = @{ x = 1.0; y = 1.0 }; bounds = @{ x = 1920.0; y = 1080.0 }
    scale_filter = 'disable'; blend_method = 'default'; blend_type = 'normal'; private_settings = [pscustomobject]@{} }) }
  $j.name = 'Airbender Arrow'
  $j.sources = @($browser, $scene)
  $j.groups = @()
  $j.scene_order = @(@{ name = 'Airbender Arrow' })
  $j.current_scene = 'Airbender Arrow'; $j.current_program_scene = 'Airbender Arrow'
  $j.saved_projectors = @()
  $j | ConvertTo-Json -Depth 30 | Set-Content -Encoding UTF8 $target
  Write-Host "Scene collection: $target"
}

# --- OBS profile "Airbender Arrow": copy of the current profile at 1920x1080 30 fps (the main profile is left alone) ---
$profiles = "$env:APPDATA\obs-studio\basic\profiles"
$profDir = Join-Path $profiles 'Airbender_Arrow'
$srcProf = Get-ChildItem $profiles -Directory -ErrorAction SilentlyContinue | Where-Object Name -ne 'Airbender_Arrow' | Select-Object -First 1
if (Test-Path $profDir) { Write-Host "Profile already there: $profDir" }
elseif ($srcProf) {
  Copy-Item $srcProf.FullName $profDir -Recurse
  $ini = Join-Path $profDir 'basic.ini'
  $txt = (Get-Content $ini -Raw) -replace '(?m)^Name=.*$', 'Name=Airbender Arrow'
  foreach ($kv in @('BaseCX=1920', 'BaseCY=1080', 'OutputCX=1920', 'OutputCY=1080')) {
    $k = $kv.Split('=')[0]
    if ($txt -match "(?m)^$k=") { $txt = $txt -replace "(?m)^$k=.*$", $kv } else { $txt = $txt -replace '(?m)^\[Video\]\s*$', "[Video]`r`n$kv" }
  }
  Set-Content $ini $txt -NoNewline
  Write-Host "Profile: $profDir (1920x1080)"
} else { Write-Warning 'No OBS profile to copy; set Settings > Video to 1920x1080 by hand.' }

# --- OBS shortcuts: camera access for browser sources, arrow scene, virtual camera on ---
if (Test-Path $obs) {
  foreach ($dir in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
    $s = $ws.CreateShortcut((Join-Path $dir 'OBS Studio (Airbender Arrow).lnk'))
    $s.TargetPath = $obs
    $s.Arguments = '--enable-media-stream --profile "Airbender Arrow" --collection "Airbender Arrow" --scene "Airbender Arrow" --startvirtualcam'
    $s.WorkingDirectory = Split-Path $obs
    $s.IconLocation = "$obs,0"
    $s.Save()
    Write-Host "OBS shortcut: $dir\OBS Studio (Airbender Arrow).lnk"
  }
} else { Write-Warning "OBS not found at $obs; start OBS with --enable-media-stream yourself." }

# --- Standalone camera (no OBS): Python venv + shortcut ---
$sa = Join-Path $root 'standalone'
$py = Join-Path $sa '.venv\Scripts\pythonw.exe'
if (-not (Test-Path $py)) {
  python -m venv (Join-Path $sa '.venv')
  & (Join-Path $sa '.venv\Scripts\python.exe') -m pip install -q -r (Join-Path $sa 'requirements.txt')
}
# no console flashes from anything the venv spawns
$site = & (Join-Path $sa '.venv\Scripts\python.exe') -c "import site; print(site.getsitepackages()[-1])"
$noflash = "$env:USERPROFILE\.claude\hooks\noflash.py"
if ((Test-Path $noflash) -and $site) { Copy-Item $noflash (Join-Path $site 'sitecustomize.py') -Force }
foreach ($dir in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
  $s = $ws.CreateShortcut((Join-Path $dir 'Airbender Arrow Camera (no OBS).lnk'))
  $s.TargetPath = $py
  $s.Arguments = "`"$sa\bridge_cam.py`""  # browser engine (same page as OBS: 3D face + pose coach); airbender_cam.py = Python fallback
  $s.WorkingDirectory = $sa
  $s.Save()
  Write-Host "Standalone shortcut: $dir\Airbender Arrow Camera (no OBS).lnk"
}

# --- Controller: its own small window (Edge app mode) ---
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($edge) {
  foreach ($dir in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
    $s = $ws.CreateShortcut((Join-Path $dir 'Airbender Arrow Controller.lnk'))
    $s.TargetPath = $edge
    $s.Arguments = '--app=http://127.0.0.1:10877/controller/ --window-size=420,640'
    $s.IconLocation = "$edge,0"
    $s.Save()
    Write-Host "Controller shortcut: $dir\Airbender Arrow Controller.lnk"
  }
} else { Write-Warning 'Edge not found; open http://127.0.0.1:10877/controller/ in any browser.' }

Start-Sleep 1
try { $null = Invoke-WebRequest 'http://127.0.0.1:10877/' -UseBasicParsing -TimeoutSec 5; Write-Host 'Server is up: http://127.0.0.1:10877/' }
catch { Write-Warning "Server did not answer: $($_.Exception.Message)" }
