<#
.SYNOPSIS
  Wrapper di verifica compatto per Leone Gestionale (Windows PowerShell).
  Riduce il rumore nei log per gli agenti e stampa sempre il percorso del log completo.

.DESCRIPTION
  Uso:
    .\scripts\verifica.cmd [backend | frontend | static | tutto]

  Variabili d'ambiente rispettate (se impostate, vengono passate invariate al backend):
    TEST_DB_ESTERNO, DB_URL, DB_USER, DB_PASSWORD, SERVER_PORT

  Ambienti demo locali separati (vedi issue GitHub «Lavori in corso» #68):
    Claude:      DB gestionale_claude · backend 8080 · Vite 5173
    Antigravity: DB gestionale_agy    · backend 8081 · Vite 5174 (BACKEND_URL=http://localhost:8081)
#>
param(
  [ValidateSet('backend', 'frontend', 'static', 'tutto')]
  [string]$Ambito = 'tutto'
)

$ErrorActionPreference = 'Continue'
$env:NO_COLOR = '1'
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$script:ExitCode = 0

function Invoke-Backend {
  $log = Join-Path $env:TEMP "leone-verifica-backend-$Stamp.log"
  Push-Location (Join-Path $RepoRoot 'backend')
  try {
    & .\mvnw.cmd -B -ntp verify *> $log
    $code = $LASTEXITCODE
  } finally {
    Pop-Location
  }

  $lines = if (Test-Path $log) { Get-Content $log } else { @() }
  $summary = $lines | Select-String -Pattern 'Tests run: .*Time elapsed:|BUILD (SUCCESS|FAILURE)' | Select-Object -Last 6

  if ($code -eq 0) {
    Write-Output 'BACKEND: OK'
    $summary | ForEach-Object { Write-Output "  $($_.Line)" }
  } else {
    Write-Output "BACKEND: FALLITO (codice $code)"
    $errs = $lines | Select-String -Pattern '^\[ERROR\]' |
      Where-Object { $_.Line -notmatch '^\[ERROR\]\s*$|Re-run Maven|full stack trace|Help 1|^\[ERROR\] -> ' } |
      Select-Object -First 25
    $errs | ForEach-Object { Write-Output "  $($_.Line)" }

    $surefire = Join-Path $RepoRoot 'backend\target\surefire-reports'
    if (Test-Path $surefire) {
      Get-ChildItem $surefire -Filter '*.txt' | ForEach-Object {
        $content = Get-Content $_.FullName -Raw
        if ($content -cmatch 'FAILURE|ERROR') {
          Write-Output "  --- $($_.Name) ---"
          Write-Output ($content.Substring(0, [Math]::Min(2000, $content.Length)))
        }
      }
    }
    $script:ExitCode = $code
  }
  Write-Output "Log backend completo: $log"
}

function Invoke-Frontend {
  $log = Join-Path $env:TEMP "leone-verifica-frontend-$Stamp.log"
  $steps = @(
    @{ Name = 'check'; Cmd = { & npm.cmd run check } },
    @{ Name = 'test';  Cmd = { & npx.cmd vitest run --reporter=dot } },
    @{ Name = 'build'; Cmd = { & npm.cmd run build } }
  )

  Push-Location (Join-Path $RepoRoot 'frontend')
  try {
    foreach ($s in $steps) {
      Add-Content -Path $log -Value "=== frontend: $($s.Name) ==="
      $out = & $s.Cmd 2>&1
      $stepCode = $LASTEXITCODE
      $out | Add-Content -Path $log
      if ($stepCode -ne 0) {
        Write-Output "FRONTEND ($($s.Name)): FALLITO (codice $stepCode)"
        ($out | Select-Object -Last 40) | ForEach-Object { Write-Output "  $_" }
        $script:ExitCode = $stepCode
        break
      } else {
        $last = ($out | Where-Object { "$_" -match 'Test Files|Tests\s+\d|built in|0 errors' } | Select-Object -Last 3)
        Write-Output "FRONTEND ($($s.Name)): OK"
        $last | ForEach-Object { Write-Output "  $_" }
      }
    }
  } finally {
    Pop-Location
  }
  Write-Output "Log frontend completo: $log"
}

function Invoke-Static {
  Push-Location (Join-Path $RepoRoot 'frontend')
  try {
    & npm.cmd run --silent coerenza:static
    if ($LASTEXITCODE -ne 0) { $script:ExitCode = $LASTEXITCODE }
  } finally {
    Pop-Location
  }
}

if ($Ambito -in @('static', 'tutto'))   { Invoke-Static }
if ($Ambito -in @('frontend', 'tutto')) { Invoke-Frontend }
if ($Ambito -in @('backend', 'tutto'))  { Invoke-Backend }

exit $script:ExitCode
