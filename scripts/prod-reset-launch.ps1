# Zera os dados de TESTE no banco de PRODUÇÃO antes do lançamento (scripts/reset-launch-data.mjs).
# Uso (na raiz do projeto):
#   powershell -ExecutionPolicy Bypass -File scripts/prod-reset-launch.ps1          # SIMULAÇÃO: nada é gravado
#   powershell -ExecutionPolicy Bypass -File scripts/prod-reset-launch.ps1 -Apply   # apaga, pedindo confirmação
#
# - A conexão e a chave do Stripe são pedidas na hora (digitação oculta) e NUNCA são gravadas em arquivo.
# - Não imprime a URL (só o host). Define as variáveis apenas neste processo e as remove ao final.
# - Sem a chave do Stripe, pagamentos "pi_" não podem ser verificados e o reset é abortado. Com a chave, o reset
#   também EXPIRA no Stripe os checkouts em aberto de produção antes de apagar (se não conseguir, aborta).
# - O reset aborta com pagamento de produção e só roda uma vez por banco.

param([switch] $Apply)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path (Join-Path (Get-Location) 'scripts/reset-launch-data.mjs'))) { throw 'Rode na raiz do projeto.' }

function Read-Secret([string] $Prompt) {
  $secure = Read-Host $Prompt -AsSecureString
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer).Trim().Trim('"').Trim("'") }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

$previousStripeKey = $env:STRIPE_SECRET_KEY
try {
  $env:DIRECT_URL = Read-Secret 'Cole a conexão DIRETA do banco de produção (DIRECT_URL)'
  if (-not $env:DIRECT_URL) { throw 'Nenhuma conexão informada.' }
  $env:DATABASE_URL = $env:DIRECT_URL
  $dbHost = ([uri]$env:DIRECT_URL).Host
  if (-not $dbHost) { throw 'Conexão inválida.' }
  if ($dbHost -match 'localhost|127\.0\.0\.1') { throw 'A URL aponta para localhost. Abortado: este script é só para produção.' }
  Write-Host "Host: $dbHost"

  $env:STRIPE_SECRET_KEY = Read-Secret 'Chave secreta ou restrita do Stripe usada em produção (necessária se houver pagamentos pi_)'

  if ($Apply) {
    $answer = Read-Host "`nFez o backup (branch/snapshot no Neon) e o host acima é o de PRODUÇÃO? Digite SIM para continuar"
    if ($answer -ne 'SIM') { Write-Host 'Cancelado. Nada foi alterado.'; return }
    node scripts/reset-launch-data.mjs --allow-remote --apply
  }
  else {
    node scripts/reset-launch-data.mjs --allow-remote
    Write-Host "`nPara apagar de verdade, rode o mesmo comando com -Apply." -ForegroundColor Cyan
  }
  if ($LASTEXITCODE -ne 0) { throw "O script terminou com erro ($LASTEXITCODE)." }
}
finally {
  Remove-Item Env:DATABASE_URL, Env:DIRECT_URL -ErrorAction SilentlyContinue
  if ($previousStripeKey) { $env:STRIPE_SECRET_KEY = $previousStripeKey }
  else { Remove-Item Env:STRIPE_SECRET_KEY -ErrorAction SilentlyContinue }
}
