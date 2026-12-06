# Confere o registro financeiro (PaymentRecord) com os pagamentos do app e com o Stripe, em PRODUÇÃO.
# Uso (na raiz do projeto):
#   powershell -ExecutionPolicy Bypass -File scripts/prod-reconcile-payments.ps1          # SÓ RELATÓRIO: nada é gravado
#   powershell -ExecutionPolicy Bypass -File scripts/prod-reconcile-payments.ps1 -Apply   # aplica as correções seguras
#
# - A conexão e a chave do Stripe são pedidas na hora (digitação oculta) e NUNCA são gravadas em arquivo.
# - Não imprime a URL (só o host). Define as variáveis apenas neste processo e as remove ao final.
# - Use uma chave RESTRITA do Stripe com permissão só de LEITURA (Checkout Sessions, PaymentIntents e Charges).
# - Diferença de valor nunca é corrigida sozinha; só aparece no relatório.

param([switch] $Apply)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path (Join-Path (Get-Location) 'scripts/reconcile-payment-ledger.mjs'))) { throw 'Rode na raiz do projeto.' }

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

  $stripeKey = Read-Secret 'Chave restrita (somente leitura) do Stripe de produção. Deixe em branco para conferir só o banco'
  if ($stripeKey) { $env:STRIPE_SECRET_KEY = $stripeKey } else { Remove-Item Env:STRIPE_SECRET_KEY -ErrorAction SilentlyContinue }

  if ($Apply) {
    $answer = Read-Host "`nO host acima é o de PRODUÇÃO e você quer aplicar as correções seguras? Digite SIM para continuar"
    if ($answer -ne 'SIM') { Write-Host 'Cancelado. Nada foi alterado.'; return }
    node scripts/reconcile-payment-ledger.mjs --allow-remote --apply
  }
  else {
    node scripts/reconcile-payment-ledger.mjs --allow-remote
    Write-Host "`nPara aplicar as correções seguras, rode o mesmo comando com -Apply." -ForegroundColor Cyan
  }
}
finally {
  Remove-Item Env:DATABASE_URL, Env:DIRECT_URL -ErrorAction SilentlyContinue
  if ($previousStripeKey) { $env:STRIPE_SECRET_KEY = $previousStripeKey }
  else { Remove-Item Env:STRIPE_SECRET_KEY -ErrorAction SilentlyContinue }
}
