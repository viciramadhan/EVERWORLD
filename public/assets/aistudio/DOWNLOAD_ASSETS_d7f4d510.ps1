param(
  [string]$OutputDir = ".\\models\\environment"
)
$ErrorActionPreference = "Stop"
$ManifestPath = Join-Path $PSScriptRoot "asset-manifest.json"
$Manifest = Get-Content -Raw -Path $ManifestPath | ConvertFrom-Json
$Destination = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot $OutputDir))
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
Write-Host "EVERWORLD - downloading $($Manifest.assets.Count) GLB assets" -ForegroundColor Cyan
foreach ($Asset in $Manifest.assets) {
  $Target = Join-Path $Destination $Asset.file
  if ((Test-Path $Target) -and (Get-Item $Target).Length -gt 100) {
    $Bytes = [System.IO.File]::ReadAllBytes($Target)
    if ([System.Text.Encoding]::ASCII.GetString($Bytes,0,4) -eq 'glTF') {
      Write-Host "SKIP  $($Asset.file) (already downloaded)" -ForegroundColor Yellow
      continue
    }
  }
  Write-Host "GET   $($Asset.name) ..."
  Invoke-WebRequest -Uri $Asset.download_url -OutFile $Target -MaximumRedirection 8
  $Bytes = [System.IO.File]::ReadAllBytes($Target)
  if ($Bytes.Length -lt 100 -or [System.Text.Encoding]::ASCII.GetString($Bytes,0,4) -ne 'glTF') {
    Remove-Item $Target -Force -ErrorAction SilentlyContinue
    throw "Invalid GLB response for $($Asset.file). Check internet/source availability."
  }
  Write-Host "OK    $($Asset.file) ($([math]::Round($Bytes.Length/1MB,2)) MB)" -ForegroundColor Green
}
Write-Host "Done. Assets saved to: $Destination" -ForegroundColor Green
