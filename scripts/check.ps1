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
$previousTestContext = $env:NODE_TEST_CONTEXT
$gitHookVars = @('GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR', 'GIT_PREFIX')
$previousGitEnv = @{}
foreach ($v in $gitHookVars) { $previousGitEnv[$v] = [Environment]::GetEnvironmentVariable($v, 'Process') }

function Format-WinArg([string]$Arg) {
  if ($null -eq $Arg -or $Arg.Length -eq 0) { return '""' }
  if ($Arg -notmatch '[\s"]') { return $Arg }
  $sb = [System.Text.StringBuilder]::new('"')
  $slashes = 0
  foreach ($ch in $Arg.ToCharArray()) {
    if ($ch -eq '\') { $slashes++ }
    elseif ($ch -eq '"') {
      [void]$sb.Append('\', $slashes * 2 + 1).Append('"')
      $slashes = 0
    } else {
      if ($slashes -gt 0) { [void]$sb.Append('\', $slashes); $slashes = 0 }
      [void]$sb.Append($ch)
    }
  }
  if ($slashes -gt 0) { [void]$sb.Append('\', $slashes * 2) }
  [void]$sb.Append('"')
  return $sb.ToString()
}

function Resolve-TimeoutSec([string]$EnvName, [int]$DefaultSec) {
  $raw = [Environment]::GetEnvironmentVariable($EnvName, 'Process')
  $parsed = 0
  if ($raw -and [int]::TryParse($raw.Trim(), [ref]$parsed) -and $parsed -gt 0) {
    return [Math]::Min($parsed, 86400)
  }
  return [Math]::Min([Math]::Max($DefaultSec, 1), 86400)
}

function Invoke-BoundedProcess([string]$Stage, [string]$FilePath, [string[]]$ArgumentList, [int]$LimitSeconds) {
  $safeLimit = [Math]::Min([Math]::Max($LimitSeconds, 1), 86400)
  $psi = [System.Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = $FilePath
  $psi.Arguments = (($ArgumentList | ForEach-Object { Format-WinArg $_ }) -join ' ')
  $psi.WorkingDirectory = (Get-Location).Path
  $psi.UseShellExecute = $false
  $proc = [System.Diagnostics.Process]::new()
  $proc.StartInfo = $psi
  try {
    [void]$proc.Start()
    if (-not $proc.WaitForExit($safeLimit * 1000)) {
      $procId = $proc.Id
      try { & taskkill /PID $procId /T /F 2>$null | Out-Null } catch {}
      try { if (-not $proc.HasExited) { $proc.Kill() } } catch {}
      try { [void]$proc.WaitForExit(5000) } catch {}
      [Console]::Error.WriteLine("[timeout] $Stage exceeded ${safeLimit}s (PID=$procId); killed process tree")
      return 124
    }
    return $proc.ExitCode
  } finally {
    $proc.Dispose()
  }
}

Push-Location $root
try {
  if (-not (Test-Path -LiteralPath $node)) { throw "DevEco node.exe not found at $node (set DEVECO_HOME)" }

  if ((Test-Path -LiteralPath (Join-Path $root '.git')) -and (Get-Command git -ErrorAction SilentlyContinue)) {
    $hooksPath = [string](& git config --get core.hooksPath 2>$null)
    if ($LASTEXITCODE -ne 0 -or $hooksPath.Trim() -ne '.githooks') {
      Write-Warning 'Git core.hooksPath is not set to .githooks; run: git config core.hooksPath .githooks'
    }
  }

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

  # Clear inherited NODE_TEST_CONTEXT and git-hook repo overrides so nested temp-repo tests never read the outer index.
  $env:NODE_TEST_CONTEXT = $null
  foreach ($v in $gitHookVars) { [Environment]::SetEnvironmentVariable($v, $null, 'Process') }

  # Keep @(...) outside if so PowerShell 5.1 does not unwrap a single-item array into a string.
  $nodeTests = @(if ($Affected) { $plan.nodeTests } else {
    Get-ChildItem -Path (Join-Path $root 'tests') -Filter '*.test.mjs' -Name | ForEach-Object { "tests/$_" }
  })
  $androidOnly = ($Affected -or $Commit) -and $plan.files.Count -gt 0 -and
    (@($plan.files | Where-Object { $_.category -ne 'android' -and $_.path -ne 'scripts/android-gradle.ps1' }).Count -eq 0)
  $typeCheck = (-not $Affected -and -not $androidOnly) -or $plan.tsc
  $compileMain = if ($Affected -or $Commit) { $plan.compile.main } else { -not $Quick }
  $compileTest = if ($Affected -or $Commit) { $plan.compile.test } else { -not $Quick }
  $androidChanged = if ($Affected -or $Commit) {
    @($plan.files | Where-Object { $_.category -eq 'android' -or $_.path -eq 'scripts/android-gradle.ps1' }).Count -gt 0
  } else {
    (-not $Quick) -and (Test-Path -LiteralPath (Join-Path $root 'android/settings.gradle.kts'))
  }
  $androidAppChanged = if ($Affected -or $Commit) {
    @($plan.files | Where-Object { $_.path -like 'android/app/*' -or $_.path -eq 'android/gradle/libs.versions.toml' -or $_.path -eq 'android/build.gradle.kts' }).Count -gt 0
  } else {
    $androidChanged
  }

  # Share the commands across modes; Commit checks all host tests before spending time compiling.
  $runHost = {
    # An empty --test argument list would discover and run every test.
    if ($nodeTests.Count -gt 0) {
      Write-Host '==> node --test'
      $nodeTimeout = Resolve-TimeoutSec 'NIANJI_NODE_TEST_TIMEOUT_SEC' 300
      $nodeArgs = @('--no-warnings', '--import', './tests/register-ets.mjs', '--test', '--test-timeout=60000') + $nodeTests
      $nodeExit = Invoke-BoundedProcess -Stage 'node --test' -FilePath $node -ArgumentList $nodeArgs -LimitSeconds $nodeTimeout
      if ($nodeExit -ne 0) { throw "node --test failed (exit $nodeExit)" }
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
    if ($androidChanged) {
      $hasAndroidJdk = ($env:ANDROID_JDK_HOME -and (Test-Path -LiteralPath (Join-Path $env:ANDROID_JDK_HOME 'bin\java.exe'))) -or
        (@(Get-ChildItem -Directory -ErrorAction SilentlyContinue 'D:\Apps\Android\jdk-21*' |
          Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin\java.exe') }).Count -gt 0)
      if ($hasAndroidJdk) {
        $gradleTasks = @(':core-domain:test', ':core-application:test', ':core-presentation:test')
        if ($androidAppChanged) { $gradleTasks += ':app:compileDebugKotlin' }
        Write-Host ('==> Android Gradle (' + ($gradleTasks -join ' ') + ')')
        & (Join-Path $PSScriptRoot 'android-gradle.ps1') @gradleTasks '--console=plain'
        if ($LASTEXITCODE -ne 0) { throw 'Android Gradle verification failed' }
      } elseif ($Affected -or $Commit) {
        throw 'Android files changed but JDK 21 was not found under ANDROID_JDK_HOME or D:\Apps\Android\jdk-21*; cannot skip verification.'
      } else {
        Write-Warning 'Android JDK 21 not found under ANDROID_JDK_HOME or D:\Apps\Android\jdk-21*; skipped Android Gradle tasks in full HarmonyOS check.'
      }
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
    if ($plan.full) { Write-Host ('==> Full storage foundation: ' + $plan.full) }
  }
} finally {
  $env:NODE_TEST_CONTEXT = $previousTestContext
  foreach ($v in $gitHookVars) { [Environment]::SetEnvironmentVariable($v, $previousGitEnv[$v], 'Process') }
  Pop-Location
}
Write-Host '==> check.ps1 passed'
