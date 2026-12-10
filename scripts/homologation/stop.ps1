# AUD-02 · encerra o ambiente de homologação. Para SOMENTE o que o start.ps1 iniciou (por PID e horário de início).
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\homologation\stop.ps1 [-Reset]
#   (sem opção)  para app, proxy TLS, Flask e o Supabase local; os dados sintéticos são mantidos
#   -Reset       além disso APAGA o banco local, as senhas sintéticas, o certificado e a chave de assinatura
# Não desliga o Docker Desktop (é seu) e não remove a regra de firewall (precisa de administrador: firewall.ps1 -Close).
param([switch]$Reset)
$ErrorActionPreference = 'Continue'
. "$PSScriptRoot\common.ps1"
Set-Location $Root

Write-Step 'Encerrando app, proxy TLS e Flask'
foreach ($item in (Read-Pids)) {
  $p = Get-Process -Id $item.pid -ErrorAction SilentlyContinue
  if ($p -and $p.StartTime.ToFileTimeUtc() -eq [int64]$item.start) {
    & taskkill /PID $item.pid /T /F | Out-Null     # a árvore inteira deste PID, nada além dele
    Write-Host "Encerrado: $($item.name) (PID $($item.pid))"
  } else { Write-Host "Já parado: $($item.name)" }
}
Remove-Item -Force -ErrorAction SilentlyContinue $PidFile

Write-Step 'Parando o Supabase local'
if (Get-Command docker -ErrorAction SilentlyContinue) {
  $extra = if ($Reset) { @('--no-backup') } else { @() }
  $code = Invoke-Native 'npx.cmd' (@('--yes', "supabase@$CliVersion", 'stop') + $extra) (Join-Path $Logs 'supabase-stop.log') (Join-Path $Logs 'supabase-stop.err.log')
  if ($code -ne 0) { Write-Host "supabase stop retornou $code (veja $Logs\supabase-stop.err.log)." -ForegroundColor Yellow }
}

if ($Reset) {
  Write-Step 'Apagando credenciais sintéticas, certificado, venv e chave de assinatura'
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $State
  Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $Root 'supabase\signing_keys.json')
}

Write-Step 'Conferência'
foreach ($port in $Ports.Keys) {
  $l = @(Get-Listeners $port)
  if ($l.Count -eq 0) { Write-Host "OK   porta $port livre" -ForegroundColor Green } else { Write-Host "AINDA EM USO: porta $port ($($Ports["$port"])) em $($l -join ', ')" -ForegroundColor Yellow }
}
if (Get-NetFirewallRule -DisplayName 'Koinon homologacao AUD-02*' -ErrorAction SilentlyContinue) {
  Write-Host 'A regra de firewall da porta 3000 ainda existe. Para removê-la, em PowerShell como administrador:' -ForegroundColor Yellow
  Write-Host '  powershell -ExecutionPolicy Bypass -File scripts\homologation\firewall.ps1 -Close'
}
Write-Host 'Pronto. O Docker Desktop continua aberto: feche-o pela bandeja se não for usá-lo.'
