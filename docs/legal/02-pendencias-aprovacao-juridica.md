# LEGAL 01 · Pendências para aprovação jurídica antes da publicação comercial

## Bloqueador comercial do aceite: tratado em LEGAL 01B (aguarda CI)

O portão de aceite agora vale no banco: `koinon_private.is_non_anonymous()`, chamado por todos os helpers de autorização (`has_active_membership`, `is_active_organization`, `is_platform_administrator`, `assert_*`), passa a exigir `legal_gate_ok()`. Isso cobre políticas RLS, RPCs, Server Actions e a API Flask (que lê o vínculo com o token do usuário), sem duplicar regra. Ficam fora: documentos legais, `/aceite`, logout, recuperação/vínculo de identidade e `/meus-dados` (RPCs próprias). Prova: `supabase/tests/legal_01.sql` (sem aceite, desatualizado e válido; gestor, colaborador, administrador) — **a executar no CI**. Residual: RPCs `security definer` que **não** usam nenhum helper de autorização não são cobertos; inventário a revisar (ver `docs/design/legal-01.md`). Login por Google (Firebase) usa a mesma identidade canônica; teste real depende de Firebase habilitado.

## 1. Dados que só a empresa pode informar

| # | Pendência | Onde aparece |
|---|---|---|
| 1.1 | Razão social, CNPJ, endereço | Termos §1, Política §1 |
| 1.2 | Encarregado (nome e contato) e canal público de atendimento ao titular | Política §1 e §14, Exclusão §3 |
| 1.3 | E-mail/canal jurídico e de suporte; horários e prazos | Termos §12 |
| 1.4 | Foro e eventual cláusula de disputa (respeitar o CDC) | Termos §14 |
| 1.5 | Preços, periodicidade, reajuste, reembolso, multa, Pix | Termos §6 |

## 2. Decisões jurídicas

| # | Pendência |
|---|---|
| 2.1 | Base legal por tratamento; hipótese do art. 11 para dados de convicção religiosa (e quem a invoca: a igreja ou o Salmo23) |
| 2.2 | Retenção por categoria (conta, pessoas, mensagens, auditoria, aceites, pedidos, backups) e prazo para eliminar após o término do contrato |
| 2.3 | Prazo de resposta ao titular |
| 2.4 | Transferências internacionais: países e mecanismo (art. 33) por fornecedor |
| 2.5 | Menores: regra para cadastro de crianças/adolescentes pelas igrejas (art. 14) |
| 2.6 | Se o cookie de consentimento de 6 meses e a categoria "preferências opcionais" estão adequados ao Guia de Cookies da ANPD |
| 2.7 | Se contratação manual + Pix exige informações pré-contratuais adicionais (CDC) |
| 2.8 | Texto de consentimento do WhatsApp (`whatsapp-acolhimento-v1`) |
| 2.9 | Se a ciência da Política deve ser exigida a quem apenas recebe convite e se o aceite precisa repetir por organização |
| 2.10 | Autorização de WhatsApp na importação por planilha: declarada pelo gestor e marcada por padrão. Se vale como consentimento, o que a igreja precisa comprovar e se o contrato/DPA deve dizer isso |

## 3. Confirmações técnicas com a operação

| # | Pendência |
|---|---|
| 3.1 | Região do Supabase e localização de hospedagem |
| 3.2 | Política de backup real (frequência, local, cifragem, retenção) |
| 3.3 | Estado real em produção dos flags (Firebase, Gemini, WhatsApp, Evolution) para que a Política não declare nada ativo que não esteja |
| 3.4 | Se o fornecedor de IA usa dados para treinamento (antes de ligar Gemini) |

## 4. Para publicar

1. Jurídico aprova o texto e define data de vigência.
2. Gerar o hash (página do documento mostra o SHA-256) e inserir uma linha em `public.legal_document_versions` por **migration própria** (modelo em `docs/legal/06-procedimento-direitos-do-titular.md`, seção "Publicar uma versão"). Só então o aceite passa a ser exigido.
3. Alterar `status` para `published` e `effectiveDate` no arquivo do documento (mesmo commit; o hash não muda).
4. Definir o canal público de titulares antes de publicar `/exclusao-de-dados`.
5. Revisar o contrato, o DPA e o termo da Evolution (minutas desta pasta). A Evolution **continua desabilitada**.

## 5. Fora do escopo desta tarefa (declarado)

Checkout, novos fornecedores, alterações em produção/VPS/Supabase remoto, tela administrativa de atendimento de pedidos, exportação de portabilidade, rotinas de retenção.
