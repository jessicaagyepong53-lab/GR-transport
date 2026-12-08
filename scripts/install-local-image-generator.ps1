$ErrorActionPreference = 'Stop'

if (-not $env:LOCALAPPDATA) {
  throw 'LOCALAPPDATA is not available. Run this script from a Windows user account.'
}
if (-not (Get-Command curl.exe -ErrorAction SilentlyContinue)) {
  throw 'curl.exe is required to download the local image runtime and model.'
}

$imageHome = Join-Path $env:LOCALAPPDATA 'GR-Transport\image-gen'
$runtimeDirectory = Join-Path $imageHome 'runtime'
$modelDirectory = Join-Path $imageHome 'models'
$runtimeExecutable = Join-Path $runtimeDirectory 'sd-server.exe'
$modelPath = Join-Path $modelDirectory 'sdxs-512-q8_0.gguf'
$runtimeUrl = 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1204-682da3a/sd-master-682da3a-bin-win-vulkan-x64.zip'
$runtimeSha256 = 'd78ffb51b56a9a37ff9536438c440f00a824ba8a2a509f64e92268b2d9709224'
$modelUrl = 'https://huggingface.co/concedo/sdxs-512-tinySDdistilled-GGUF/resolve/3144d898d61492f8382ffcabec055733fc5b2a0e/sdxs-512-tinySDdistilled_Q8_0.gguf'
$modelSha256 = '409ab23582ee074c6b9d5395784fc0741b0599fb9d138686c69087c71678eb6a'

function Download-VerifiedFile {
  param(
    [Parameter(Mandatory = $true)][string]$Uri,
    [Parameter(Mandatory = $true)][string]$Destination,
    [Parameter(Mandatory = $true)][string]$ExpectedSha256
  )

  if (Test-Path -LiteralPath $Destination) {
    $currentHash = (Get-FileHash -LiteralPath $Destination -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($currentHash -eq $ExpectedSha256) {
      return
    }
  }

  $temporaryPath = "$Destination.$([guid]::NewGuid().ToString('N')).download"
  try {
    & curl.exe -L --fail --show-error --progress-bar $Uri --output $temporaryPath
    if ($LASTEXITCODE -ne 0) {
      throw "Download failed with exit code $LASTEXITCODE."
    }
    $downloadedHash = (Get-FileHash -LiteralPath $temporaryPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($downloadedHash -ne $ExpectedSha256) {
      throw "SHA-256 verification failed for $Uri."
    }
    Move-Item -LiteralPath $temporaryPath -Destination $Destination -Force
  } finally {
    if (Test-Path -LiteralPath $temporaryPath) {
      Remove-Item -LiteralPath $temporaryPath -Force
    }
  }
}

New-Item -ItemType Directory -Force -Path $runtimeDirectory, $modelDirectory | Out-Null

if (-not (Test-Path -LiteralPath $runtimeExecutable)) {
  $archivePath = Join-Path $env:TEMP "gr-transport-sd-runtime-$([guid]::NewGuid().ToString('N')).zip"
  try {
    Download-VerifiedFile -Uri $runtimeUrl -Destination $archivePath -ExpectedSha256 $runtimeSha256
    Expand-Archive -LiteralPath $archivePath -DestinationPath $runtimeDirectory -Force
  } finally {
    if (Test-Path -LiteralPath $archivePath) {
      Remove-Item -LiteralPath $archivePath -Force
    }
  }
} else {
  Write-Host 'The local image runtime is already present; leaving it unchanged.'
}

Download-VerifiedFile -Uri $modelUrl -Destination $modelPath -ExpectedSha256 $modelSha256
Write-Host "Local image generation is installed under $imageHome"
