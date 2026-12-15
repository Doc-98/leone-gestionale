<#
.SYNOPSIS
  Carica o rimuove il dataset ad alto volume (~8.000 anagrafiche clienti + 300 staff)
  nel database PostgreSQL di test locale (predefinito: gestionale_agy).

.DESCRIPTION
  Esegue backend\src\main\resources\db\volume\R__dati_volume.sql (idempotente) tramite
  il container Docker Compose di infra\docker-compose.yml (o tramite psql locale se presente).
  Non tocca il database di Claude (gestionale_claude) né i dati demo esistenti.

.EXAMPLE
  .\scripts\carica-volume.ps1                      # carica 8.000 clienti + 300 staff su gestionale_agy
  .\scripts\carica-volume.ps1 -Database gestionale # carica sul DB predefinito di docker-compose
  .\scripts\carica-volume.ps1 -SoloConteggi        # mostra i conteggi attuali senza modificare nulla
  .\scripts\carica-volume.ps1 -Rimuovi             # rimuove i soli dati volume lasciando intatta la demo
#>
param(
    [string]$Database = 'gestionale_agy',
    [string]$Utente = 'gestionale',
    [switch]$Rimuovi,
    [switch]$SoloConteggi
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$compose = Join-Path $root 'infra\docker-compose.yml'
$sqlCarica = Join-Path $root 'backend\src\main\resources\db\volume\R__dati_volume.sql'
$sqlRimuovi = Join-Path $root 'scripts\rimuovi-volume.sql'

if ($Database -eq 'gestionale_claude') {
    Write-Error "Sicurezza: questo script non opera sul database di Claude (gestionale_claude). Usa gestionale_agy o gestionale."
    exit 1
}

function Esegui-Sql([string]$ContenutoSql) {
    $usaDocker = $false
    if (Get-Command docker -ErrorAction SilentlyContinue) {
        $cid = (& docker compose -f $compose ps -q db 2>$null)
        if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($cid)) {
            $usaDocker = $true
        }
    }

    if ($usaDocker) {
        $ContenutoSql | & docker compose -f $compose exec -T db psql -v ON_ERROR_STOP=1 -U $Utente -d $Database
        if ($LASTEXITCODE -ne 0) { throw "Errore psql via Docker (codice $LASTEXITCODE)." }
    } elseif (Get-Command psql -ErrorAction SilentlyContinue) {
        $env:PGPASSWORD = if ($env:DB_PASSWORD) { $env:DB_PASSWORD } else { 'gestionale' }
        $ContenutoSql | & psql -v ON_ERROR_STOP=1 -h localhost -p 5432 -U $Utente -d $Database
        if ($LASTEXITCODE -ne 0) { throw "Errore psql locale (codice $LASTEXITCODE)." }
    } else {
        throw "Né container Docker (infra\docker-compose.yml) attivo né psql locale trovati. Avvia prima Docker Desktop e il database."
    }
}

$sqlConteggi = @"
SELECT
  (SELECT count(*) FROM persona) AS persone_totali,
  (SELECT count(*) FROM persona WHERE id::text LIKE 'b0000000-0000-4000-8000-%') AS clienti_volume,
  (SELECT count(*) FROM persona WHERE id::text LIKE 'c0000000-0000-4000-8000-%') AS staff_volume,
  (SELECT count(*) FROM account) AS account_totali,
  (SELECT count(*) FROM legame) AS legami_famiglia,
  (SELECT count(*) FROM braccialetto) AS braccialetti,
  (SELECT count(*) FROM abbonamento) AS abbonamenti,
  (SELECT count(*) FROM addebito) AS addebiti,
  (SELECT count(*) FROM pagamento) AS pagamenti,
  (SELECT count(*) FROM passaggio) AS passaggi,
  (SELECT count(*) FROM turno) AS turni;
"@

if ($SoloConteggi) {
    Write-Host "Conteggi attuali su database «$Database»:" -ForegroundColor Cyan
    Esegui-Sql $sqlConteggi
    exit 0
}

if ($Rimuovi) {
    Write-Host "Rimozione dataset volume dal database «$Database»..." -ForegroundColor Yellow
    $sql = Get-Content -LiteralPath $sqlRimuovi -Raw -Encoding UTF8
    Esegui-Sql $sql
    Write-Host "Rimozione completata. Conteggi aggiornati:" -ForegroundColor Green
    Esegui-Sql $sqlConteggi
    exit 0
}

Write-Host "Caricamento dataset volume (8.000 clienti + 300 staff) su database «$Database»..." -ForegroundColor Cyan
$sql = Get-Content -LiteralPath $sqlCarica -Raw -Encoding UTF8
Esegui-Sql $sql
Write-Host "`nCompletato! Riepilogo tabelle su «$Database»:" -ForegroundColor Green
Esegui-Sql $sqlConteggi
