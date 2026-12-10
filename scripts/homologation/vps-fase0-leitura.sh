#!/usr/bin/env bash
# AUD-02 · fase 0 da análise de viabilidade na VPS: SOMENTE LEITURA.
# Só consulta; não cria, altera, inicia, para nem apaga nada. Não lê arquivos .env nem chaves.
# Uso (PowerShell, na máquina do Felipe):
#   Get-Content -Raw scripts\homologation\vps-fase0-leitura.sh | ssh -i $env:USERPROFILE\.ssh\<chave_ssh> koinon@<IP_DA_VPS> 'bash -s'
# O que sai aqui: memória, CPU, disco, contêineres e portas. Sem senhas e sem dados de membros.
export LC_ALL=C
sec() { echo; echo "== $1"; }
sec "host"; hostname; whoami; date -Is
sec "free -m"; free -m
sec "nproc / uptime"; nproc; uptime
sec "df -h"; df -h
sec "swap"; swapon --show
sec "docker ps"; sudo -n docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}' </dev/null
sec "docker stats (uma amostra)"; sudo -n docker stats --no-stream </dev/null
sec "docker compose ls"; sudo -n docker compose ls </dev/null
sec "docker network ls"; sudo -n docker network ls </dev/null
sec "docker volume ls"; sudo -n docker volume ls </dev/null
sec "docker image ls"; sudo -n docker image ls </dev/null
sec "ufw status"; sudo -n ufw status </dev/null
sec "portas em escuta"; ss -ltn
sec "revisão em /opt/koinon/app"; git -C /opt/koinon/app rev-parse --short HEAD
