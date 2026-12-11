# WA 01 · Primeira demonstração real: diagnóstico do pareamento Evolution e roteiro mínimo pela Meta

Status: documentação e uma ferramenta manual. **Nada foi executado na VPS nem na produção.** Pesquisa feita em 2026-12-11 em fontes públicas; o que não foi confirmado por mantenedor está marcado como tal.

## 1. Pareamento da Evolution 2.3.8 (Baileys 7.0.0-rc.9): o que as fontes dizem

Sintoma do laboratório: QR gerado, `connected to WA`, `not logged in, attempting registration`, instância presa em `connecting`; rede, relógio, Redis e PostgreSQL saudáveis; WhatsApp Web oficial funciona.

| Achado | Fonte | Confiança |
|---|---|---|
| Não existe correção documentada nem confirmada por mantenedor para esse sintoma exato na 2.3.8. Os relatos "QR nunca gera / reconecta em loop" (#2430, #2504) foram fechados como duplicados do guarda-chuva #2437, que segue **aberto**. | [Evolution #2437](https://github.com/EvolutionAPI/evolution-api/issues/2437), [#2504](https://github.com/EvolutionAPI/evolution-api/issues/2504), [#2430](https://github.com/EvolutionAPI/evolution-api/issues/2430) | alta (estado das issues) |
| A 2.3.8 é a última versão estável; só há pré-lançamentos acima dela (2.4.0-rc1 e rc2, "somente validação") e a 2.4.0 exige **ativação de licença** (sem ela os endpoints de negócio respondem 503 `LICENSE_REQUIRED`). A 2.3.8 apenas aplica um patch de "status stanzas" sobre o Baileys rc.9; nada sobre QR/pareamento. | [Releases da Evolution](https://github.com/EvolutionAPI/evolution-api/releases) | alta |
| O Baileys já publicou 7.0.0 a 7.2.0 (dez/2026), mas as notas lidas não citam correção de pareamento/registro. A Evolution fixa o rc.9; trocar o Baileys dentro da imagem não é uma combinação documentada nem testada pela Evolution. | [Releases do Baileys](https://github.com/WhiskeySockets/Baileys/releases) | média |
| Hipótese de causa upstream (comentário de usuário em #2437, 10/09/2026): desde ~28/07/2026 o WhatsApp envia `companion_reg_refresh` após o scan e o Baileys o descarta, então `pair-success` nunca é emitido (o celular diz que não conseguiu conectar). O "conserto" citado é um **fork de terceiro** e PRs não mesclados. | comentário em #2437 (não verificado por mim; #2737/#2765 do Baileys não lidos) | **baixa** |
| Contornos da comunidade para outros sintomas (cache em memória, `DATABASE_SAVE_DATA_*=false`, `CONFIG_SESSION_PHONE_VERSION` fixa) são para quedas por falta de CPU/RAM e não têm confirmação de mantenedor. | #2437 | baixa |
| Aviso do Baileys #2672 (aberto, P1): após o scan, o WhatsApp pode pedir "scan another QR code to use your passkey". É outro sintoma, mas confira se o celular mostra essa mensagem. | [Baileys #2672](https://github.com/WhiskeySockets/Baileys/issues/2672) | média |

**Conclusão:** hoje não há atualização legítima e documentada que resolva o sintoma. Fica fora de cogitação: fork de terceiro com credenciais de sessão, importar sessão copiada do navegador (#2672), ou forjar versão/identificação de dispositivo. Isso contornaria restrições do WhatsApp e coloca credenciais num código não revisado.

### Verificação somente leitura (sem mudar nada)
1. No celular, na tentativa seguinte, anote o que aparece depois do scan (nada / "não foi possível conectar" / passkey / "continuar no WhatsApp Web").
2. Nos logs da Evolution (sem copiar telefone, chave ou QR): `docker logs <contêiner> 2>&1 | sed -E 's/[0-9]{8,}/<n>/g' | grep -ciE 'companion_reg_refresh|pair-success|stream errored|device_removed|401|515'` e, separadamente, as linhas com esses termos. Só interessa se `companion_reg_refresh` aparece e `pair-success` não.
3. Limite as tentativas: no máximo 2 a 3, espaçadas por horas. Tentativas repetidas aumentam o risco de o WhatsApp restringir o número de teste.

### Se (e só se) a verificação apontar uma versão legítima
Exemplo: aprovação formal da 2.4.0 depois de ler os termos da licença. Procedimento **isolado**, sem tocar no laboratório atual:
1. Backup dos três volumes atuais (roteiro `wa01-evolution-lab.md`, Fase 2) e `docker inspect` guardado.
2. Projeto Compose **novo** (nome, volumes, banco e Redis próprios), imagem por **digest fixo**, publicado só em `127.0.0.1:<porta livre diferente de 18080 e da borda>`, `CORS_ORIGIN` exato; outro número de teste exclusivo ou o mesmo depois de desconectar o antigo.
3. Pareamento com no máximo 2 tentativas. Se falhar, `docker compose -p <novo> down -v` (só o projeto novo) e o laboratório antigo segue intacto: esse é o rollback.
4. O Salmo23 só aponta para o novo laboratório depois de pareado: troca `HML_WA_LAB_CONTAINER` e roda `wa-lab.sh off` / `on`.

## 2. Roteiro mínimo pela Cloud API oficial da Meta (ambiente de desenvolvimento)

**O que já existe:** adaptador `CloudWhatsAppProvider` (`backend/app/infrastructure/whatsapp.py`): envio por `graph.facebook.com`, só HTTPS, sem redirecionamento, validação de que o número pertence à conta, classificação de erros (retentável / incerto / bloqueio), assinatura `X-Hub-Signature-256` no webhook, token cifrado AES-256-GCM no fluxo de produção. Desenho completo em `docs/design/launch-sprint-03-whatsapp.md`.

**O que NÃO está pronto para a demonstração:** esse adaptador pertence ao fluxo da Sprint 03 (outbox + RabbitMQ + worker + papéis de banco próprios), que **não existe na homologação** (sem RabbitMQ/Celery), e **não é um provedor da Central de Comunicação** (`whatsapp_providers/` só tem Evolution e Mock). Para a demonstração dentro do produto seria preciso um adaptador Meta no contrato `whatsapp_provider` (envio, webhook com assinatura, modelo aprovado, janela de 24 h). Não iniciei isso (você pediu só o roteiro).

**Ferramenta mínima desta entrega:** `backend/tools/cloud_send_once.py`. Usa o adaptador oficial, **não** usa banco, fila, worker nem `.env`; token e telefone são digitados sem eco e nunca impressos; envia **uma** mensagem só depois de você digitar `ENVIAR`. Testada com um provedor falso (`backend/tests/test_cloud_send_once.py`, 2 testes); **nunca executada contra a Meta**.

### Passo a passo (feito por você; nenhum segredo vai para chat, Git ou log)
1. Em developers.facebook.com, crie um app do tipo Business e adicione o produto WhatsApp. Em "API Setup", use o **número de teste** que a Meta fornece; anote o **WhatsApp Business Account ID** e o **Phone Number ID** (não são segredos).
2. Cadastre como destinatários permitidos seus próprios números de teste (a Meta confirma por código). O número de teste só envia para esses.
3. Gere um token de acesso. O temporário do painel dura cerca de 24 h e basta para a demonstração; guarde-o só no gerenciador de senhas.
4. De uma máquina com internet, **fora da produção**, com o ambiente Python do backend (`pip install -r backend/requirements.txt`):
   ```powershell
   cd backend
   python tools/cloud_send_once.py
   ```
   Digite token, WABA ID, Phone Number ID e o telefone de teste; confira a linha "Número validado" e digite `ENVIAR`. Esperado: `Resultado: accepted` e a mensagem do modelo `hello_world` no celular de teste.
5. Texto livre: peça que o destinatário **escreva primeiro** para o número de teste; dentro de 24 h rode `python tools/cloud_send_once.py --text`.
6. Códigos de erro: `190`/`200`/`10` token ou permissão; `131030` (ou `131047`) destinatário não permitido ou janela fechada; `130429` limite de taxa. O ferramenta imprime só o código.
7. Entrega e leitura (`delivered`/`read`) chegam por webhook assinado; para a demonstração, a confirmação é visual no celular. Não ligue webhook público nem envio em massa.

Limites que continuam: sem envio a números de clientes, sem produção, sem fallback automático entre provedores, token nunca no navegador.

## 3. Recomendação para a primeira demonstração
1. Evolution só se a verificação do item 1 mostrar um caminho legítimo; não tenho evidência de que uma troca de versão resolva.
2. A modalidade oficial é o caminho mais previsível: o envio real mínimo (item 2) pode ser feito em minutos com a ferramenta acima. O ganho dentro do produto (Central + histórico + consentimento) exige o adaptador Meta no contrato de provedores.
