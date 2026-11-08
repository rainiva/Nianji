param(
  [Parameter(Mandatory = $true)][string]$Target,
  [int]$Expected = 42,
  [int]$TimeoutMs = 180000
)
$ErrorActionPreference = 'Stop'
$studio = if ($env:DEVECO_HOME) { $env:DEVECO_HOME } else { 'D:\Apps\DevEco Studio' }
$hdc = Join-Path $studio 'sdk\default\openharmony\toolchains\hdc.exe'
$node = Join-Path $studio 'tools\node\node.exe'
$root = Split-Path -Parent $PSScriptRoot
$main = Join-Path $root 'entry\build\default\outputs\default\entry-default-signed.hap'
$test = Join-Path $root 'entry\build\default\outputs\ohosTest\entry-ohosTest-signed.hap'
$log = Join-Path $root 'entry\build\device-test-output.txt'
foreach ($hap in @($main, $test)) {
  if (-not (Test-Path -LiteralPath $hap)) { throw "Missing $hap; build and sign both targets first" }
}
& $hdc -t $Target install -r $main
if ($LASTEXITCODE -ne 0) { throw 'Installing the main HAP failed' }
& $hdc -t $Target install -r $test
if ($LASTEXITCODE -ne 0) { throw 'Installing the test HAP failed' }
$output = & $hdc -t $Target shell aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s timeout $TimeoutMs | Out-String
$hdcCode = $LASTEXITCODE
Write-Host $output
Set-Content -LiteralPath $log -Value $output -Encoding UTF8
if ($hdcCode -ne 0) { throw "hdc exited with $hdcCode" }
# aa test can exit 0 even when cases fail; the summary judge decides.
& $node (Join-Path $PSScriptRoot 'device-summary.mjs') $Expected $log
if ($LASTEXITCODE -ne 0) { throw 'Device tests did not all pass' }
Write-Host '==> device tests passed'
