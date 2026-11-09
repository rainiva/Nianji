param(
  # Run all host checks without compiling.
  [switch]$Quick,
  [switch]$Affected,
  [switch]$Commit,
  [string]$Base = 'HEAD'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$studio = if ($env:DEVECO_HOME) { $env:DEVECO_HOME } else { 'D:\Apps\DevEco Studio' }
$node = Join-Path $studio 'tools\node\node.exe'
Push-Location $root
try {
  if (-not (Test-Path -LiteralPath $node)) { throw "DevEco node.exe not found at $node (set DEVECO_HOME)" }

  $plan = $null
  if (($Quick -and ($Affected -or $Commit)) -or ($Affected -and $Commit)) {
    throw '-Quick, -Affected and -Commit cannot be combined'
  }
  if ($Commit) { $Base = 'HEAD' }
  if ($Affected -or $Commit) {
    $json = & $node (Join-Path $PSScriptRoot 'affected.mjs') --json --base $Base
    if ($LASTEXITCODE -ne 0) { throw 'Affected selection failed' }
    $plan = ($json -join "`n") | ConvertFrom-Json
  }

  $nodeTests = if ($Affected) { @($plan.nodeTests) } else {
    @(Get-ChildItem -Path (Join-Path $root 'tests') -Filter '*.test.mjs' -Name | ForEach-Object { "tests/$_" })
  }
  $typeCheck = -not $Affected -or $plan.tsc
  $compileMain = if ($Affected -or $Commit) { $plan.compile.main } else { -not $Quick }
  $compileTest = if ($Affected -or $Commit) { $plan.compile.test } else { -not $Quick }

  # Share the commands across modes; Commit checks all host tests before spending time compiling.
  $runHost = {
    # An empty --test argument list would discover and run every test.
    if ($nodeTests.Count -gt 0) {
      Write-Host '==> node --test'
      & $node --no-warnings --import ./tests/register-ets.mjs --test @nodeTests
      if ($LASTEXITCODE -ne 0) { throw 'node --test failed' }
    }
    # ArkTS only compiles reachable files; check the entire pure layers separately.
    if ($typeCheck) {
      Write-Host '==> tsc --noEmit (domain, application, presentation)'
      $tsc = Join-Path $studio 'sdk\default\openharmony\ets\build-tools\ets-loader\node_modules\typescript\bin\tsc'
      $pure = Get-ChildItem -Path 'entry/src/main/ets/domain', 'entry/src/main/ets/application', 'entry/src/main/ets/presentation' -Filter '*.ts' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }
      & $node $tsc --noEmit --strict --target ES2020 --module ES2020 --moduleResolution node --lib ES2020 @pure
      if ($LASTEXITCODE -ne 0) { throw 'tsc failed' }
    }
  }
  $runCompile = {
    if ($compileMain) {
      Write-Host '==> PackageHap (unsigned)'
      & (Join-Path $PSScriptRoot 'hvigor.ps1') -Task 'default@PackageHap' -NoIncremental
      if ($LASTEXITCODE -ne 0) { throw 'PackageHap failed' }
    }
    if ($compileTest) {
      Write-Host '==> PackageHap ohosTest (unsigned)'
      & (Join-Path $PSScriptRoot 'hvigor.ps1') -Task 'ohosTest@PackageHap' -Target ohosTest -NoIncremental
      if ($LASTEXITCODE -ne 0) { throw 'ohosTest PackageHap failed' }
    }
  }

  if ($Commit) {
    & $runHost
    & $runCompile
  } else {
    & $runCompile
    & $runHost
  }
  if ($Affected -or $Commit) {
    # Reminder only: signing, installation and device execution remain explicit user actions.
    Write-Host ('==> Device command: ' + $plan.deviceCommand)
    foreach ($case in $plan.deviceCases) { Write-Host ('  ' + $case.id) }
    Write-Host '==> Screenshots (test DB, default and maximum font):'
    foreach ($screen in $plan.screenshots) { Write-Host ('  ' + $screen) }
    if ($plan.full) { Write-Host ('==> Full storage foundation: ' + $plan.full) }
    if ($plan.nearFull) { Write-Host '==> Device selection is close to full (see impact-map.mjs threshold)' }
  }
} finally {
  Pop-Location
}
Write-Host '==> check.ps1 passed'
