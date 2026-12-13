# Auditoria de paridade — Comunicação e Connect

Data: 2026-12-13  
Escopo: diferenças da interface reportadas entre homologação e produção. Auditoria somente do
código e da configuração versionada; nenhum ambiente, segredo, VPS ou Supabase remoto foi
consultado. Portanto, os valores efetivos de `frontend.env` e `api.env` continuam por confirmar
pelo operador.

## Diagnóstico

O código tem duas flags de interface independentes que correspondem diretamente aos sintomas:

- `KOINON_WHATSAPP_CENTER_UI_ENABLED=true` mostra “Abrir a Central” na página Comunicação,
  permite a página `/area/comunicacao/central` e abre as rotas do BFF. Com a flag falsa ou ausente,
  o botão some e o BFF responde 404. O valor é lido no servidor durante a requisição.
- `KOINON_AI_CONNECT_ENABLED=true` inclui Connect na sidebar e nos atalhos do painel. O script
  versionado `scripts/deploy/check-config.sh` exige esta flag falsa nos ambientes de produção,
  tanto em `frontend.env` quanto em `api.env`; isso explica a ausência de Connect na navegação
  de produção conforme a política atualmente codificada. A auditoria não verificou o valor
  efetivamente instalado em homologação.

As flags não são equivalentes: a flag de Connect controla a navegação e a consulta assistida por
IA. A rota Conectividade ainda renderiza o Connect determinístico com a flag desligada, e suas
Server Actions continuam chamando os RPCs determinísticos. Ocultar o item da sidebar, portanto,
não é uma barreira de autorização para a rota. O backend e as políticas do banco continuam sendo
a fronteira para operações. O centro Evolution da Fase 01 é outro módulo, controlado por
`KOINON_WHATSAPP_CENTER_UI_ENABLED` e pelas flags de provedor no Flask.

## Matriz de paridade

| Funcionalidade | Disponibilidade observada / regra no código | Dependências | Riscos | Procedimento de ativação |
|---|---|---|---|---|
| Comunicação e modelos | A rota `/area/comunicacao` requer sessão e organização. Modelos aparecem independentemente do painel WhatsApp legado. | Sessão ativa, membership para a organização selecionada, RLS para `communication_templates`. | A navegação não substitui a autorização das ações; erro de query oculta os modelos com estado de indisponibilidade. | Confirmar primeiro sessão, papel e RLS da igreja sintética/autorizada. Não requer flag de UI própria. |
| Botão “Abrir a Central” e página Central | Reportado visível em homologação e ausente em produção. O botão, página e BFF dependem de `KOINON_WHATSAPP_CENTER_UI_ENABLED=true` no runtime do frontend. | `frontend.env`; backend Flask interno (`BACKEND_API_BASE_URL`); schema e grants das migrations da Central; membership `gestor`; feature de conexões ativada no Flask. | Ligar só a UI pode expor uma página que responde 503 por API ou schema indisponível. A flag é global ao deployment, não por plano ou igreja. `check-config.sh` não valida explicitamente essa flag. | Conferir valor efetivo do frontend e migrations/grants instalados; validar health e autorização em homologação com duas organizações sintéticas; então planejar mudança controlada de configuração e rebuild/restart conforme runtime. Não ativar só a flag de UI. |
| Conexão Cloud API (Meta) pela Central nova | Implementada no backend como provedor `cloud`; resolução por canal/organização no PR #24. Não há fallback para outro provedor. | `KOINON_WHATSAPP_CONNECTIONS_ENABLED`, `KOINON_WHATSAPP_CLOUD_ENABLED`, binding/credenciais Meta criptografadas no servidor, webhook Meta, chaves de idempotência, schema `koinon_whatsapp` e papel DB restrito. | Configuração incompleta ou flag off falha fechada (503); uma UI ativa sem isso não conecta. Meta segue integração oficial e precisa permanecer preservada. | Habilitar por ambiente somente após confirmar migration, grants/RLS, webhook oficial, segredo/chaves e teste sintético. Vincular provedor explicitamente por canal. |
| Integração antiga de campanhas e histórico Meta | O painel legado da página Comunicação depende de `KOINON_WHATSAPP_MESSAGING_ENABLED=true`; não depende do botão da Central nova. A configuração e envio continuam separados da resolução de canais do PR #24. | Dados/RPCs da integração legado (`whatsapp_connections`, `whatsapp_templates`, campanhas e outbox), Meta Cloud, webhook, `api.env`, `frontend.env` e worker dedicado. Produção também exige `KOINON_WHATSAPP_DISPATCH=true` para a configuração de despacho; envio real requer autorização operacional e credenciais Meta. | Flags parciais podem mostrar histórico sem permitir despacho ou habilitar API sem worker. Não confundir painel legado com o novo centro. | Conferir migrations/RPCs e health do worker; verificar a flag de dispatch e política de envio; testar somente com transporte sintético antes de qualquer envio real autorizado. |
| Connect na sidebar | Reportado presente em homologação e ausente em produção. A sidebar adiciona Connect quando `KOINON_AI_CONNECT_ENABLED=true`; `check-config.sh` exige `false` em produção no frontend e API. O painel/atalho do dashboard usa a mesma flag. | `frontend.env` runtime para sidebar/dashboard; `api.env` runtime para endpoint Flask; migrations dos RPCs Connect; memberships e RLS; para IA, `BACKEND_API_BASE_URL`, assinatura/memória, telemetria e provedor LLM habilitado/aprovado. | Feature flag de IA oculta a entrada, mas não desabilita o caminho determinístico nem impede acesso direto à rota. O limite de acesso deve continuar nas Server Actions/RPCs/RLS. | Não alterar o preflight de produção sem decisão comercial e segurança. Se houver ativação futura, revisar separadamente navegação, rota direta, autorização dos RPCs e feature de IA; não tratar o flag como controle de acesso. |
| Connect determinístico e memória | A página e os fluxos determinísticos são renderizados mesmo com IA desligada; o componente ainda carrega histórico e envia mensagens pelas ações/RPCs. A flag seleciona uso de IA em intenções permitidas, não o módulo completo. | `connect_receive`, `connect_history` e RPCs correlatos; membership/autorizações no banco. | A ausência da sidebar não significa desativação total. Alguns comandos podem gravar dados após confirmação; manter verificação do papel no banco e monitorar acessos diretos. | Para desabilitar integralmente no futuro, é necessária uma decisão de produto e uma barreira de servidor/RPC, com testes de acesso direto; não basta mudar a sidebar. |
| Evolution real na Central (Fase 02/PR #24) | Conexão QR, número, envio individual e receipts normalizados implementados; segue indisponível no perfil convencional. HML real só é selecionada por `wa-lab.sh` e perfil opt-in. | API runtime server-only: `KOINON_WHATSAPP_CONNECTIONS_ENABLED=true`, `KOINON_EVOLUTION_ENABLED=true`, `KOINON_EVOLUTION_COMMERCIAL_ENABLED=true`; web runtime `KOINON_WHATSAPP_CENTER_UI_ENABLED=true`; URL do gateway privado, API key/origin/webhook secret, schema/migration, canal por organização, webhook, backup e egress controlado. `KOINON_WHATSAPP_MOCK_ENABLED=false` e `KOINON_WHATSAPP_SIMULATION_ENABLED=false` em API e web. `KOINON_WHATSAPP_CONNECTIONS_PROVIDER` é legado/inert no seletor da Central. | Evolution é provider não oficial, com risco de bloqueio e mudanças; HML divide VPS de 2 vCPU/8 GB com prod. QR/credenciais não podem ir a logs/frontend permanente; APIs admin sem porta pública. Configuração incompleta falha fechada; resultados de envio incertos não são repetidos. | Não alterar flags de produção. Para HML, revisar licença/termos, preflight de recursos, firewall e restauração; separar segredos por ambiente; seguir [`runbook WA02`](../operations/wa02-evolution-real-homologation.md), `wa-lab.sh check`, `on`, `probe`; usar número autorizado e organização sintética. A política comercial de Connect AI fica fora deste perfil. |
| Mock e simulação | Apenas para desenvolvimento/teste. `.env.example` deixa conexões, Mock e simulação desligados. Flask ignora a flag de simulação fora de `development`/`test`, e Mock tem guarda de ambiente. | `KOINON_ENV=development|test`, `KOINON_WHATSAPP_MOCK_ENABLED`, `KOINON_WHATSAPP_SIMULATION_ENABLED`; dados sintéticos. | Nunca habilitar em produção; não confundir pairing, QR, estados, entregas ou mensagens simuladas com conexão real. | Manter todas as flags false em produção. Usar exclusivamente fixtures e organizações/destinatários sintéticos em testes. |

## Build, runtime e organização

- As flags `KOINON_*` acima não são `NEXT_PUBLIC_*`. O `Dockerfile` não as recebe como build args;
  o `docker-compose.production.yml` injeta `frontend.env` no container em runtime e `api.env` no
  Flask. As páginas relevantes são dinâmicas e leem `process.env` no servidor. Alterar a env sem
  reiniciar/substituir o container pode não atualizar o processo; variáveis públicas do Supabase
  são build args e seguem outro ciclo.
- O contrato/plano é guardado em `organizations.plan_code` e o fluxo comercial exige confirmação
  manual de pagamento antes da ativação da igreja. Não há mapeamento de `plan_code` para
  disponibilidade de Connect, Central ou provedor WhatsApp no código revisado. Os gates atuais
  são flags globais do deployment, membership/papel e estado ativo da organização, não o plano.
- O contexto de área limita a igreja selecionada às memberships ativas do usuário. O backend de
  Comunicação exige gestor e verifica organização ativa. Filtragem da sidebar é só apresentação;
  validação de server actions, APIs, RPCs e RLS deve ser mantida em acesso direto.
- O schema da Central depende das migrations versionadas `20261214120000_whatsapp_provider_foundation`,
  `20261215120000_whatsapp_communication_center` e `20261219120000_whatsapp_cloud_channel`. A
  presença desses arquivos no repositório não prova que foram aplicados no Supabase remoto; esse
  estado não foi consultado nesta auditoria.
- `scripts/deploy/check-config.sh` atualmente exige Connect AI desligado em produção, valida as
  flags antigas de despacho, mas não verifica explicitamente a flag da UI nova nem as flags
  Evolution/conexões do Flask. Recomenda-se adicionar validação explícita de estados esperados em
  uma mudança futura de release; não se alterou o script nem as configurações nesta auditoria.

## Evidências de código

- `src/app/area/comunicacao/page.tsx`, `src/app/area/comunicacao/central/page.tsx` e
  `src/lib/whatsapp-center-bff.ts`: gates da Central e da integração antiga.
- `src/components/area-shell.tsx`, `src/components/area-shell-client.tsx` e
  `src/app/area/conectividade/page.tsx`: flag e filtragem de navegação Connect.
- `src/app/area/conectividade/actions.ts` e `src/components/connect-panel.tsx`: seleção IA versus
  determinístico e gravação de histórico.
- `backend/app/config.py`, `backend/app/presentation/connect.py` e
  `backend/app/infrastructure/whatsapp_providers/__init__.py`: flags do servidor e resolução.
- `docker-compose.production.yml`, `.env.example` e `scripts/deploy/check-config.sh`: fontes de
  configuração de build/runtime e preflight de produção.
- `supabase/migrations/20261221120000_commercial_launch_01.sql`: plano, contrato e ativação
  comercial manual.
