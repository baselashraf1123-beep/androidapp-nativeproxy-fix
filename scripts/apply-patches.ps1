Write-Output 'Applying native patches...'
$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Definition
$source = Join-Path $scriptRoot '..\tools\native-patches\NativeModulesProxy.java'
$dest = "node_modules\expo-modules-core\android\src\main\java\expo\modules\adapters\react\NativeModulesProxy.java"
if (Test-Path $source) {
  $destDir = Split-Path $dest -Parent
  if (-not (Test-Path $destDir)) { New-Item -ItemType Directory -Path $destDir -Force | Out-Null }
  Copy-Item -Path $source -Destination $dest -Force
  Write-Output "Copied $source -> $dest"
} else {
  Write-Output "Patch source not found: $source"
}

Write-Output 'Done.'
