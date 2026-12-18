# Builds the CrazyGames uploads from game/:
#   release/CrazyGames-Basic/  + Game-CrazyGames-Basic.zip  -> Basic Launch (SDK, ads switched off)
#   release/CrazyGames/        + Game-CrazyGames.zip        -> Full Launch later (SDK, ads on)
# The CrazyGames upload form takes files, not zips: select everything INSIDE a release folder and
# drag it in (index.html must be at the top level). Zip entries use forward slashes.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$root = $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding $false
$sdk = '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>'

function New-Zip([string]$src, [string]$zipPath) {
  if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
  $base = (Resolve-Path $src).Path.TrimEnd('\')
  $zip = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')
  try {
    Get-ChildItem $base -Recurse -File | ForEach-Object {
      $rel = $_.FullName.Substring($base.Length + 1).Replace('\', '/')
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, 'Optimal')
    }
  } finally { $zip.Dispose() }
}

$builds = [ordered]@{
  'CrazyGames-Basic' = $sdk + '<script>window.GAME_NO_ADS=true</script>'
  'CrazyGames'       = $sdk
}
$html = [System.IO.File]::ReadAllText("$root/game/index.html", $utf8)
if (-not $html.Contains('</title>')) { throw 'index.html has no </title>' }
# Optional CrazyGames client leaderboard key, only after an invitation.
if ($env:HG_SCORE_KEY) {
  if ($env:HG_SCORE_KEY -notmatch '^[A-Za-z0-9+/]{43}=$') {throw 'Expected a 32-byte Base64 leaderboard encryption key'}
  $builds['CrazyGames'] += '<script>window.HG_SCORE_KEY="' + $env:HG_SCORE_KEY + '"</script>'
}
foreach ($name in $builds.Keys) {
  $dir = "$root/release/$name"
  if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  Copy-Item "$root/game/*" $dir -Recurse
  $i = $html.IndexOf('</title>') + 8
  [System.IO.File]::WriteAllText("$dir/index.html", $html.Insert($i, $builds[$name]), $utf8)
  New-Zip $dir "$root/Game-$name.zip"
  $size = (Get-ChildItem $dir -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
  Write-Host ("{0,-18} {1:N2} MB  ->  release/{0}/  and  Game-{0}.zip" -f $name, $size)
}
