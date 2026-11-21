param(
  [Parameter(Mandatory = $true)][string]$Target,
  [int]$Expected,
  [int]$TimeoutMs = 180000,
  [string]$Cases
)
$ErrorActionPreference = 'Stop'
# Identify the runner by the uitest daemon's pid; another app process can outlive it
# and leave aa test blocked forever, so watch the runner from the PC.
function Invoke-WatchedRun {
  param([string]$hdc, [string]$node, [string]$Target, [int]$TimeoutMs, [string[]]$caseArgs, [string]$caseRun)
  $started = [Diagnostics.Stopwatch]::StartNew()
  $job = Start-Job -ArgumentList $hdc, $Target, $TimeoutMs, $caseArgs -ScriptBlock {
    param($hdc, $Target, $TimeoutMs, $caseArgs)
    $output = & $hdc -t $Target shell aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s timeout $TimeoutMs @caseArgs | Out-String
    [pscustomobject]@{ Output = $output; ExitCode = $LASTEXITCODE }
  }
  $seenAlive = $false
  $misses = 0
  while (-not (Wait-Job -Job $job -Timeout 10)) {
    $psText = & $hdc -t $Target shell ps -ef | Out-String
    $psText | & $node (Join-Path $PSScriptRoot 'device-runner-alive.mjs')
    if ($LASTEXITCODE -eq 0) {
      $seenAlive = $true
      $misses = 0
    } else {
      $misses++
    }
    if (($seenAlive -and $misses -ge 2) -or (-not $seenAlive -and $started.Elapsed.TotalSeconds -ge 90)) {
      Stop-Job -Job $job
      Remove-Job -Job $job -Force
      $output = "Test process for '$caseRun' is gone from the device; group aborted (the device-side aa test may linger until reboot)."
      Write-Warning $output
      return [pscustomobject]@{ Output = $output; ExitCode = 1 }
    }
  }
  $result = Receive-Job -Job $job
  Remove-Job -Job $job
  return $result
}
$studio = if ($env:DEVECO_HOME) { $env:DEVECO_HOME } else { 'D:\Apps\DevEco Studio' }
$hdc = Join-Path $studio 'sdk\default\openharmony\toolchains\hdc.exe'
$node = Join-Path $studio 'tools\node\node.exe'
$root = Split-Path -Parent $PSScriptRoot
$hasShots = -not $Cases -or @($Cases.Split(',') | Where-Object { $_.Trim() -match '^ShotsUi(?:#|$)' }).Count -gt 0
# UI seeding runs in beforeAll; preserve explicit timeout choices, including shorter ones.
if ($hasShots -and -not $PSBoundParameters.ContainsKey('TimeoutMs')) {
  $TimeoutMs = [Math]::Max($TimeoutMs, 420000)
}
# Validate filters before installing, even with an explicit expected-count override.
$filter = if ($Cases) { $Cases } else { 'all' }
$count = & $node (Join-Path $PSScriptRoot 'affected.mjs') --count $filter
if ($LASTEXITCODE -ne 0) { throw 'Device case count failed' }
if (-not $PSBoundParameters.ContainsKey('Expected')) { $Expected = [int]($count -join '') }
$main = Join-Path $root 'entry\build\default\outputs\default\entry-default-signed.hap'
$test = Join-Path $root 'entry\build\default\outputs\ohosTest\entry-ohosTest-signed.hap'
$log = Join-Path $root 'entry\build\device-test-output.txt'
# Checks compile without signing, so a signed HAP can lag behind the sources; re-sign before installing a stale one.
$stale = & $node (Join-Path $PSScriptRoot 'stale-haps.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Checking signed HAPs failed' }
foreach ($hapTarget in @($stale | Where-Object { $_ })) {
  Write-Host "==> Signing $hapTarget (signed HAP is older than its sources)"
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'hvigor.ps1') -Task "$hapTarget@SignHap" -Target $hapTarget -NoIncremental
  if ($LASTEXITCODE -ne 0) { throw "Signing $hapTarget failed" }
}
foreach ($hap in @($main, $test)) {
  if (-not (Test-Path -LiteralPath $hap)) { throw "Missing $hap; build and sign both targets first" }
}
& $hdc -t $Target install -r $main
if ($LASTEXITCODE -ne 0) { throw 'Installing the main HAP failed' }
& $hdc -t $Target install -r $test
if ($LASTEXITCODE -ne 0) { throw 'Installing the test HAP failed' }
# Each suite gets a fresh app process and UI test database; shared database growth slows later suites.
$runs = & $node (Join-Path $PSScriptRoot 'affected.mjs') --runs $filter
if ($LASTEXITCODE -ne 0) { throw 'Device run grouping failed' }
$caseRuns = @($runs | Where-Object { $_ })
$outputs = @()
$hdcCodes = @()
$runFailed = $true
try {
  foreach ($caseRun in $caseRuns) {
    $caseArgs = @('-s', 'class', $caseRun)
    $result = Invoke-WatchedRun $hdc $node $Target $TimeoutMs $caseArgs $caseRun
    $output = $result.Output
    $hdcCodes += $result.ExitCode
    Write-Host $output
    # Keep each invocation boundary so the judge uses its final summary, not interim totals.
    $outputs += "==> aa test invocation`n$output"
    [IO.File]::WriteAllText($log, ($outputs -join "`n"), [Text.UTF8Encoding]::new($false))
  }
  # aa test can exit 0 even when cases fail; the summary judge decides.
  & $node (Join-Path $PSScriptRoot 'device-summary.mjs') $Expected $log
  if ($LASTEXITCODE -ne 0) { throw 'Device tests did not all pass' }
  if (@($hdcCodes | Where-Object { $_ -ne 0 }).Count -gt 0) { throw "hdc exit codes: $($hdcCodes -join ', ')" }
  $runFailed = $false
} finally {
  if ($hasShots) {
    try {
      $buildRoot = [IO.Path]::GetFullPath((Join-Path $root 'entry\build'))
      $shots = [IO.Path]::GetFullPath((Join-Path $buildRoot 'shots'))
      # Only this local build folder may be recursively removed, never a device path.
      if ((Split-Path -Parent $shots) -ne $buildRoot -or (Split-Path -Leaf $shots) -ne 'shots') {
        throw 'Screenshot destination escaped the local build folder'
      }
      if (Test-Path -LiteralPath $shots) { Remove-Item -LiteralPath $shots -Recurse -Force }
      New-Item -ItemType Directory -Path $shots | Out-Null
      & $hdc -t $Target file recv '/data/app/el2/100/base/com.app.nianji/cache/shots/' $shots
      $pullCode = $LASTEXITCODE
      # hdc receives a directory as shots/shots; move its files into the requested local root.
      $nestedShots = [IO.Path]::GetFullPath((Join-Path $shots 'shots'))
      if ((Split-Path -Parent $nestedShots) -ne $shots) { throw 'Nested screenshot folder escaped destination' }
      if (Test-Path -LiteralPath $nestedShots) {
        Get-ChildItem -LiteralPath $nestedShots -File | ForEach-Object {
          Move-Item -LiteralPath $_.FullName -Destination (Join-Path $shots $_.Name) -Force
        }
        Remove-Item -LiteralPath $nestedShots -Recurse -Force
      }
      $shotCount = @(Get-ChildItem -LiteralPath $shots -File -Filter '*.png').Count
      Write-Host "==> Screenshots: $shots ($shotCount PNG files)"
      if ($pullCode -ne 0) { throw 'Pulling screenshots failed' }
    } catch {
      # Preserve the test failure when screenshot collection also fails.
      if ($runFailed) { Write-Warning "Screenshot collection failed: $_" } else { throw }
    }
  }
}
Write-Host '==> device tests passed'
