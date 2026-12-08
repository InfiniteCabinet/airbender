# Airbender site deploy - v1.1.0 - 2026-12-08
# Builds the Angular site, adds the newest installer under downloads/, deploys to Netlify
# (site airbender-camera) and keeps the "Powered by Netlify" badge off.
#   pwsh -File C:\fable5\software\2026-12-airbender-arrow-obs-v1\site\deploy.ps1
$ErrorActionPreference = 'Stop'
$site = $PSScriptRoot
$root = Split-Path $site
$siteId = (Get-Content "$site\netlify-site.json" | ConvertFrom-Json).site_id
$version = (Select-String "$root\app\airbender.py" -Pattern "^VERSION = '([^']+)'").Matches[0].Groups[1].Value
$setup = "$root\installer\Output\Airbender-Setup-$version.exe"
if (-not (Test-Path $setup)) { throw "Build the installer first: $setup is missing" }
$siteVersion = (Select-String "$site\src\app\app.ts" -Pattern "^const VERSION = '([^']+)'").Matches[0].Groups[1].Value
if ($siteVersion -ne $version) { throw "site/src/app/app.ts says $siteVersion, the app is $version" }

Push-Location $site
npx ng build | Out-Host
$dist = "$site\dist\site\browser"
New-Item -ItemType Directory -Force "$dist\downloads" | Out-Null
Copy-Item $setup "$dist\downloads\"
# the same installer in a plain .zip, for networks that block .exe downloads (installer + a short read-me)
$zipDir = Join-Path $env:TEMP "airbender-zip-$version"
Remove-Item $zipDir -Recurse -Force -ErrorAction SilentlyContinue; New-Item -ItemType Directory $zipDir | Out-Null
Copy-Item $setup $zipDir
@"
Airbender $version

1. Run Airbender-Setup-$version.exe (click Yes when Windows asks for permission).
2. If Windows says ""Windows protected your PC"", click More info, then Run anyway.
3. In Zoom, Teams or Meet, pick the camera named Airbender.

More help: https://airbender-camera.netlify.app
"@ | Set-Content "$zipDir\README.txt"
Compress-Archive -Path "$zipDir\*" -DestinationPath "$dist\downloads\Airbender-Setup-$version.zip" -Force
@"
/downloads/*.exe
  Content-Type: application/vnd.microsoft.portable-executable
  Content-Disposition: attachment
/downloads/*.zip
  Content-Type: application/zip
  Content-Disposition: attachment
"@ | Set-Content "$dist\_headers"
$env:NETLIFY_AUTH_TOKEN = [Environment]::GetEnvironmentVariable('NETLIFY_AUTH_TOKEN', 'User')
npx -y netlify-cli deploy --prod --no-build --dir $dist --site $siteId | Out-Host
Pop-Location

# badge off (applies on the next request; no redeploy needed)
Invoke-RestMethod -Method Patch "https://api.netlify.com/api/v1/sites/$siteId" -Headers @{ Authorization = "Bearer $env:NETLIFY_AUTH_TOKEN" } `
  -ContentType 'application/json' -Body '{"built_with_badge_enabled":false}' | Select-Object name, url, built_with_badge_enabled
