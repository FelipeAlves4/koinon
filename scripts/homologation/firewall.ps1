# AUD-02 · abre/fecha UMA regra de entrada do Firewall do Windows: TCP 3000, só rede Privada, só a sub-rede local.
# Exige PowerShell como ADMINISTRADOR. Nada além da porta do app (3000) é liberado: banco, Supabase, Flask e proxy TLS
# escutam só em loopback e não ganham regra.
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\homologation\firewall.ps1 -Open
#       powershell -ExecutionPolicy Bypass -File scripts\homologation\firewall.ps1 -Close
param([switch]$Open, [switch]$Close)
$ErrorActionPreference = 'Stop'
$name = 'Koinon homologacao AUD-02 (porta 3000, rede privada)'
if ($Open -eq $Close) { throw 'Informe exatamente uma opção: -Open ou -Close.' }
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { throw 'Abra o PowerShell como administrador (botão direito > Executar como administrador) e rode de novo.' }

if ($Open) {
  if (Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue) { Write-Host 'A regra já existe.'; exit 0 }
  New-NetFirewallRule -DisplayName $name -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3000 -Profile Private -RemoteAddress LocalSubnet | Out-Null
  Write-Host 'Regra criada: porta 3000, somente rede Privada e somente a sub-rede local. Remova ao terminar (-Close).'
} else {
  Remove-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue
  Write-Host 'Regra removida (ou não existia).'
}
