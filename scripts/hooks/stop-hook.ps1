$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
try { [Console]::InputEncoding = [Console]::OutputEncoding = $OutputEncoding } catch {}

$candidates = @()
if (-not [string]::IsNullOrWhiteSpace($env:DEVECO_HOME)) {
  $candidates += Join-Path $env:DEVECO_HOME.Trim() 'tools\node\node.exe'
}
$candidates += 'D:\Apps\DevEco Studio\tools\node\node.exe'
$node = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $node) { $node = 'node' }

$scriptPath = Join-Path (Split-Path -Parent $PSScriptRoot) 'doc-sync-check.mjs'
if (-not (Test-Path -LiteralPath $scriptPath) -or -not (Get-Command $node -ErrorAction SilentlyContinue)) {
  [Console]::Out.WriteLine('{}')
  exit 0
}

$raw = [Console]::In.ReadToEnd()
$raw | & $node $scriptPath --hook-stop
exit $LASTEXITCODE
