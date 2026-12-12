# MINUTA · Anexo de Tratamento de Dados (DPA) — Salmo23 como operador

> **Minuta para revisão jurídica.** Pendências em `[A DEFINIR]`. Fundamentos: LGPD arts. 37 a 42 e 46 a 49. Não substitui o parecer do jurídico.

## 1. Papéis
- **Controlador**: a CONTRATANTE (igreja), para os dados de pessoas que cadastra.
- **Operador**: a CONTRATADA (Salmo23), que trata os dados **somente conforme as instruções documentadas** da CONTRATANTE e para prestar o serviço.
- A CONTRATADA é controladora dos dados de conta, segurança e contratação (fora deste Anexo).

## 2. Objeto e dados
Categorias: dados cadastrais e de contato; situação (membro/visitante); jornadas e tarefas de cuidado; preferências e mensagens de comunicação. **Dados sensíveis**: convicção religiosa (decorrente da condição de membro/visitante e do acompanhamento pastoral). **Menores**: possível, sob responsabilidade da CONTRATANTE (consentimento de pai/mãe ou responsável, art. 14). Titulares: membros, visitantes e familiares cadastrados.

## 3. Obrigações da operadora
1. Tratar apenas conforme as instruções; avisar se uma instrução parecer ilícita.
2. Confidencialidade das pessoas autorizadas.
3. Medidas de segurança **existentes hoje** (não declarar além): isolamento por organização (RLS), controle por papel no servidor, credenciais de integrações cifradas, auditoria de ações selecionadas. `[A DEFINIR: backup, criptografia em repouso e em trânsito — confirmar com a operação antes de descrever]`.
4. Auxiliar a CONTRATANTE no atendimento a titulares (acesso, correção, eliminação, portabilidade) em até `[A DEFINIR]` dias; hoje o fluxo é manual (procedimento em `06-procedimento-direitos-do-titular.md`).
5. Comunicar incidente de segurança que afete os dados em até `[A DEFINIR]` horas, com as informações disponíveis para a CONTRATANTE avaliar a comunicação à ANPD e aos titulares (art. 48).
6. Não usar os dados para fins próprios, publicidade ou treinamento de modelos.
7. Registrar as operações de tratamento (art. 37) e disponibilizar evidências razoáveis.

## 4. Suboperadores
Lista aprovada: Supabase; hospedagem `[A DEFINIR]`; Meta (WhatsApp Cloud API), quando habilitado. **Não habilitados**: Google/Firebase, Google Gemini, Evolution API. Inclusão de novo suboperador: aviso prévio de `[A DEFINIR]` dias com direito de objeção.

## 5. Transferência internacional
`[A DEFINIR: países por fornecedor e mecanismo do art. 33]`.

## 6. Retenção e término
Retenção durante o contrato conforme `[A DEFINIR]`. No término, a CONTRATANTE escolhe exportação e eliminação; a CONTRATADA elimina em `[A DEFINIR]` dias, ressalvadas retenções legais e **backups até o fim do ciclo `[A DEFINIR]`**.

## 7. Auditoria
A CONTRATANTE pode pedir informações para demonstrar conformidade, com aviso prévio `[A DEFINIR]`.

## 8. Responsabilidades
Cada parte responde nos termos da LGPD (art. 42). Esta cláusula não exclui responsabilidade que a lei não permita excluir.
