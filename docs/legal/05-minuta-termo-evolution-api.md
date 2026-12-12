# MINUTA · Termo informado e versionado de riscos da Evolution API

> **A Evolution API NÃO está habilitada comercialmente e esta tarefa não a habilita.** Este termo só poderá ser apresentado depois de aprovação jurídica e de a funcionalidade ser liberada por decisão do operador (flags `KOINON_EVOLUTION_*`). Cada versão do termo tem hash e aceite registrados como os demais documentos.

## Princípio
O termo **informa riscos e divide responsabilidades**; ele **não** transfere à CONTRATANTE as obrigações que são do Salmo23 (segurança da plataforma, tratamento como operador, atendimento de incidentes ocorridos sob seu controle, cumprimento da LGPD nas suas funções). Qualquer cláusula que tente isso é abusiva e deve ser rejeitada na revisão.

## 1. O que é
Integração **não oficial** com o WhatsApp, que usa uma sessão de aparelho (QR code) em vez da API oficial da Meta.

## 2. Riscos informados
- A Meta pode **bloquear ou banir** o número, de forma imediata e sem aviso, por violar seus termos.
- Mensagens podem falhar, atrasar ou não ser entregues; a sessão pode cair e exigir novo pareamento.
- Não há garantia da Meta nem canal oficial de suporte para esta forma de uso.
- Por não ser a API oficial, não há aprovação de modelos de mensagem pela Meta.
- Conteúdo e metadados da conversa passam pela infraestrutura da integração.

## 3. Responsabilidades
**Do Salmo23:** descrever o risco com clareza; manter a integração desligada por padrão e por organização; proteger as credenciais e a infraestrutura sob seu controle; só enviar a quem tem consentimento registrado, com os mesmos bloqueios do WhatsApp oficial (pausa, janela, consentimento); permitir desligar a qualquer momento e voltar ao canal oficial; tratar incidentes sob sua responsabilidade.
**Da CONTRATANTE:** decidir, ciente dos riscos, se usa; não usar o número principal da igreja se o bloqueio for inaceitável (`[A DEFINIR: recomendação]`); respeitar o consentimento dos destinatários.
**Não é transferido à CONTRATANTE:** falhas de segurança da plataforma, incidentes ocorridos na infraestrutura do Salmo23, descumprimento das obrigações da operadora.

## 4. Aceite
Checkbox desmarcado, específico para esta integração: "Li e entendi os riscos da Evolution API descritos no Termo versão X." Registro com versão, hash e hora do servidor (mesma estrutura de `legal_acceptances`, exigindo ampliar o `check` de `document`/`kind` por migration própria na hora de habilitar). Novo aceite quando o termo mudar materialmente.

## 5. Pendências
`[A DEFINIR com o jurídico: texto final, limites de responsabilidade permitidos pelo CDC, recomendações sobre o número usado]`.
