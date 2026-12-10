# AUD-02 · diagnóstico SOMENTE LEITURA do computador. Não instala, não inicia e não altera nada.
# Uso: powershell -ExecutionPolicy Bypass -File scripts\homologation\check.ps1
# Código de saída 1 = existe pelo menos um impedimento (marcado BLOQUEIA).
param([switch]$Quiet)
$ErrorActionPreference = 'Continue'
. "$PSScriptRoot\common.ps1"

$blockers = 0
function Row([string]$name, [string]$state, [string]$detail) {
  if ($state -eq 'BLOQUEIA') { $script:blockers++ }
  if (-not $Quiet) {
    $color = switch ($state) { 'OK' { 'Green' } 'ATENCAO' { 'Yellow' } default { 'Red' } }
    Write-Host ('{0,-9} {1,-34} {2}' -f $state, $name, $detail) -ForegroundColor $color
  }
}

$docker = Get-Command docker -ErrorAction SilentlyContinue
if (-not $docker) { Row 'Docker' 'BLOQUEIA' 'não instalado: o Supabase local roda em contêineres (veja o guia, seção Docker)' }
elseif (-not (Test-DockerReady)) { Row 'Docker' 'BLOQUEIA' 'instalado, mas o mecanismo não responde: abra o Docker Desktop e espere "Engine running"' }
else { Row 'Docker' 'OK' 'mecanismo respondendo' }

$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) { $v = (& node --version); Row 'Node.js' ($(if ([int]($v.TrimStart('v').Split('.')[0]) -ge 20) { 'OK' } else { 'BLOQUEIA' })) $v } else { Row 'Node.js' 'BLOQUEIA' 'não encontrado' }
if (-not (Test-Path (Join-Path $Root 'node_modules\next'))) { Row 'Dependências npm' 'BLOQUEIA' 'rode npm ci na raiz do projeto' } else { Row 'Dependências npm' 'OK' 'node_modules presente' }

$py313 = $null
if (Get-Command py -ErrorAction SilentlyContinue) { & py -3.13 -V 2>$null | Out-Null; if ($LASTEXITCODE -eq 0) { $py313 = 'py -3.13' } }
if ($py313) { Row 'Python' 'OK' '3.13 (mesma versão do CI)' }
elseif (Get-Command python -ErrorAction SilentlyContinue) { Row 'Python' 'ATENCAO' ((& python --version) + ': o CI usa 3.13; se o pip falhar, instale o 3.13') }
else { Row 'Python' 'BLOQUEIA' 'não encontrado' }

$ssl = (Get-Command openssl -ErrorAction SilentlyContinue)
$gitSsl = 'C:\Program Files\Git\usr\bin\openssl.exe'
if ($ssl -or (Test-Path $gitSsl)) { Row 'OpenSSL' 'OK' 'para o certificado TLS descartável' } else { Row 'OpenSSL' 'BLOQUEIA' 'instale o Git for Windows (traz o openssl)' }

$ramGb = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
Row 'Memória' ($(if ($ramGb -ge 8) { 'OK' } else { 'ATENCAO' })) "$ramGb GB (Supabase enxuto + Flask + Next pedem ~4 GB livres; feche navegador e IDE)"
$free = [math]::Round((Get-PSDrive -Name ((Get-Item $Root).PSDrive.Name)).Free / 1GB, 1)
Row 'Disco livre' ($(if ($free -ge 12) { 'OK' } else { 'ATENCAO' })) "$free GB (imagens Docker do Supabase ocupam ~4 GB; o build, ~1 GB)"

$lan = Get-LanInfo
if (-not $lan) { Row 'Rede local' 'BLOQUEIA' 'nenhuma interface com IP privado e rota padrão' }
else {
  Row 'Rede local' 'OK' "$($lan.Ip) em $($lan.Interface)"
  Row 'Categoria da rede' ($(if ($lan.Category -eq 'Private') { 'OK' } else { 'ATENCAO' })) "$($lan.Category) (a regra de firewall só vale em rede Privada)"
}

foreach ($port in $Ports.Keys) {
  $l = @(Get-Listeners $port)
  if ($l.Count -eq 0) { Row "Porta $port" 'OK' "livre ($($Ports["$port"]))" }
  else { Row "Porta $port" 'ATENCAO' "em uso em $($l -join ', '): rode scripts\homologation\stop.ps1 ou libere a porta" }
}

$rule = Get-NetFirewallRule -DisplayName 'Koinon homologacao AUD-02*' -ErrorAction SilentlyContinue
Row 'Regra de firewall (3000)' ($(if ($rule) { 'OK' } else { 'ATENCAO' })) ($(if ($rule) { 'existe' } else { 'ainda não criada: necessária só para o celular (firewall.ps1 -Open, como administrador)' }))

if (-not $Quiet) { Write-Host ''; Write-Host ($(if ($blockers) { "$blockers impedimento(s) a resolver antes de iniciar." } else { 'Nenhum impedimento: pode rodar start.ps1.' })) }
exit ([int]($blockers -gt 0))
