# Fase 03B.3 — homologação isolada

## Ambiente interno

O job `auth-stack-smoke` do CI inicia Supabase Auth, PostgreSQL e PostgREST locais, aplica as migrations da branch, cria quatro contas fictícias e duas organizações sintéticas, gera chaves HMAC e JWT ES256 descartáveis, e executa o Playwright contra Next.js e Flask locais. O job `isolated-sql` testa RLS, assinaturas, replay, concorrência e retenção em outro PostgreSQL descartável. Nenhum job usa uma URL ou credencial de produção.

As capturas do Playwright são anexadas ao run como `phase03b3-synthetic-screenshots`; as capturas locais preexistentes em `docs/screenshots/` não são substituídas. Os artefatos contêm somente nomes e contagens sintéticos. A execução deve ser conferida no run específico antes de declarar sucesso.

O [CI do commit `40699fe`](https://github.com/FelipeAlves4/koinon/actions/runs/47551622770) terminou com os quatro jobs aprovados: qualidade, SQL isolado, infraestrutura e fluxo autenticado Playwright. As capturas brutas desse run estão em [Connect desktop](../screenshots/phase03b3/connect-desktop.png), [Connect móvel](../screenshots/phase03b3/connect-mobile.png), [Intelligence desktop](../screenshots/phase03b3/intelligence-desktop.png) e [Intelligence móvel](../screenshots/phase03b3/intelligence-mobile.png). A captura móvel de Intelligence exibe o indicador de desenvolvimento do Next.js; ele não foi removido da evidência.

O benchmark mock foi executado em duas etapas de 25 cenários, com retomada do mesmo checkpoint: 50 resultados e 50 IDs únicos. Os relatórios JSON, CSV e Markdown foram gerados em diretório temporário, sem chave ou chamada externa. Os campos de tokens, latência e custo reais permanecem indisponíveis nessa execução.

## Gemini Developer API: bloqueio de custo zero

O gateway usa mock por padrão. O uso real requer, simultaneamente, `GEMINI_API_KEY` no processo Flask, `KOINON_GEMINI_REAL_ENABLED=true`, `KOINON_GEMINI_FREE_TIER_CONFIRMED=true` e `KOINON_GEMINI_APPROVED_MODELS` com apenas modelos revisados. A allowlist de código limita a `gemini-2.5-flash` e `gemini-2.5-flash-lite`; o modelo efetivo em `GEMINI_MODEL` deve constar da lista. O SDK não faz chamadas pagas por efeito da configuração do CI, que deixa a flag real desligada.

Antes de habilitar, o operador deve verificar no projeto **da própria chave** em Google AI Studio que o plano é Free Tier elegível, sem faturamento ativo, e registrar RPM, TPM e RPD vigentes para cada modelo. A listagem de modelos por API não comprova elegibilidade nem cota da conta. A [tabela oficial de preços](https://ai.google.dev/gemini-api/docs/pricing) indica modalidade gratuita para os modelos 2.5 Flash e Flash-Lite, enquanto os [limites oficiais](https://ai.google.dev/gemini-api/docs/rate-limits) dizem que as cotas variam por projeto e devem ser lidas no AI Studio. Não executar smoke test ou benchmark enquanto essa verificação estiver pendente.

O smoke test deve usar apenas perguntas e resultados sintéticos, uma requisição por vez, limite baixo de tokens de saída, sem retry automático em HTTP 429, e parar imediatamente em 429, timeout, falha de autorização ou quota. Medir resposta, chamadas nativas de função, argumentos, retorno da ferramenta, tokens e latência observados. Um benchmark real só começa após a revisão do smoke test e autorização explícita, com checkpoint próprio, teto de chamadas e tokens inferior à cota confirmada. Resultados mock e reais devem ficar em arquivos distintos. Não inferir cobrança efetiva a partir da estimativa comercial.

## Variáveis de ambiente

| Processo | Variáveis |
| --- | --- |
| Next.js | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `BACKEND_API_BASE_URL`, `KOINON_AI_CONNECT_ENABLED`, `KOINON_AI_MEMORY_SECRET` |
| Flask | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `KOINON_AI_CONNECT_ENABLED`, `KOINON_AI_TELEMETRY_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_MAX_OUTPUT_TOKENS`, `KOINON_GEMINI_REAL_ENABLED`, `KOINON_GEMINI_FREE_TIER_CONFIRMED`, `KOINON_GEMINI_APPROVED_MODELS` |
| PostgreSQL privado | `koinon_private.connect_ai_signing_keys.secret`, `koinon_private.ai_telemetry_signing_keys.secret` |

As chaves de memória e telemetria devem corresponder às respectivas configurações dos servidores. Nunca usar prefixo `NEXT_PUBLIC_` para segredos. `.env*` está ignorado pelo Git; o CI gera valores temporários em memória e os descarta ao encerrar.

## Implantação e retorno

1. Confirmar a revisão de migrations, RLS e grants em banco descartável e backup do banco alvo antes de qualquer aplicação remota autorizada separadamente.
2. Provisionar chaves HMAC por gerenciador de segredos e sessão privilegiada de banco, conferir correspondência sem imprimir valores e habilitar a flag do Connect somente após validar o fluxo mock.
3. Manter Gemini real desativado até comprovar o Free Tier da conta, a cota e a autorização do smoke test. Não habilitar faturamento ou mudar o plano Firebase.
4. Configurar a rotina de retenção de 180 dias conforme [operação de telemetria](ai-telemetry-retention.md), com monitoramento; esta fase não ativa limpeza em produção.
5. Para interromper o gateway, desligar `KOINON_AI_CONNECT_ENABLED` em Next.js e Flask. O Connect determinístico continua em funcionamento. Para suspender só o provedor, desligar `KOINON_GEMINI_REAL_ENABLED` e reiniciar o Flask; o mock não deve ser apresentado como medição real.
6. Em incidente de dados ou assinatura, suspender a flag, preservar evidências sem dados sensíveis, rotacionar as chaves privadas com procedimento controlado e restaurar de backup conforme o plano do ambiente. Migrations estruturais não são revertidas por `DROP` automático.
