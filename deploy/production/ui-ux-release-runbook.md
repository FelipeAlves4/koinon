# Release de UI/UX (PRs 34–41): integração, homologação e deploy

Escrito em 2026-12-16 sobre `main` @ `167441f`. Nada daqui foi executado em VPS, Vercel ou Supabase remoto. Merge e deploy exigem autorização do dono.

## O que muda

Somente o **frontend**. Sem mudanças em `backend/`, `supabase/`, Compose ou Evolution; nenhuma migration; nenhuma flag nova ligada. O restante é teste, documentação e o exemplo `deploy/env/frontend.env.example`.

## Antes do merge

- **Vercel:** `vercel.json` não desliga a `main`, então cada merge nela provavelmente dispara um deploy de produção na Vercel. Confirme no painel se esse projeto atende usuários; se atender, o merge já é publicação.
- **VPS:** o merge não altera a VPS; lá o deploy é manual.
- A `main` não tem proteção de branch: confira o CI verde em cada PR.
- Se a `main` tiver avançado desde `167441f`, atualize o topo da pilha com ela e espere o CI.

## Integração

Cada PR contém os anteriores. Faça na ordem, **sempre com commit de merge** (nunca squash nem rebase), um por vez:

```bash
for n in 34 35 36 37 38 39 40 41; do gh pr merge "$n" --merge || break; done
```

Ensaio em 2026-12-16: os oito merges aplicam sem conflito sobre a `main` e o resultado é idêntico ao topo da pilha. Não apague os branches até o fim.

Fora desta release: o PR 26 (tela de congregações) conflita com o resultado e precisa ser atualizado ou fechado à parte.

## Homologação

Use o SHA exato que irá para produção, em `/opt/koinon-hml/app`: `bash deploy/homologation/up.sh`. Contas e dados sintéticos; nunca o projeto Supabase de produção.

| Área | Conferir |
|---|---|
| Navegação | Passar por todos os itens: menu não pisca; só o conteúdo vira esqueleto; no celular o menu fecha ao navegar |
| Igrejas | Conta com duas igrejas e papéis diferentes: trocar, voltar e avançar no navegador; nada de uma aparece na outra; menu segue o papel |
| Celular | 320 e 390 px em aparelho real: sem rolagem lateral; Cuidado (Filtros, Inserir pessoa); diálogos de confirmação |
| Central | Abas, rascunho em quatro etapas, revisão; confirmação de disparo bloqueada com a flag desligada |
| Envio individual | Na aba Mensagens, com provedor de teste: enviar, ver o status e o histórico |
| Conexão | Parear e desconectar com o provedor de teste |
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

2. **Código.** `git fetch`, confirme árvore limpa e faça `git checkout --detach <SHA homologado>`.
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
- Três testes visuais já falhavam na `main` e não rodam no CI; correção em sessão e branch próprias.
- Não medidos: aparelhos reais, leitor de tela, zoom e desempenho em produção.
