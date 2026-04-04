Param(
  [string]$BranchName = 'fix/nativeproxy-security-exception',
  [string]$CommitMessage = 'Defensive: catch SecurityException in NativeModulesProxy#getConstants()',
  [string]$PrTitle = 'Defensive handling for SecurityException in NativeModulesProxy#getConstants()',
  [string]$PrBodyFile = 'patches/PR_DESCRIPTION_expo-modules-core_nativeproxy.md'
)

Write-Output "Running create-pr script (branch=$BranchName)"

function CommandExists($cmd) {
  try { & $cmd --version *> $null; return $true } catch { return $false }
}

if (-not (CommandExists git)) {
  Write-Error 'git is not available in PATH. Install Git and re-run this script.'; exit 1
}

$cwd = Get-Location

Write-Output 'Checking git status...'
try {
  $isInside = git rev-parse --is-inside-work-tree 2>$null
} catch {
  Write-Error 'Not a git repository. Initialize or run inside a repo.'; exit 1
}

Write-Output "Creating branch $BranchName"
git checkout -b $BranchName

Write-Output 'Adding files to commit'
git add tools/native-patches/NativeModulesProxy.java 2>$null || Write-Output 'Native patch not present'
git add patches/* scripts/apply-patches.ps1 package.json 2>$null

Write-Output 'Committing changes'
git commit -m "$CommitMessage" || Write-Output 'No changes to commit or commit failed.'

Write-Output 'Pushing branch to origin'
git push -u origin HEAD

if (CommandExists gh) {
  Write-Output 'Creating draft PR with gh'
  if (Test-Path $PrBodyFile) {
    gh pr create --title "$PrTitle" --body-file "$PrBodyFile" --draft
  } else {
    gh pr create --title "$PrTitle" --body "See patches/PR_DESCRIPTION_expo-modules-core_nativeproxy.md" --draft
  }
} else {
  Write-Output 'gh CLI not found. PR not created automatically.'
  Write-Output 'To create PR manually run:'
  Write-Output "  git push -u origin $BranchName"
  Write-Output "Then open a PR on GitHub using the web UI and paste the contents of $PrBodyFile"
}

Write-Output 'Done.'
