# Build debug APK (signed with debug keystore). Requires Android SDK and network for Gradle deps.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$JdkDir = Get-ChildItem -Path (Join-Path $Root ".jdks") -Directory -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $JdkDir) {
  Write-Host "Downloading JDK 17 into .jdks (first run only)..."
  $base = Join-Path $Root ".jdks"
  New-Item -ItemType Directory -Force -Path $base | Out-Null
  $zip = Join-Path $base "jdk17.zip"
  Invoke-WebRequest -Uri "https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse?project=jdk" -OutFile $zip -UseBasicParsing
  Expand-Archive -Path $zip -DestinationPath $base -Force
  Remove-Item $zip
  $JdkDir = Get-ChildItem -Path $base -Directory | Where-Object { $_.Name -like "jdk-*" } | Select-Object -First 1
}

$env:JAVA_HOME = $JdkDir.FullName
$env:Path = "$($env:JAVA_HOME)\bin;" + $env:Path

$sdk = "$env:LOCALAPPDATA\Android\Sdk"
if (-not (Test-Path $sdk)) { $sdk = "$env:USERPROFILE\AppData\Local\Android\Sdk" }
if (-not (Test-Path $sdk)) { throw "Android SDK not found. Install Android Studio or set ANDROID_HOME." }
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk

$localProps = Join-Path $Root "android/local.properties"
$sdkDirProp = "sdk.dir=" + ($sdk -replace "\\", "/")
if (-not (Test-Path $localProps)) {
  Set-Content -Path $localProps -Value $sdkDirProp -Encoding UTF8
}

Set-Location (Join-Path $Root "android")
.\gradlew.bat assembleDebug --no-daemon

$apk = Join-Path $Root "android/app/build/outputs/apk/debug/app-debug.apk"
if (Test-Path $apk) {
  Write-Host ""
  Write-Host "APK: $apk"
} else {
  Write-Host "Build finished but APK path not found."
}
