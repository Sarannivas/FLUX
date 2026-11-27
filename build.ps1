# Builds the F.L.U.X desktop apps (Windows, Linux, macOS) into .\dist
# Usage:  .\build.ps1            (all platforms)
#         .\build.ps1 windows    (only targets whose name contains "windows")
# Needs Go 1.26 or newer: https://go.dev/dl/
$ErrorActionPreference = 'Stop'
if (-not (Get-Command go -ErrorAction SilentlyContinue)) {
    Write-Error 'Go is not installed. Get it from https://go.dev/dl/ and run this again.'
}
Push-Location (Join-Path $PSScriptRoot 'desktop')
try {
    go run ./build @args
    if ($LASTEXITCODE -ne 0) { throw "build failed ($LASTEXITCODE)" }
} finally { Pop-Location }
