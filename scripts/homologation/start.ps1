# AUD-02 · sobe o ambiente local de homologação (Supabase descartável + Flask + Next.js em produção).
# Reaproveita o procedimento do CI (job auth-stack-smoke e etapa de desempenho da PX 05); não cria outra arquitetura.
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\homologation\start.ps1 [-PcOnly] [-SkipBuild]
#   -PcOnly    publica o app só em 127.0.0.1 (sem celular, sem firewall)
#   -SkipBuild reaproveita o build anterior se nada mudou
# Nada aqui toca em Supabase remoto, Firebase, Vercel, VPS ou serviços pagos.
param([switch]$PcOnly, [switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\common.ps1"
Set-Location $Root
New-StateDir
$npx = 'npx.cmd'; $npm = 'npm.cmd'

Write-Step 'Verificando o computador'
& "$PSScriptRoot\check.ps1" -Quiet
if ($LASTEXITCODE -ne 0) {
  & "$PSScriptRoot\check.ps1"
  throw 'Há impedimentos. Resolva os itens BLOQUEIA e rode de novo.'
}
# 54321/54322 podem já ser de um Supabase local iniciado antes (é reaproveitado); as demais precisam estar livres.
$busy = @(3000, 8000, 54399 | Where-Object { @(Get-Listeners $_).Count -gt 0 })
if ($busy.Count -gt 0) { throw "Portas em uso: $($busy -join ', '). Rode stop.ps1 (ou feche o programa que as usa) e tente de novo." }

$lan = Get-LanInfo
$bind = if ($PcOnly) { '127.0.0.1' } else { $lan.Ip }
$sha = (& git rev-parse HEAD).Trim()
$branch = (& git rev-parse --abbrev-ref HEAD).Trim()
Write-Host "Revisão $($sha.Substring(0, 7)) na branch $branch (o aprovado da PX 05 é 18f7d3f)."
if (-not $sha.StartsWith('18f7d3f')) { Write-Host 'ATENÇÃO: o código do aplicativo não está no commit aprovado; confira com git log.' -ForegroundColor Yellow }

# Chave de assinatura do Auth, descartável (supabase/signing_keys.json está no .gitignore).
$signing = Join-Path $Root 'supabase\signing_keys.json'
if (-not (Test-Path $signing)) {
  Write-Step 'Gerando a chave de assinatura descartável do Auth local'
  $key = (& node supabase/tests/generate_signing_key.mjs) -join "`n"
  [IO.File]::WriteAllText($signing, $key, (New-Object Text.UTF8Encoding $false))
}

Write-Step 'Subindo Supabase local (Auth, PostgreSQL, PostgREST; sem Studio, Realtime, Storage, e-mail)'
$exclude = 'realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor'
$sbLog = Join-Path $Logs 'supabase-start.log'
$code = Invoke-Native $npx @('--yes', "supabase@$CliVersion", 'start', '-x', $exclude) $sbLog (Join-Path $Logs 'supabase-start.err.log')
if ($code -ne 0) {
  Write-Host 'Falhou com a lista de exclusões; tentando a inicialização completa (usa mais memória).' -ForegroundColor Yellow
  $code = Invoke-Native $npx @('--yes', "supabase@$CliVersion", 'start') $sbLog (Join-Path $Logs 'supabase-start.err.log')
  if ($code -ne 0) { throw "supabase start falhou. Veja $Logs\supabase-start.err.log (não contém chaves)." }
}

# Variáveis do stack local, lidas em memória; o arquivo temporário com chaves é apagado em seguida.
$envFile = Join-Path $Logs 'sb-status.tmp'
$null = Invoke-Native $npx @('--yes', "supabase@$CliVersion", 'status', '-o', 'env') $envFile (Join-Path $Logs 'sb-status.err.log')
$sb = @{}
Get-Content -Encoding UTF8 $envFile | ForEach-Object { if ($_ -match '^([A-Z0-9_]+)="?(.*?)"?$') { $sb[$Matches[1]] = $Matches[2] } }
Remove-Item -Force $envFile
foreach ($k in 'API_URL', 'ANON_KEY', 'SERVICE_ROLE_KEY', 'DB_URL') { if (-not $sb.ContainsKey($k)) { throw "supabase status não informou $k" } }
if ($sb.API_URL -ne 'http://127.0.0.1:54321') { throw 'A API local não está em 127.0.0.1:54321; por segurança a homologação para aqui.' }

function Invoke-Psql([string[]]$psqlArgs) {
  $r = Invoke-Docker (@('exec', $DbContainer, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1') + $psqlArgs)
  if ($r.Code -ne 0) { throw "psql falhou: $($r.Text)" }
  $r.Text
}
function Copy-ToDb([string]$localFile) {
  $name = Split-Path -Leaf $localFile
  $r = Invoke-Docker @('cp', (Quote $localFile), "${DbContainer}:/tmp/$name")
  if ($r.Code -ne 0) { throw "docker cp falhou para $name" }
  "/tmp/$name"
}

$seeded = [int](Invoke-Psql @('-Atc', '"select count(*) from public.organizations"')) -gt 0
if ($seeded -and -not (Test-Path $CredFile)) { throw "O banco local já tem dados, mas não há credenciais salvas em $State. Rode stop.ps1 -Reset e tente de novo." }
if (-not $seeded) {
  Write-Step 'Criando contas e dados sintéticos (uma única vez)'
  $cred = [ordered]@{
    password = New-TypablePassword 16; memory_secret = New-HexSecret; telemetry_secret = New-HexSecret
    idempotency_secret = New-HexSecret; center_password = New-HexSecret 24
  }
  $env:API_URL = $sb.API_URL; $env:ANON_KEY = $sb.ANON_KEY; $env:SERVICE_ROLE_KEY = $sb.SERVICE_ROLE_KEY; $env:E2E_PASSWORD = $cred.password
  $usersOut = Join-Path $Logs 'users.tmp'
  $code = Invoke-Native 'node' @('supabase/tests/auth_e2e_users.mjs') $usersOut (Join-Path $Logs 'users.err.log')
  Remove-Item Env:SERVICE_ROLE_KEY, Env:E2E_PASSWORD -ErrorAction SilentlyContinue
  if ($code -ne 0) { throw "Criação das contas falhou. Veja $Logs\users.err.log." }
  $ids = @{}
  Get-Content -Encoding UTF8 $usersOut | ForEach-Object { if ($_ -match '^([A-Z_]+)=([0-9a-f-]{36})$') { $ids[$Matches[1]] = $Matches[2] } }
  Remove-Item -Force $usersOut
  $vars = @('-v', "manager_a=$($ids.MANAGER_A_ID)", '-v', "manager_b=$($ids.MANAGER_B_ID)", '-v', "collaborator=$($ids.COLLABORATOR_ID)",
            '-v', "platform_admin=$($ids.PLATFORM_ADMIN_ID)", '-v', "memory_secret=$($cred.memory_secret)", '-v', "telemetry_secret=$($cred.telemetry_secret)")
  $null = Invoke-Psql (@('-q') + $vars + @('-f', (Copy-ToDb (Join-Path $Root 'supabase\tests\auth_e2e_seed.sql'))))
  $null = Invoke-Psql @('-q', '-v', "center_password=$($cred.center_password)", '-f', (Copy-ToDb (Join-Path $PSScriptRoot 'roles.sql')))
  $null = Invoke-Psql @('-q', '-v', "manager_a=$($ids.MANAGER_A_ID)", '-v', "collaborator=$($ids.COLLABORATOR_ID)", '-f', (Copy-ToDb (Join-Path $PSScriptRoot 'seed-church.sql')))
  $cred | ConvertTo-Json | Set-Content -Encoding UTF8 -Path $CredFile
  @(
    'Contas SINTÉTICAS de teste (banco descartável local). Não publique este arquivo.',
    '',
    "Senha (todas as contas): $($cred.password)",
    '',
    'Gestor da igreja Alfa (principal para o roteiro) : manager-alpha@koinon.invalid',
    'Colaborador da igreja Alfa (acesso restrito)     : colleague-alpha@koinon.invalid',
    'Gestor da igreja Beta (outra organização)        : manager-beta@koinon.invalid',
    'Administrador da plataforma                      : admin@koinon.invalid'
  ) | Set-Content -Encoding UTF8 -Path $AccountsFile
}
$cred = Get-Content -Raw -Encoding UTF8 $CredFile | ConvertFrom-Json

Write-Step 'Preparando o Flask (venv fora do repositório)'
$venv = Join-Path $State 'venv'
if (-not (Test-Path "$venv\Scripts\python.exe")) {
  $useLauncher = $false
  if (Get-Command py -ErrorAction SilentlyContinue) { & py -3.13 -V 2>$null | Out-Null; $useLauncher = ($LASTEXITCODE -eq 0) }
  $code = if ($useLauncher) { Invoke-Native 'py' @('-3.13', '-m', 'venv', (Quote $venv)) } else { Invoke-Native 'python' @('-m', 'venv', (Quote $venv)) }
  if ($code -ne 0) { throw 'Não foi possível criar o ambiente virtual do Python.' }
}
$reqHash = (Get-FileHash (Join-Path $Root 'backend\requirements.txt')).Hash
$reqMark = Join-Path $State 'requirements.sha'
if (-not (Test-Path $reqMark) -or (Get-Content $reqMark) -ne $reqHash) {
  $code = Invoke-Native "$venv\Scripts\python.exe" @('-m', 'pip', 'install', '--disable-pip-version-check', '-r', (Quote (Join-Path $Root 'backend\requirements.txt'))) (Join-Path $Logs 'pip.log') (Join-Path $Logs 'pip.err.log')
  if ($code -ne 0) { throw "pip falhou. Veja $Logs\pip.err.log. Com Python 3.14, instale o 3.13 (winget install Python.Python.3.13) e rode stop.ps1 -Reset." }
  Set-Content $reqMark $reqHash
}

Write-Step 'Iniciando o Flask em 127.0.0.1:8000 (provedor de WhatsApp Mock, sem rede externa)'
$centerUrl = $sb.DB_URL -replace '//[^@]+@', "//koinon_center_local:$($cred.center_password)@"
$flaskEnv = @{
  PYTHONPATH = (Join-Path $Root 'backend'); KOINON_ENV = 'test'
  SUPABASE_URL = $sb.API_URL; SUPABASE_PUBLISHABLE_KEY = $sb.ANON_KEY
  KOINON_AI_CONNECT_ENABLED = 'true'; KOINON_AI_MEMORY_SECRET = $cred.memory_secret; KOINON_AI_TELEMETRY_SECRET = $cred.telemetry_secret
  KOINON_WHATSAPP_CONNECTIONS_ENABLED = 'true'; KOINON_WHATSAPP_CONNECTIONS_PROVIDER = 'mock'; KOINON_WHATSAPP_MOCK_ENABLED = 'true'
  KOINON_WHATSAPP_SIMULATION_ENABLED = 'true'; KOINON_WHATSAPP_IDEMPOTENCY_SECRET = $cred.idempotency_secret; KOINON_WHATSAPP_DATABASE_URL = $centerUrl
}
foreach ($k in $flaskEnv.Keys) { Set-Item -Path "Env:$k" -Value $flaskEnv[$k] }
$flask = Start-Process -FilePath "$venv\Scripts\python.exe" -ArgumentList '-m flask --app app:create_app run --host 127.0.0.1 --port 8000' -WorkingDirectory $Root -WindowStyle Hidden -PassThru `
  -RedirectStandardOutput (Join-Path $Logs 'flask.out.log') -RedirectStandardError (Join-Path $Logs 'flask.err.log')
foreach ($k in $flaskEnv.Keys) { Remove-Item "Env:$k" -ErrorAction SilentlyContinue }
$started = @([pscustomobject]@{ name = 'flask'; pid = $flask.Id; start = $flask.StartTime.ToFileTimeUtc() })
Save-Pids $started
if (-not (Wait-Http 'http://127.0.0.1:8000/health/live' 60)) { throw "O Flask não respondeu. Veja $Logs\flask.err.log." }

Write-Step 'Preparando o proxy TLS descartável (o app em produção recusa Supabase em http por segurança)'
$tls = Join-Path $State 'tls'; New-Item -ItemType Directory -Force $tls | Out-Null
$openssl = if (Get-Command openssl -ErrorAction SilentlyContinue) { 'openssl' } else { 'C:\Program Files\Git\usr\bin\openssl.exe' }
$code = Invoke-Native $openssl @('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '"/CN=localhost"', '-addext', '"subjectAltName=DNS:localhost,IP:127.0.0.1"',
  '-keyout', (Quote "$tls\key.pem"), '-out', (Quote "$tls\cert.pem")) (Join-Path $Logs 'openssl.out.log') (Join-Path $Logs 'openssl.err.log')
if ($code -ne 0) { throw 'openssl não gerou o certificado.' }
$proxy = Start-Process -FilePath 'node' -ArgumentList "scripts/ux/tls-proxy.mjs 54399 $($sb.API_URL) $(Quote "$tls\key.pem") $(Quote "$tls\cert.pem")" -WorkingDirectory $Root -WindowStyle Hidden -PassThru `
  -RedirectStandardOutput (Join-Path $Logs 'tls-proxy.out.log') -RedirectStandardError (Join-Path $Logs 'tls-proxy.err.log')
$started += [pscustomobject]@{ name = 'tls-proxy'; pid = $proxy.Id; start = $proxy.StartTime.ToFileTimeUtc() }
Save-Pids $started

Write-Step 'Build de produção do app (só se algo mudou)'
$buildKey = (@($sha, $sb.ANON_KEY, 'tls54399') -join '|')
$buildMark = Join-Path $State 'build.sha'
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:NEXT_PUBLIC_SUPABASE_URL = 'https://localhost:54399'; $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $sb.ANON_KEY
$env:SUPABASE_URL = 'https://localhost:54399'; $env:SUPABASE_PUBLISHABLE_KEY = $sb.ANON_KEY
$needBuild = -not ($SkipBuild -and (Test-Path $buildMark) -and ((Get-Content $buildMark) -eq $buildKey) -and (Test-Path (Join-Path $Root '.next\BUILD_ID')))
if ($needBuild) {
  Write-Host "Compilando (alguns minutos; o log fica em $Logs\build.log)"
  $code = Invoke-Native $npm @('run', 'build') (Join-Path $Logs 'build.log') (Join-Path $Logs 'build.err.log')
  if ($code -ne 0) { throw "O build falhou. Veja $Logs\build.err.log." }
  Set-Content $buildMark $buildKey
}

Write-Step "Iniciando o app em $bind`:3000"
$env:NODE_EXTRA_CA_CERTS = "$tls\cert.pem"
$env:BACKEND_API_BASE_URL = 'http://127.0.0.1:8000'
$env:KOINON_AI_CONNECT_ENABLED = 'true'; $env:KOINON_AI_MEMORY_SECRET = $cred.memory_secret; $env:KOINON_AI_TELEMETRY_SECRET = $cred.telemetry_secret
$env:KOINON_WHATSAPP_CENTER_UI_ENABLED = 'true'; $env:KOINON_ENV = 'test'
# KOINON_APP_ORIGIN fica sem valor de propósito: sem ele a checagem de origem (CSRF) compara Origin com o Host da própria requisição.
Remove-Item Env:KOINON_APP_ORIGIN -ErrorAction SilentlyContinue
$next = Start-Process -FilePath 'node' -ArgumentList "node_modules/next/dist/bin/next start -H $bind -p 3000" -WorkingDirectory $Root -WindowStyle Hidden -PassThru `
  -RedirectStandardOutput (Join-Path $Logs 'next.out.log') -RedirectStandardError (Join-Path $Logs 'next.err.log')
foreach ($k in 'NODE_EXTRA_CA_CERTS', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'BACKEND_API_BASE_URL',
         'KOINON_AI_CONNECT_ENABLED', 'KOINON_AI_MEMORY_SECRET', 'KOINON_AI_TELEMETRY_SECRET', 'KOINON_WHATSAPP_CENTER_UI_ENABLED', 'KOINON_ENV') { Remove-Item "Env:$k" -ErrorAction SilentlyContinue }
$started += [pscustomobject]@{ name = 'next'; pid = $next.Id; start = $next.StartTime.ToFileTimeUtc() }
Save-Pids $started
if (-not (Wait-Http "http://${bind}:3000/login" 90)) { throw "O app não respondeu em $bind`:3000. Veja $Logs\next.err.log." }

Write-Step 'Conferindo o que está exposto'
foreach ($port in 54321, 54322, 8000, 54399) {
  $wide = @(Get-Listeners $port | Where-Object { $_ -notin '127.0.0.1', '::1' })
  if ($wide.Count -gt 0) { Write-Host "ALERTA: a porta $port ($($Ports["$port"])) escuta em $($wide -join ', '), fora do loopback. Rode stop.ps1 e revise o Docker Desktop." -ForegroundColor Red }
  else { Write-Host "OK   porta $port ($($Ports["$port"])) só em loopback" -ForegroundColor Green }
}
Write-Host "OK   porta 3000 (app) em $((Get-Listeners 3000) -join ', ')" -ForegroundColor Green

Write-Host ''
Write-Host '======================================================' -ForegroundColor Green
Write-Host " No computador : http://localhost:3000   (ou http://$bind`:3000)"
if (-not $PcOnly) { Write-Host " No celular    : http://$($lan.Ip):3000   (mesma rede; regra de firewall: firewall.ps1 -Open)" }
Write-Host " Contas e senha: $AccountsFile"
Write-Host ' Encerrar      : powershell -ExecutionPolicy Bypass -File scripts\homologation\stop.ps1'
Write-Host '======================================================' -ForegroundColor Green
