# LEGAL 01 · Pendências para aprovação jurídica antes da publicação comercial

## BLOQUEADOR COMERCIAL · barreira de aceite fora do Next

A barreira de aceite **não pode existir só nas páginas do Next.js**. Antes de qualquer lançamento comercial é preciso impedir o bypass por Server Actions, pela API Flask e por operações protegidas diretamente pelo Supabase (token + RLS), sem enfraquecer RLS nem permissões existentes. Deve continuar acessível, mesmo sem aceite: páginas legais, `/aceite`, logout e exercício dos direitos do titular (`/meus-dados`). Testes exigidos: usuário sem aceite, com aceite desatualizado (versão material nova) e com aceite válido; autenticação por e-mail e por Google quando disponível. Estado atual: **não resolvido**; só as páginas passam pelo portão. A correção começa depois da avaliação do CI de `a8b0c72`.

Nada abaixo foi inventado nem publicado como definitivo. As páginas públicas exibem "Minuta em revisão" e marcam cada ponto pendente. **A implementação técnica não declara conformidade com a LGPD.**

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
