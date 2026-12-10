# Homologação na VPS · análise de viabilidade (somente planejamento)

Estado: **planejamento + fase 0 executada (2026-12-10, somente leitura)**. A única ação na VPS foi consultar estado (seção 10); nada foi alterado nela, no Supabase remoto, na Vercel ou no GitHub. Os fatos sobre a VPS vêm só da documentação do repositório (`docs/deployment/vps-production.md`, `docker-compose.production.yml`, `docs/ai/PROJECT-STATE.md`) e **não foram verificados**. Números de consumo marcados como *estimativa* não foram medidos. O commit local `48aa152` e os scripts em `scripts/homologation/` ficam como estão (alternativa B).

## 1. O que a documentação diz sobre a VPS

- Hostinger, Ubuntu 24.04, **2 vCPU, 8 GB de RAM, 100 GB NVMe, 2 GiB de swap**, Docker Engine/Compose, UFW com 22/80/443. Docker é usado com `sudo`; o usuário é `koinon`.
- Projeto Compose `koinon`: frontend, API (Flask), worker Celery, Redis, RabbitMQ e Caddy. Tetos de memória somam cerca de **3,1 GiB** (frontend 768M, API 512M, worker 512M, Redis 384M, RabbitMQ 768M, Caddy 192M). Redes `ingress`, `frontend_api` e `services` (internas), sem portas publicadas além do Caddy; na homologação atual o Caddy escuta só em loopback e o acesso é por **túnel SSH** (`https://localhost:8443`).
- Banco e Auth: **Supabase hospedado** (25 migrations aplicadas, segundo o PROJECT-STATE, "não verificado por agentes"). A VPS executa `ca77c65`, mais antigo que a PX 05 (`18f7d3f`). Não há `service_role` nem `DATABASE_URL` na VPS.
- **Domínio:** a seção "Configuração futura de domínio" indica que ainda não está configurado; não sei se existe um registrado.
- Não há usuários reais: o próprio documento proíbe dados pessoais reais. O impacto real sobre "a aplicação existente" depende do que está rodando hoje e quem a usa; isso só se sabe na inspeção (fase 0).

## 2. O que a homologação precisa (fatos do código)

1. **Supabase próprio e descartável:** Auth, PostgreSQL e PostgREST com as 27 migrations do repositório (o Supabase remoto tem 25) e o seed do CI (`supabase start` do CLI, o mesmo do job `auth-stack-smoke`, que roda em Ubuntu; ao contrário do Windows, o caminho já é o provado em CI).
2. **Imagem própria do frontend:** `NEXT_PUBLIC_SUPABASE_URL` entra no JavaScript na hora do build. A imagem de produção aponta para o Supabase de produção; a de homologação precisa ser **outra imagem**, com outra tag.
3. **HTTPS também entre app e Supabase:** o app em produção recusa Supabase em `http` (`src/lib/supabase/config.ts`; regra mantida). O navegador não fala com o Supabase (não há cliente de navegador), então o endereço do Supabase pode ser **interno**, com TLS de uma CA local do próprio Compose (mesmo princípio do proxy descartável da PX 05) montada via `NODE_EXTRA_CA_CERTS`.
4. **Mock do WhatsApp só funciona com `KOINON_ENV` = `development` ou `test`** (`.env.example`). O Compose de produção fixa `production`; a homologação usa `test` e, por isso, **nunca** deve ter segredos ou flags de produção.
5. **Sem Redis, RabbitMQ e Celery:** o fluxo autenticado e a Central em Mock não os usam (provado pelo CI, que roda sem eles). Isso corta cerca de 1,6 GiB de tetos frente ao Compose de produção.
6. Em HTTPS de verdade, `KOINON_APP_ORIGIN` pode ser definido com a origem https de homologação (CSRF e links públicos de cadastro passam a funcionar, o que a homologação local em http não permite).
7. Os scripts `scripts/deploy/*.sh` e `docker-compose.production.yml` assumem o projeto `koinon` e `/opt/koinon`: **não devem ser reaproveitados às cegas**. Scripts novos, com o nome de projeto fixo `koinon-hml`.

## 3. Comparação

| Critério | **A. VPS, projeto Compose isolado + Supabase local da VPS** | **B. Docker Desktop no PC** (preparado em `48aa152`) | **C. Supabase hospedado separado + app no PC ou na VPS** |
| --- | --- | --- | --- |
| Impacto na aplicação existente | **Existe**: mesmo kernel, 2 vCPU, RAM, disco, daemon Docker e UFW. Mitigável (seção 5), nunca zero | **Nenhum** | Nenhum (se o app rodar no PC); pequeno (se rodar na VPS) |
| RAM | acréscimo de ~1,5 a 2,0 GiB em uso e ~3,0 GiB de teto *(estimativa)*; some a ~3,1 GiB de teto já existentes, em 8 GB | VM do WSL limitada a 3 GB em um PC de **7,9 GB** que também roda navegador e IDE | app no PC: ~1 GB (Node + Flask), sem Docker; app na VPS: ~1,3 GiB de teto |
| Disco | ~3 a 4 GB de imagens e ~2 a 5 GB de cache de build (podável) *(estimativa)*; 100 GB na VPS | ~4 a 5 GB + VHDX do WSL em **15,8 GB livres**: apertado | quase nada |
| CPU | ocioso baixo; **build do Next disputa os 2 vCPU** por alguns minutos | CPU do PC; build lento junto com o resto | nenhum Docker; build no PC |
| Banco separado | sim, contêiner próprio, volume próprio | sim | sim, projeto próprio no provedor |
| Dados sintéticos | sim | sim | sim, mas **saem da sua máquina** para terceiros (sintéticos) |
| HTTPS e acesso restrito | possível (seção 4); HTTPS real, `Secure` cookies, links de cadastro | só `http` na LAN | HTTPS nativo do Supabase; app local ainda em `http` na LAN |
| Celular | de qualquer rede (via VPN privada/tailnet) | só no mesmo Wi-Fi do PC | igual ao app (LAN ou VPS) |
| Velocidade percebida | latência de internet, **mais próxima do usuário real** | LAN: otimista | depende de onde o app roda |
| Central (Flask com papel de banco direto) | funciona (rede interna) | funciona | **atrito**: exige URL de conexão direta ao banco hospedado (plano gratuito costuma ser só IPv6/pooler) e papel `nobypassrls` criado lá |
| Migrations | no banco **de homologação**, na VPS (mesmo assim é "migration remota": exige autorização própria) | locais, sem restrição | **migrations remotas** em serviço de terceiros: exige autorização e conta |
| Custo | R$ 0 adicional na VPS; túnel privado gratuito | R$ 0 (Docker Desktop gratuito para uso pessoal/pequena empresa, **conferir**) | plano gratuito com limites (pausa por inatividade, 500 MB); pago se estourar |
| Esforço / risco de execução | **alto**: novo Compose, scripts, acesso privado, janela de build | **baixo**: pronto, só falta instalar o Docker | médio; migrations remotas e segredos em terceiros |
| Início e encerramento independentes | sim (`koinon-hml` e `supabase stop --project-id`) | sim (`start.ps1` / `stop.ps1`) | só o app; o banco fica no ar (e pode pausar sozinho) |
| Risco principal | prejudicar a VPS existente (OOM, CPU, disco) ou expor algo | PC sem fôlego; virtualização desligada na BIOS | dados e segredos em terceiro; direito de acesso do Codex/Claude a remoto proibido hoje |

## 4. Acesso restrito por HTTPS (opções da alternativa A)

| Opção | Como | Prós | Contras |
| --- | --- | --- | --- |
| **A1. VPN privada (recomendada)**: Tailscale (plano pessoal gratuito, **conferir condições atuais**) ou WireGuard próprio | VPS, PC e celular entram na mesma rede privada; o app escuta em `127.0.0.1:<porta>` e o `tailscale serve` publica HTTPS com certificado válido do nome `*.ts.net`, só dentro da rede privada | **nenhuma porta nova pública**; sem domínio; celular sem instalar CA; acesso revogável | instala um agente na VPS (mudança no host); conta em terceiro (Tailscale). WireGuard próprio evita o terceiro, mas abre UDP no UFW e exige instalar CA para ter HTTPS |
| A2. Subdomínio público `hml.<domínio>` com Caddy (ACME) | DNS A para a VPS; Caddy com HTTPS; restrição por `basicauth` ou lista de IPs mais o login do app | comum e simples | **precisa de domínio** (pode não existir; custo); porta 443 pública; compartilhar o Caddy atual muda a configuração de produção, e um segundo Caddy não pode usar a mesma 443; IP do celular em dados móveis muda |
| A3. Túnel SSH (já documentado) | `ssh -L` | zero mudança | inviável no celular Android sem app de SSH; certificado de `localhost` não confiável |

Mesmo com A1, o login do próprio app (contas sintéticas) continua obrigatório.

## 5. Isolamento exigido e como obtê-lo (alternativa A)

| Eixo | Medida |
| --- | --- |
| Projeto e nomes | Compose `-p koinon-hml`, fixo nos scripts, que **se recusam a rodar** sem ele; sem `down -v` fora do projeto; nada de `docker system prune` |
| Código | checkout próprio em `/opt/koinon-hml/app` (nunca em `/opt/koinon/app`, que pertence à produção) |
| Redes | rede própria do Compose; Supabase CLI com `project_id = koinon-hml` e rede própria; app e Flask a ela ligados como rede externa; sem rede compartilhada com `koinon` |
| Portas | só loopback (`127.0.0.1`), em faixas diferentes das de produção (ex.: 3100 app, 55321/55322 Supabase); nada novo no UFW com A1 |
| Volumes | volumes `koinon-hml_*` e os do CLI `supabase_*_koinon-hml`; backup desnecessário (sintético) |
| Credenciais | arquivos em `/opt/koinon-hml/config` (modo 600), gerados aleatórios; **nenhuma** chave, URL ou segredo de produção, Firebase ou Gemini |
| Serviços | só app, Flask, Supabase (Postgres, Auth, REST, gateway) e a borda; sem worker, Redis, RabbitMQ |
| Limites | `mem_limit`, `cpus` e `pids` em todo contêiner; soma dos tetos de homologação ≤ **3,0 GiB**; CPU `0.75` para o conjunto de dados e `1.0` para o app; app em `nice` |
| Build | fora do horário de uso; `nice -n 19`; **aborta** se a memória disponível cair abaixo de 1,5 GB; limpar só o cache de build do projeto depois |
| Flags | `KOINON_ENV=test`, WhatsApp **Mock** e simulação ligados, Evolution desligado, Gemini real desligado, Firebase desligado |
| Ciclo de vida | `hml-up.sh` / `hml-down.sh` próprios; `hml-down` para só `koinon-hml` e o stack do CLI desse projeto |

Pontos em aberto de projeto (a decidir antes de implementar): (1) o `supabase` CLI na VPS exige acesso ao Docker; aqui isso significa `sudo` ou grupo `docker` (equivalente a root) para o usuário que o executa, ao contrário do restante dos serviços; alternativa: Compose próprio enxuto com as três imagens (mais trabalho, nova arquitetura); (2) onde construir a imagem (na VPS em janela, ou no CI para um registro privado, o que exige alterar o CI e guardar credenciais de registro na VPS).

## 6. Condições de decisão (medições somente leitura, na fase 0)

Só com autorização explícita, no usuário `koinon`, sem ler arquivos `.env`: `free -m`, `nproc`, `uptime`, `df -h`, `swapon --show`, `sudo docker ps`, `sudo docker stats --no-stream`, `sudo docker compose ls`, `sudo docker network ls`, `sudo docker volume ls`, `sudo docker image ls`, `sudo ufw status`, `ss -ltn`, `git -C /opt/koinon/app rev-parse --short HEAD`.

Critério de **seguir** com A: com a produção ociosa, memória disponível ≥ 4 GB; disco livre ≥ 25 GB; swap em uso < 25 %; carga de 1 min < 0,5; e Felipe aceitar o acesso privado (A1) ou ter um domínio (A2). Se qualquer um falhar, **B** passa a ser a escolha.

## 7. Recomendação

1. **Recomendada, condicionada à fase 0: alternativa A com acesso A1.** É a que melhor serve ao que Felipe vai avaliar (velocidade percebida com latência real, HTTPS, celular em qualquer rede), tira o peso do PC de 7,9 GB e 15,8 GB livres, e usa o procedimento Linux já provado no CI.
2. **Alternativa B é o plano de contingência e já está pronta.** Se a fase 0 reprovar, ou se Felipe preferir não instalar agente de terceiros na VPS, é a que tem **risco zero para a produção**; o custo é instalar o Docker Desktop e aceitar `http` na LAN e velocidade otimista. Se a prioridade for "o mais rápido possível, sem tocar na VPS", **B vence**.
3. **Alternativa C não é recomendada agora:** leva dados e segredos a um terceiro, exige migrations remotas e conexão direta ao banco hospedado (atrito para a Central), e as regras atuais proíbem tocar em Supabase remoto.

## 8. Plano de execução (cada fase exige autorização própria; nada começa sem ela)

| Fase | O que | Onde | Saída / critério |
| --- | --- | --- | --- |
| 0 | Inspeção somente leitura da seção 6 | VPS | números reais; decisão A ou B |
| 1 | Escrever `docker-compose.homologation.yml`, `deploy/homologation/` (env de exemplo, `hml-up.sh`, `hml-down.sh`, trava de projeto), `supabase` com `project_id` próprio, análise do `check-network-isolation.sh` como modelo; testar a sintaxe com `docker compose config` | repositório local | revisão (inclusive do Codex); sem tocar na VPS. Exige publicar a branch no GitHub para a VPS buscar: autorização à parte |
| 2 | Definir o acesso (A1 ou A2) e instalar o agente/DNS | VPS e contas | HTTPS alcançável só pelo PC e pelo celular de Felipe |
| 3 | Primeira subida em janela: build, `up`, `supabase start`, seed (`auth_e2e_seed.sql` + `roles.sql` + `seed-church.sql`), testes de fumaça, `docker stats` | VPS | `status.sh` e `check-health.sh` da **produção** iguais antes e depois |
| 4 | Sessão de Felipe no PC e no celular (roteiro de `docs/operations/local-homologation.md`) | usuário | ficha de avaliação preenchida |
| 5 | Encerramento: `hml-down.sh`, remover imagens e cache do projeto, revogar o acesso privado, conferir `docker ps` | VPS | produção inalterada; recursos devolvidos |

Reversão imediata (qualquer fase): `hml-down.sh`; se a produção mostrar degradação (healthcheck falho, memória disponível < 1,5 GB), parar tudo de `koinon-hml` antes de investigar.

## 9. Limites desta análise

Não conheço a carga real da VPS, o que roda nela hoje nem se existe domínio. Os consumos são estimativas por ordem de grandeza e não foram medidos. O comportamento do `supabase` CLI v3.1.0 na VPS (nomes de contêineres, redes, exigência de Docker sem `sudo`) só se confirma na fase 1 ou 3. Nada disso foi testado.

## 10. Resultado da fase 0 (medido em 2026-12-10 ~18:15 UTC, somente leitura)

Identidade: `koinon@<IP_DA_VPS>`, host `<HOSTNAME_DA_VPS>`, Ubuntu 24.04.5 LTS, 2 vCPU. A conexão usou `StrictHostKeyChecking=yes` e a chave do servidor coincide com a registrada em `known_hosts` (ED25519, impressão digital omitida), a chave carregada no agente do Windows. `/opt/koinon/app` existe. Uma única amostra, não uma série.

| Critério (seção 6) | Medido | Resultado |
| --- | --- | --- |
| Memória disponível ≥ 4 GB | total 7.940 MB, em uso 2.519, **disponível 5.421** (5,5 GB em cache recuperável) | passa, com folga de ~1,4 GB |
| Disco livre ≥ 25 GB | `/` 96 GB, **65 GB livres** (33 % usado) | passa |
| Swap em uso < 25 % | **0,7 MB** de 2 GB | passa |
| Carga de 1 min < 0,5 | **0,23** (0,28 / 0,24); 4 dias ligada | passa |
| Acesso privado | Tailscale **não instalado** (conforme instruído, não será instalado agora) | pendente de decisão |

Aplicação existente: `/health/live` e `/health/ready` em `127.0.0.1:18000` e `/` em `127.0.0.1:13000` respondem **200**; Docker ativo; árvore Git de `/opt/koinon/app` limpa, em HEAD destacado `cb46246` (2026-12-09), descendente de `ca77c65`.

### Achados que contradizem a documentação ou mudam o plano

1. **Docker não pôde ser inspecionado:** `sudo` exige senha e o usuário não está no grupo `docker`. Contêineres, redes, volumes, imagens e UFW **não foram vistos**. A lista de processos mostra mais do que a documentação descreve: **dois** `next-server`, **dois** RabbitMQ (`beam.smp`), **dois** `caddy`, **dois** `nginx`, vários `gunicorn` e `celery` (6 processos). Isso sugere **mais de uma pilha rodando** (a documentação cita uma). O `dockerd` sozinho usa ~660 MB.
2. **Já existe na VPS um stack do Supabase CLI** (`auth`, `postgrest`, `postgres`, `mailpit` nos processos): as portas **54321, 54322 e 54324 escutam em `0.0.0.0` e `[::]`**. A partir do meu PC (um único ponto de observação) elas aparecem **fechadas/filtradas**; as portas 80 e 443 estão **abertas**. Portas publicadas pelo Docker costumam ignorar o UFW; algo as filtra (firewall do provedor ou regras do Docker), mas **isso não foi confirmado**. É um risco latente que merece revisão por si só, independente da homologação.
3. Outras portas em loopback (13000, 13443, 15443, 15673, 16379, 18000) **não coincidem** com o Compose documentado, o que reforça o item 1.
4. As portas 54321/54322 já estão ocupadas: o plano deve usar outras faixas (já previsto: 55xxx) e **não reutilizar nem tocar** esse stack.
5. A VPS atende na 80/443 em todas as interfaces (não é o modo "loopback + túnel" descrito). Não verifiquei se há domínio.

### Recomendação

**GO para a fase 1** (escrever Compose, scripts e travas de isolamento **no repositório local**, sem tocar na VPS): a capacidade medida é favorável nos quatro critérios numéricos. **NO-GO para as fases 2 e 3** (instalar o Tailscale, buildar, subir) até concluir a fase 0b: o inventário do Docker feito com `sudo` pelo próprio Felipe, para identificar as pilhas existentes, os nomes e redes em uso e o que exatamente escuta em `0.0.0.0`. Orçamento: a homologação deve usar no máximo ~3,0 GiB de teto e ~2,0 GiB em uso; com 5,4 GB disponíveis sobraria ≥ 3,4 GB, e o build (pico de 1,5 a 2,5 GB) deve ocorrer **com a pilha de homologação parada**.
