param(
  # Run tests only, without compiling; used by the pre-commit hook.
  [switch]$Quick
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$studio = if ($env:DEVECO_HOME) { $env:DEVECO_HOME } else { 'D:\Apps\DevEco Studio' }
$node = Join-Path $studio 'tools\node\node.exe'
Push-Location $root
try {
  if (-not (Test-Path -LiteralPath $node)) { throw "DevEco node.exe not found at $node (set DEVECO_HOME)" }

  if (-not $Quick) {
    Write-Host '==> PackageHap (unsigned)'
    & (Join-Path $PSScriptRoot 'hvigor.ps1') -Task 'default@PackageHap' -NoIncremental
    if ($LASTEXITCODE -ne 0) { throw 'PackageHap failed' }
    Write-Host '==> PackageHap ohosTest (unsigned)'
    & (Join-Path $PSScriptRoot 'hvigor.ps1') -Task 'ohosTest@PackageHap' -Target ohosTest -NoIncremental
    if ($LASTEXITCODE -ne 0) { throw 'ohosTest PackageHap failed' }
  }

  Write-Host '==> node --test'
  & $node --no-warnings --import ./tests/register-ets.mjs --test (Get-ChildItem -Path (Join-Path $root 'tests') -Filter '*.test.mjs' -Name | ForEach-Object { "tests/$_" })
  if ($LASTEXITCODE -ne 0) { throw 'node --test failed' }

  # The ArkTS build only compiles files reachable from pages, so pure layers are
  # type-checked here with the TypeScript bundled in the SDK (no download).
  Write-Host '==> tsc --noEmit (domain, application, presentation)'
  $tsc = Join-Path $studio 'sdk\default\openharmony\ets\build-tools\ets-loader\node_modules\typescript\bin\tsc'
  $pure = Get-ChildItem -Path 'entry/src/main/ets/domain', 'entry/src/main/ets/application', 'entry/src/main/ets/presentation' -Filter '*.ts' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }
  & $node $tsc --noEmit --strict --target ES2020 --module ES2020 --moduleResolution node --lib ES2020 @pure
  if ($LASTEXITCODE -ne 0) { throw 'tsc failed' }
} finally {
  Pop-Location
}
Write-Host '==> check.ps1 passed'
