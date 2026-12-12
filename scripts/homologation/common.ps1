# AUD-02 · funções comuns da homologação local. Não é executado sozinho: os outros scripts fazem dot-source.
# O estado (senhas sintéticas, chave TLS, PIDs, logs) fica FORA do repositório e fora do OneDrive.
Set-StrictMode -Version 2
$script:Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$script:State = Join-Path $env:USERPROFILE '.koinon-homologacao'
$script:Logs = Join-Path $script:State 'logs'
$script:PidFile = Join-Path $script:State 'pids.json'
$script:CredFile = Join-Path $script:State 'credentials.json'
$script:AccountsFile = Join-Path $script:State 'contas-de-teste.txt'
$script:Project = 'koinon-isolated-e2e'          # supabase/config.toml: project_id
$script:DbContainer = "supabase_db_$($script:Project)"
$script:CliVersion = '3.1.0'                       # mesma versão do CI (.github/workflows/ci.yml)
$script:Ports = [ordered]@{ '3000' = 'app (Next.js)'; '8000' = 'Flask'; '54321' = 'Supabase API'; '54322' = 'PostgreSQL'; '54399' = 'proxy TLS local' }

function New-StateDir { New-Item -ItemType Directory -Force -Path $script:State, $script:Logs | Out-Null }

function Quote([string]$text) { '"' + $text.Replace('"', '\"') + '"' }

function Get-Listeners([int]$port) {
  @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | ForEach-Object { $_.LocalAddress } | Sort-Object -Unique)
}

# Primeiro IPv4 privado da interface que tem rota padrão (a rede que o celular também usa).
function Get-LanInfo {
  $cfg = Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1
  if (-not $cfg) { return $null }
  $ip = $cfg.IPv4Address.IPAddress
  if ($ip -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)') { return $null }
  [pscustomobject]@{ Ip = $ip; Interface = $cfg.InterfaceAlias; Category = [string]$cfg.NetProfile.NetworkCategory }
}

# Executa um programa nativo sem janela, grava stdout/stderr em arquivos e devolve o código de saída.
function Invoke-Native([string]$file, [string[]]$arguments, [string]$stdout, [string]$stderr, [string]$workDir = $script:Root) {
  New-StateDir
  if (-not $stdout) { $stdout = Join-Path $script:Logs 'native.out.log' }
  if (-not $stderr) { $stderr = Join-Path $script:Logs 'native.err.log' }
  $p = Start-Process -FilePath $file -ArgumentList ($arguments -join ' ') -WorkingDirectory $workDir -NoNewWindow -Wait -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
  return $p.ExitCode
}

function Invoke-Docker([string[]]$arguments) {
  $out = Join-Path $script:Logs 'docker.out.tmp'
  $code = Invoke-Native 'docker' $arguments $out (Join-Path $script:Logs 'docker.err.tmp')
  $text = if (Test-Path $out) { (Get-Content -Raw -Encoding UTF8 $out) } else { '' }
  Remove-Item -Force -ErrorAction SilentlyContinue $out, (Join-Path $script:Logs 'docker.err.tmp')
  [pscustomobject]@{ Code = $code; Text = ([string]$text).Trim() }
}

function Test-DockerReady {
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { return $false }
  (Invoke-Docker @('info', '--format', '"{{.ServerVersion}}"')).Code -eq 0
}

function New-HexSecret([int]$bytes = 32) {
  $b = New-Object byte[] $bytes
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  -join ($b | ForEach-Object { $_.ToString('x2') })
}

# Senha sintética digitável no celular: sem caracteres ambíguos (0/O, 1/l/I).
function New-TypablePassword([int]$length = 16) {
  $alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  $b = New-Object byte[] $length
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  -join ($b | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
}

function Save-Pids($items) { New-StateDir; $items | ConvertTo-Json -Depth 3 | Set-Content -Encoding UTF8 -Path $script:PidFile }
function Read-Pids { if (Test-Path $script:PidFile) { @(Get-Content -Raw -Encoding UTF8 $script:PidFile | ConvertFrom-Json) } else { @() } }

function Wait-Http([string]$url, [int]$seconds = 90) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    try { $r = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 5; if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 400) { return $true } } catch { }
    Start-Sleep -Seconds 2
  }
  return $false
}

function Write-Step([string]$text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan }
