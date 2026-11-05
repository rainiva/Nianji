param(
  # 额外运行 TypeScript 严格类型检查；需要 npx 能取得 typescript，首次可能联网较慢。
  [switch]$TypeCheck
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  $version = (& node --version).TrimStart('v').Split('.')
  if ([int]$version[0] -lt 22 -or ([int]$version[0] -eq 22 -and [int]$version[1] -lt 18)) {
    throw "Node.js 22.18 or newer is required to run TypeScript directly (found $(node --version))"
  }

  Write-Host '==> node --test'
  & node --no-warnings --import ./tests/register-ets.mjs --test (Get-ChildItem -Path (Join-Path $root 'tests') -Filter '*.test.mjs' -Name | ForEach-Object { "tests/$_" })
  if ($LASTEXITCODE -ne 0) { throw 'node --test failed' }

  Write-Host '==> python -m unittest'
  & python -B -m unittest discover -s tests -p 'test_*.py'
  if ($LASTEXITCODE -ne 0) { throw 'python unittest failed' }

  if ($TypeCheck) {
    Write-Host '==> tsc --noEmit'
    & npx --yes -p typescript@5.6.3 tsc --noEmit --strict --target ES2022 --module nodenext --moduleResolution nodenext --allowImportingTsExtensions --skipLibCheck (Get-ChildItem -Path (Join-Path $root 'reference/src') -Filter '*.ts' | ForEach-Object { $_.FullName })
    if ($LASTEXITCODE -ne 0) { throw 'tsc failed' }
  }
} finally {
  Pop-Location
}
Write-Host '==> check.ps1 passed'
