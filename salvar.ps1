<#
    salvar.ps1 — manda o trabalho para o GitHub num comando so.

    Uso:
        .\salvar.ps1 "o que mudou"
        .\salvar.ps1              (ele pergunta a mensagem)

    O que ele faz, em ordem:
      1. confere que voce esta na pasta certa
      2. avisa se algum arquivo sensivel escapou do .gitignore
      3. mostra o que vai subir e espera voce confirmar
      4. commita e envia

    Ele NAO commita sozinho no fundo. Isso e de proposito: um commit sem
    mensagem util e um commit que nao serve pra voltar atras depois.
#>

param(
    [Parameter(Position = 0, ValueFromRemainingArguments = $true)]
    [string[]]$Mensagem
)

$ErrorActionPreference = "Stop"

# --- 1. estamos num repositorio? -------------------------------------
if (-not (Test-Path ".git")) {
    Write-Host "Isto nao e a pasta do projeto — nao ha repositorio git aqui." -ForegroundColor Red
    Write-Host "Va para a pasta central-zen e rode de novo."
    exit 1
}

# --- 2. tem algo para salvar? ----------------------------------------
$pendentes = git status --porcelain
if (-not $pendentes) {
    Write-Host "Nada mudou desde o ultimo envio. Tudo ja esta no GitHub." -ForegroundColor Green
    exit 0
}

git add -A | Out-Null

# --- 3. escapou algum segredo? ---------------------------------------
# Confere pelo NOME do arquivo, nao por "contem o texto". Antes, ".env" casava
# com ".env.example" e o script barrava um arquivo que deve, sim, ir para o git.
$perigosos = @(
    '(^|/)\.env$',                     # o .env de verdade (nao o .env.example)
    '(^|/)db\.sqlite3(-wal|-shm)?$',   # o banco de desenvolvimento
    '(^|/)(\.venv|venv|node_modules|media)/'
)
$staged = git diff --cached --name-only
$achados = @()
foreach ($p in $perigosos) {
    $achados += $staged | Where-Object { $_ -match $p }
}

if ($achados.Count -gt 0) {
    Write-Host ""
    Write-Host "PARE. Estes arquivos nao deveriam ir para o GitHub:" -ForegroundColor Red
    $achados | ForEach-Object { Write-Host "   $_" -ForegroundColor Red }
    Write-Host ""
    Write-Host "Eles guardam senha, chave de API ou dados. Desfazendo o preparo."
    Write-Host "Confira o .gitignore antes de tentar de novo."
    git reset | Out-Null
    exit 1
}

# --- 4. mostra o que vai subir ---------------------------------------
Write-Host ""
Write-Host "Vai subir:" -ForegroundColor Cyan
git diff --cached --name-status | ForEach-Object { Write-Host "   $_" }
Write-Host ""

# --- 5. a mensagem ----------------------------------------------------
$texto = ($Mensagem -join " ").Trim()
if (-not $texto) {
    $texto = Read-Host "Descreva em poucas palavras o que mudou"
    $texto = $texto.Trim()
}
if (-not $texto) {
    Write-Host "Sem mensagem, sem commit. Desfazendo o preparo." -ForegroundColor Yellow
    git reset | Out-Null
    exit 1
}

# --- 6. commit e envio ------------------------------------------------
git commit -m $texto
if ($LASTEXITCODE -ne 0) { Write-Host "O commit falhou." -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "Enviando para o GitHub..." -ForegroundColor Cyan
git push
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "O commit foi feito, mas o envio falhou." -ForegroundColor Yellow
    Write-Host "Seu trabalho esta salvo no historico local. Tente 'git push' de novo quando houver internet."
    exit 1
}

Write-Host ""
Write-Host "Pronto. Tudo no GitHub." -ForegroundColor Green
