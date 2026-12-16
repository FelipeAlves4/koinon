# Release de UI/UX (PRs 34–41): integração, homologação e deploy

Escrito em 2026-12-16 sobre `main` @ `167441f`. Nada daqui foi executado em VPS, Vercel ou Supabase remoto. Merge e deploy exigem autorização do dono.

## O que muda

Somente o **frontend**. Sem mudanças em `backend/`, `supabase/`, Compose ou Evolution; nenhuma migration; nenhuma flag nova ligada. O restante é teste, documentação e o exemplo `deploy/env/frontend.env.example`.

## Integrado em 2026-12-16

Os PRs 34–41 e o 42 (três testes visuais e rolagem com zoom de 200% no início do membro) entraram na `main` com commits de merge. **Commit de código da release: `ba61427`**; o que vier depois dele na `main` é só documentação. O PR 26 (congregações) conflita e ficou fora.

Publicação observada:

- `salmo23.tech` é servido pela VPS (Caddy) e não muda com o merge; não há workflow de deploy para a VPS.
- `koinon-seven.vercel.app` continuou igual antes e depois, ainda na versão antiga "Koinon". A Vercel gera um build por commit da `main`, mas o endereço dele não foi conferido (exige o painel).

## Homologação

Use o SHA da release. Contas e dados sintéticos; nunca o projeto Supabase de produção. A homologação divide a VPS com a produção: os scripts têm verificações de memória e isolamento, e abortam se falharem.

1. Gere o pacote na sua máquina (`<BASE>` = SHA completo atual de `/opt/koinon-hml/app`):

```bash
git fetch origin && git tag ux-release ba61427
git bundle create ux-release.bundle <BASE>..refs/tags/ux-release
sha256sum ux-release.bundle
git rev-parse ux-release
```

2. Copie o pacote para a VPS e posicione o checkout (não muda contêineres nem banco):

```bash
bash deploy/homologation/import-bundle.sh <pacote> <sha256> ux-release <SHA completo da release> <BASE>
```

3. `bash deploy/homologation/up.sh`. Essa base usa provedor de teste, com a Central ligada e **rascunhos de campanha desligados**.
4. Só para as linhas "Central" (rascunho), "Envio individual" e "Conexão": `bash deploy/homologation/wa-lab.sh check` e `on`. Esse perfil liga a instância Evolution **de homologação**: use apenas números de teste e desligue com `wa-lab.sh off` ao terminar. Não rode `wa-campaigns.sh`.

| Área | Conferir |
|---|---|
| Navegação | Passar por todos os itens: menu não pisca; só o conteúdo vira esqueleto; no celular o menu fecha ao navegar |
| Igrejas | Conta com duas igrejas e papéis diferentes: trocar, voltar e avançar no navegador; nada de uma aparece na outra; menu segue o papel |
| Celular | 320 e 390 px em aparelho real: sem rolagem lateral; Cuidado (Filtros, Inserir pessoa); diálogos de confirmação |
| Central | Abas, rascunho em quatro etapas, revisão; confirmação de disparo bloqueada com a flag desligada |
| Envio individual | Na aba Mensagens, com provedor de teste: enviar, ver o status e o histórico |
| Conexão | Parear e desconectar com o provedor de teste |
| Zoom | Início do membro a 390 px com zoom de 200%: atalhos em uma coluna, sem rolagem lateral |
| Permissões | Colaborador não vê dados restritos; membro em `/area` vai para `/comunidade`; anônimo vai para o login; administração só para administrador |
| Conta | Login, aceite de termos, tutorial do gestor (inclusive "Reiniciar tutorial"), sair |
| Acessibilidade | Teclado e um leitor de tela nas confirmações e no menu móvel |

## Deploy na VPS

> **Não use `scripts/deploy/update.sh`, `start.sh` nem `rollback.sh` nesta release** enquanto houver overlay da Evolution ativo. Eles sobem só `docker-compose.production.yml` com `--remove-orphans`: removeriam o `evolution-gateway` e recriariam a API sem as variáveis da conexão, derrubando o WhatsApp.

1. **Estado atual (somente leitura).** Rode a fase 0 de [`campaigns-activation-diagnosis.md`](./campaigns-activation-diagnosis.md) e anote os arquivos Compose em uso e a imagem do frontend:

```bash
docker inspect "$(docker ps -qf label=com.docker.compose.project=koinon -f label=com.docker.compose.service=frontend)" \
  --format '{{.Config.Image}} | {{ index .Config.Labels "com.docker.compose.project.config_files" }}'
```

2. **Código.** `git fetch`, confirme árvore limpa e faça `git checkout --detach ba61427` (o SHA homologado).
3. **Build** (não recria nada). Use em `FILES` os mesmos `-f` do passo 1:

```bash
export KOINON_CONFIG_DIR=/opt/koinon/config
export KOINON_VERSION="$(git rev-parse --short=12 HEAD)"
FILES="-f docker-compose.production.yml"   # + overlays do passo 1
docker compose --project-directory . -p koinon --env-file "$KOINON_CONFIG_DIR/production.env" $FILES build --pull frontend api
./scripts/deploy/check-image-secrets.sh
```

4. **Publicar só o frontend:**

```bash
docker compose --project-directory . -p koinon --env-file "$KOINON_CONFIG_DIR/production.env" $FILES up -d --no-build --no-deps frontend
```

5. **Conferir:** `check-health.sh` e `smoke-test.sh`; login, troca de tela e a tela da conexão do WhatsApp ainda **conectada**; logs do frontend sem erros novos. `api`, `evolution-gateway` e o projeto Evolution devem manter o mesmo horário de criação.

Não altere `KOINON_WHATSAPP_*`, `KOINON_EVOLUTION_*` nem `WHATSAPP_OUTBOUND_ENABLED` neste deploy.

## Rollback

Volte à tag anotada no passo 1 e recrie só o frontend:

```bash
KOINON_VERSION=<tag anterior> docker compose --project-directory . -p koinon --env-file "$KOINON_CONFIG_DIR/production.env" $FILES up -d --no-build --no-deps frontend
```

A imagem anterior precisa continuar na VPS: não limpe imagens antes de concluir a conferência.

## Limites conhecidos

- O menu pode ficar desatualizado após mudar um vínculo, até recarregar; páginas e RLS continuam recusando.
- Não medidos: aparelhos reais, leitor de tela, zoom e desempenho em produção.
