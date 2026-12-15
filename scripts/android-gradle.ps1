$ErrorActionPreference = 'Stop'
$GradleArgs = if ($args.Count -gt 0) { @($args) } else { @(':core-domain:test', ':core-application:test', ':core-presentation:test') }
$repoRoot = Split-Path -Parent $PSScriptRoot
$androidDir = Join-Path $repoRoot 'android'

function Get-VersionSortKey([string]$Name) {
  $nums = [regex]::Matches($Name, '\d+') | ForEach-Object { $_.Value.PadLeft(8, '0') }
  return ($nums -join '.') + '|' + $Name
}

function Resolve-Jdk21 {
  if ($env:ANDROID_JDK_HOME -and (Test-Path -LiteralPath (Join-Path $env:ANDROID_JDK_HOME 'bin\java.exe'))) {
    return (Resolve-Path -LiteralPath $env:ANDROID_JDK_HOME).Path
  }
  if (Test-Path -LiteralPath 'D:\Apps\Android') {
    $candidates = @(Get-ChildItem -Directory -ErrorAction SilentlyContinue 'D:\Apps\Android\jdk-21*' |
      Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin\java.exe') } |
      Sort-Object { Get-VersionSortKey $_.Name } -Descending)
    if ($candidates.Count -gt 0) {
      return $candidates[0].FullName
    }
  }
  throw 'JDK 21 not found. Set ANDROID_JDK_HOME or install JDK 21 under D:\Apps\Android\jdk-21*.'
}

function Resolve-AndroidSdk {
  foreach ($cand in @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, 'D:\Apps\Android\Sdk')) {
    if ($cand -and (Test-Path -LiteralPath $cand)) {
      return (Resolve-Path -LiteralPath $cand).Path
    }
  }
  throw 'Android SDK not found. Set ANDROID_HOME or install SDK under D:\Apps\Android\Sdk.'
}

function Resolve-WrapperGradleVersion([string]$Dir) {
  $propsPath = Join-Path $Dir 'gradle\wrapper\gradle-wrapper.properties'
  if (-not (Test-Path -LiteralPath $propsPath)) { return $null }
  $text = Get-Content -Raw -LiteralPath $propsPath
  if ($text -match 'gradle-([0-9][0-9.]+)-(?:bin|all)\.zip') { return $Matches[1] }
  return $null
}

$jdk21 = Resolve-Jdk21
$sdkDir = Resolve-AndroidSdk
$gradleUserHome = if ($env:GRADLE_USER_HOME) {
  $env:GRADLE_USER_HOME
} elseif (Test-Path -LiteralPath 'D:\Apps\Android') {
  'D:\Apps\Android\gradle-home'
} else {
  Join-Path $HOME '.gradle'
}
New-Item -ItemType Directory -Force -Path $gradleUserHome | Out-Null

$escapedSdk = $sdkDir.Replace('\', '\\').Replace(':', '\:')
$localProps = Join-Path $androidDir 'local.properties'
$expectedProp = "sdk.dir=$escapedSdk`n"
if (-not (Test-Path -LiteralPath $localProps) -or (Get-Content -Raw -LiteralPath $localProps) -ne $expectedProp) {
  [System.IO.File]::WriteAllText($localProps, $expectedProp, (New-Object System.Text.UTF8Encoding($false)))
}

$wrapper = Join-Path $androidDir 'gradlew.bat'
$wrapperVersion = Resolve-WrapperGradleVersion $androidDir
$gradleExe = $null
if ($wrapperVersion -and (Test-Path -LiteralPath "D:\Apps\Android\gradle-$wrapperVersion\bin\gradle.bat")) {
  $gradleExe = "D:\Apps\Android\gradle-$wrapperVersion\bin\gradle.bat"
} elseif (Test-Path -LiteralPath $wrapper) {
  $gradleExe = $wrapper
} elseif (Test-Path -LiteralPath 'D:\Apps\Android') {
  $portable = @(Get-ChildItem -Directory -ErrorAction SilentlyContinue 'D:\Apps\Android\gradle-*' |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin\gradle.bat') } |
    Sort-Object { Get-VersionSortKey $_.Name } -Descending)
  if ($portable.Count -gt 0) {
    $gradleExe = Join-Path $portable[0].FullName 'bin\gradle.bat'
  }
}
if (-not $gradleExe) {
  throw 'Neither android/gradlew.bat nor a matching portable Gradle under D:\Apps\Android\gradle-* was found.'
}

$oldJavaHome = $env:JAVA_HOME
$oldAndroidHome = $env:ANDROID_HOME
$oldAndroidSdkRoot = $env:ANDROID_SDK_ROOT
$oldGradleHome = $env:GRADLE_USER_HOME
try {
  $env:JAVA_HOME = $jdk21
  $env:ANDROID_HOME = $sdkDir
  $env:ANDROID_SDK_ROOT = $sdkDir
  $env:GRADLE_USER_HOME = $gradleUserHome
  $escapedJdk = $jdk21.Replace('\', '/')
  & $gradleExe -p $androidDir "-Dorg.gradle.java.home=$escapedJdk" @GradleArgs
  exit $LASTEXITCODE
} finally {
  $env:JAVA_HOME = $oldJavaHome
  $env:ANDROID_HOME = $oldAndroidHome
  $env:ANDROID_SDK_ROOT = $oldAndroidSdkRoot
  $env:GRADLE_USER_HOME = $oldGradleHome
}
