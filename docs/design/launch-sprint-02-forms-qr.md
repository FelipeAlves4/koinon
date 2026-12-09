# Launch Sprint 02: links de cadastro (Forms e QR Codes)

2026-12-08 · branch `launch/forms-qr-mvp` · base `3593869` · contrato `docs/architecture/contracts/forms-qr.md`

## Entregue

- Pessoas → **Links de cadastro**: painel lateral com criar, editar, duplicar, arquivar, publicar, desativar, trocar endereço, copiar link, QR Code (PNG e SVG), contador de envios aceitos e fila "Para revisar".
- Editor: título, ícone e cor de allowlist, boas-vindas, agradecimento, congregação, responsável, origem, modo rápido ou completo (com alternância opcional), campos, jornada (nenhuma, automática ou escolha) e prévia.
- Página pública `/f/{endereço}`, sem login, `noindex`, com identidade da igreja, aviso de privacidade, consentimento desmarcado, estados de envio, confirmação, erro e indisponível.

## Caminho da submissão

```
navegador → Next /api/forms/{endereço} → Flask /api/v1/public/signup → koinon_forms.submit (PostgreSQL)
```

- Next: mesma origem, até 4 KB, schema estrito, honeypot, telefone em E.164, HMAC do IP (o IP não é transmitido nem armazenado).
- Flask: token compartilhado, limite de tamanho, login de menor privilégio membro só de `koinon_forms_gateway` (conferido a cada conexão).
- PostgreSQL: duas funções `SECURITY DEFINER` (ler página publicada e enviar). Tenant, congregação, jornada e responsável vêm da configuração publicada. `anon` e `authenticated` não executam nenhuma das duas. Sem `service_role`.

## Regras

| Situação | Resultado (o visitante vê sempre a mesma confirmação) |
|---|---|
| Contato novo | pessoa `visitante`, visita (se marcada), consentimento (se marcado), jornada e tarefa |
| Mesmo contato e mesmo nome | identificado; nada é sobrescrito; pode entrar na jornada; consentimento novo vai para revisão |
| Contato com outro nome, vários cadastros ou arquivado | nada é criado; revisão manual |
| Jornada personalizada já aberta | mantida; revisão |
| Jornada arquivada ou responsável inativo | cadastro feito, sem jornada; revisão |
| Mesmo envio repetido | registrado uma vez |

- Limites por link a cada 10 minutos: 200 no total e 20 por cliente.
- Ator: identidade de sistema `f0000000-0000-4000-8000-0000000000f1`, sem vínculo de login nem membership. Origem: `details.source = public_signup` e `link_id`. Responsável pastoral: o configurado no link.
- Campos: WhatsApp (ou, sem ele, Telefone) vai para `people.phone`. Telefone diferente do WhatsApp fica só na fila de revisão. Origem e "como chegou" ficam em `signup_submissions`.
- Consentimento: somente `whatsapp` / `acolhimento`, texto `whatsapp-acolhimento-v1`.
- `signup_submissions.contact` só existe enquanto há revisão pendente e é apagado ao concluir.
- As automações Flow de "novo visitante" já existentes são acionadas pelo cadastro, como no cadastro manual (simuladas e sujeitas ao consentimento).

## Diferenças em relação ao contrato preparatório

- O endereço é guardado em texto (16 bytes aleatórios), não como hash, para o gestor poder copiar o link e o QR de novo. Há troca de endereço e desativação; não há expiração automática.
- O link referencia a **definição** da jornada; a versão vigente é resolvida no envio.
- A inserção na jornada pública repete o SQL de `enroll_care_journey` com ator de sistema, sem alterar as funções autenticadas. Uma mudança nas regras de entrada precisa alcançar as duas.

## Ordem de aplicação (operador; nada foi aplicado)

1. Pendente da sprint anterior: `20261209150000_care_journey_builder.sql`.
2. `20261210120000_forms_signup_links.sql`.
3. Criar o login do gateway, fora do repositório: `create role <login> login password '…'; grant koinon_forms_gateway to <login>;`
4. Flask: `KOINON_FORMS_DATABASE_URL` (`sslmode=verify-full`), `KOINON_FORMS_INGRESS_TOKEN` (32+ caracteres), `KOINON_PUBLIC_FORMS_ENABLED=true`.
5. Next: o mesmo token e a mesma flag, `BACKEND_API_BASE_URL` alcançável e HTTPS, `KOINON_APP_ORIGIN` (HTTPS) e `KOINON_TRUSTED_PROXY_COUNT` conforme o proxy. Sem ele não há limite por cliente, só por link.

## Compatibilidade e rollback

- A migration só acrescenta. Sem ela, Pessoas continua funcionando e o painel informa indisponibilidade.
- A versão anterior da aplicação convive com as tabelas novas.
- Rollback preferido: `KOINON_PUBLIC_FORMS_ENABLED=false` (todas as páginas ficam indisponíveis) ou `revoke koinon_forms_gateway from <login>`. Não apagar tabelas com envios; remoção, se necessária, é uma nova migration. A identidade de sistema permanece, pois o histórico a referencia.

## Validação

- Local: Vitest 98, `typecheck`, `lint`, build, Pytest, ruff, mypy e Playwright `tests/signup-links.spec.ts` (fixture sintética: desktop, 390 px, 320 px, teclado, foco, validação, download). Evidências em `docs/evidence/launch-sprint-02/`.
- Só no CI (sem PostgreSQL local): `forms_signup_links.sql`, `forms_signup_concurrency.sh` e o fluxo autenticado de formulário até Care.

## Limitações

- Texto de privacidade e retenção de envios aguardam revisão LGPD pelo responsável.
- Sem expiração de link, CAPTCHA, campos personalizados, exportação, métricas ou notificação ao responsável.
- O painel mostra até 100 links e 50 revisões.
- Não medido: leitor de tela, contraste automatizado (a paleta tem teste de 4,5:1), aparelho real e leitura do QR por câmera.

## Ajuste de interface (2026-12-08)

O editor (novo e edição) deixou de substituir o conteúdo do painel lateral: abre em modal centralizado sobre a lista, com rolagem interna, ações fixas, confirmação ao descartar e tela cheia abaixo de 600 px.
