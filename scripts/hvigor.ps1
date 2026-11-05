param(
  [string]$Task = 'default@PackageHap',
  [ValidateSet('debug', 'release')][string]$BuildMode = 'debug',
  [ValidateSet('default', 'ohosTest')][string]$Target = 'default',
  [switch]$NoIncremental
)
$ErrorActionPreference = 'Stop'
$studio = if ($env:DEVECO_HOME) { $env:DEVECO_HOME } else { 'D:\Apps\DevEco Studio' }
$node = Join-Path $studio 'tools\node\node.exe'
$runner = Join-Path $studio 'tools\hvigor\bin\hvigorw.js'
if (-not (Test-Path -LiteralPath $node) -or -not (Test-Path -LiteralPath $runner)) {
  throw "DevEco toolchain not found under $studio (set DEVECO_HOME)"
}
# These variables apply only to this child process tree, never the global environment.
$env:DEVECO_SDK_HOME = Join-Path $studio 'sdk'
$env:JAVA_HOME = Join-Path $studio 'jbr'
$env:NODE_HOME = Join-Path $studio 'tools\node'
$env:PATH = "$studio\tools\node;$studio\tools\ohpm\bin;$env:PATH"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  # DevEco writes signing credentials into the ignored build-profile.json5; copy the template only when absent.
  if (-not (Test-Path -LiteralPath 'build-profile.json5')) {
    Copy-Item -LiteralPath 'build-profile.template.json5' -Destination 'build-profile.json5'
  }
  $extra = @()
  if ($NoIncremental) { $extra += '--no-incremental' }
  & $node $runner $Task --mode module -p product=default -p "module=entry@$Target" -p "buildMode=$BuildMode" --no-daemon @extra
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}
exit $code
