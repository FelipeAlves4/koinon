# Homologação controlada — Evolution real (Fase 02)

Este roteiro descreve uma execução futura pelo operador no ambiente de homologação. Nenhum passo foi executado nesta entrega. Não usa produção, não faz deploy comercial e não executa migrations remotas. Usar somente número próprio/autorizado e organização de homologação sintética. A Evolution é um provider não oficial baseado em WhatsApp Web/Baileys; há riscos de bloqueio, indisponibilidade e mudança do protocolo.

## 1. Pré-condições e arquitetura

- Confirmar revisão jurídica de licença/dependências e dos termos de WhatsApp; o digest fixado é Evolution API v2.3.8. Não atualizar tag/digest sem nova revisão.
- A topologia de referência está em [`deploy/evolution/compose.yaml`](../../deploy/evolution/compose.yaml): Evolution, Redis e PostgreSQL privados, sem `ports`. O gateway WA-LAB autenticado é o único caminho de integração da API Salmo23 até a Evolution e aceita apenas as rotas permitidas. Meta usa rotas/segredos próprios.
- Evolution precisa de saída para WhatsApp Web. `evolution_egress` é bridge sem porta publicada; o firewall do host deve controlar egress. Não expor a porta 8080 no host ou internet. Manter PostgreSQL/Redis somente em `evolution_private`.
- Usar projeto de compose próprio, separado de produção e do compose de homologação: `salmo23-evolution-hml`. Segredos da Evolution (API key, senha Postgres, URL DB, origem autorizada) ficam em arquivo de ambiente fora do checkout, dono do operador e modo 600, por exemplo `/etc/salmo23/evolution/homologation.env`. As chaves `HML_WA_*` do gateway ficam separadas em `/opt/koinon-hml/config/wa-lab.env` (600). Nunca reutilizar segredos de produção.
- Confirmar janela, número autorizado, operador gestor sintético, consentimento e canal de retorno. O envio inicial deve ser uma única mensagem individual deliberada. Não testar com dados pessoais reais de membros.

## 2. Preflight de capacidade/rollback

VPS informada: 2 vCPU e 8 GB RAM, compartilhados com produção e HML. Os limites de referência do stack são Evolution 0,85 CPU/1100 MiB, PostgreSQL 0,25 CPU/384 MiB e Redis 0,10 CPU/96 MiB, além de 48 MiB para gateway. Total limitado aproximado: 1,2 CPU e 1,6 GiB, sem contar processos do host e demais aplicações; isso é orçamento inicial, não sizing validado.

Antes de iniciar, registrar `MemAvailable`, carga/CPU, espaço e inodes; adiar se houver menos de 2,5 GiB de RAM disponível, menos de 10 GiB livres para persistência+backup, pressão de CPU, disco ou produção. Verificar firewall de egress/DNS/NTP, disponibilidade de backup criptografado, relógio e integridade dos digests. Não baixar nem iniciar imagens sem revisão do operador.

O rollback é independente: parar o perfil Salmo23 com `bash deploy/homologation/wa-lab.sh off` (retira a Evolution da rede WA-LAB e restaura a API convencional); depois, no diretório de implantação Evolution, `docker compose -p salmo23-evolution-hml --env-file /etc/salmo23/evolution/homologation.env -f deploy/evolution/compose.yaml stop evolution redis postgres`. Isso não apaga volumes nem muda produção. Não usar `down -v` ou `docker prune`. Manter o estado/backup até confirmar que a HML voltou ao saudável.

## 3. Preparação operacional (comandos para execução manual)

1. Leve o commit da branch aprovada a HML pelo processo de bundle/importação existente, confirme branch e SHA, e revise a lista de migrations pendentes. Antes do build/aplicação, rode `bash deploy/homologation/backup.sh pre-wa02-evolution` e `bash deploy/homologation/restore-check.sh pre-wa02-evolution`. O fluxo padrão `down.sh`/`up.sh` reconstrói somente o projeto HML e aplica migrations pendentes nele; neste caso, isso inclui a migration aditiva `20261224120000_whatsapp_evolution_connection.sql`. Inspecione o SQL e a saída de preflight/migration; não continue se houver migration inesperada ou produção não saudável. Esses passos são manuais e não foram executados nesta entrega.

2. Gere os segredos no próprio host HML com modo `600`. O código cria API key, senha PostgreSQL e segredo webhook criptograficamente aleatórios; não exibe os segredos e usa uma senha hexadecimal compatível com URI. Execute como usuário operador:

   ```sh
   sudo install -d -o "$(id -un)" -g "$(id -gn)" -m 700 /etc/salmo23/evolution
   sudo install -d -o "$(id -un)" -g "$(id -gn)" -m 700 /opt/koinon-hml/config
   python3 - <<'PY'
   import os
   import re
   from pathlib import Path
   from secrets import token_hex

   origin = input("Origem http(s) exata já autorizada no CORS da Evolution: ").strip()
   container = input("Nome do container Evolution: ").strip()
   if not re.fullmatch(r"https?://[A-Za-z0-9.-]+(?::[0-9]{1,5})?", origin) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", container):
       raise SystemExit("Origem ou nome de container inválido; nenhum arquivo criado.")
   api_key, db_password, webhook = token_hex(32), token_hex(32), token_hex(32)
   files = {
       Path("/etc/salmo23/evolution/homologation.env"): "\n".join([
           f"EVOLUTION_API_KEY={api_key}",
           f"EVOLUTION_POSTGRES_PASSWORD={db_password}",
           f"EVOLUTION_DATABASE_URL=postgresql://evolution:{db_password}@postgres:5432/evolution",
           "EVOLUTION_SERVER_URL=http://evolution:8080",
           f"EVOLUTION_ALLOWED_ORIGIN={origin}",
       ]) + "\n",
       Path("/opt/koinon-hml/config/wa-lab.env"): "\n".join([
           f"HML_WA_LAB_CONTAINER={container}",
           f"HML_WA_EVOLUTION_ORIGIN={origin}",
           f"HML_WA_EVOLUTION_API_KEY={api_key}",
           f"HML_WA_WEBHOOK_SECRET={webhook}",
       ]) + "\n",
   }
   existing = [str(path) for path in files if path.exists()]
   if existing:
       raise SystemExit("Arquivo já existe; nada sobrescrito: " + ", ".join(existing))
   created = []
   for path, content in files.items():
       try:
           fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
           created.append(path)
           with os.fdopen(fd, "w", encoding="utf-8") as f:
               f.write(content)
       except Exception:
           for created_path in created:
               created_path.unlink(missing_ok=True)
           raise
   print("Arquivos criados em modo 600; segredos não exibidos.")
   PY
   ```

   Se qualquer arquivo já existir, o gerador aborta sem sobrescrever. Revise/rotacione pelo procedimento local antes de nova geração. `EVOLUTION_WHATSAPP_WEB_VERSION` não é necessário: `CONFIG_SESSION_PHONE_VERSION` foi removida antes da versão 2.3.8. O Compose omite a variável e mantém o comportamento padrão do Baileys; não inventar versão de protocolo.

   `EVOLUTION_SERVER_URL` usa o nome privado do serviço e `EVOLUTION_ALLOWED_ORIGIN` deve ser origem exata sem curinga. A mesma origem e API key são gravadas para WA-LAB; o segredo do webhook é diferente.

3. Validar o render do compose sem iniciar serviços e confirmar ausência de portas publicadas, nomes/digests, redes e limites. Em seguida, com janela autorizada, subir apenas o projeto isolado:

   ```sh
   docker compose -p salmo23-evolution-hml --env-file /etc/salmo23/evolution/homologation.env -f deploy/evolution/compose.yaml config --quiet
   docker compose -p salmo23-evolution-hml --env-file /etc/salmo23/evolution/homologation.env -f deploy/evolution/compose.yaml up -d
   ```

4. Faça backup inicial e valide conexão interna Evolution→PostgreSQL/Redis, saúde, firewall/egress, ausência de porta publicada e logs sem segredo. Confirme os volumes `evolution_instances` (`/evolution/instances`), `evolution_prisma` (`/evolution/prisma`) e `evolution_prisma_client` (`/evolution/node_modules/.prisma`). A raiz Evolution permanece somente leitura. Os volumes de runtime Prisma são exceções mínimas comprovadas pelo smoke: `db:deploy` recria `prisma/migrations` e `prisma generate` substitui o cliente Prisma durante a inicialização. Use nova validação/recriação controlada desses dois volumes sempre que trocar o digest. `/tmp` permanece tmpfs. PostgreSQL grava no volume de dados e usa tmpfs em `/tmp` e `/var/run/postgresql`; Redis grava em `/data` e usa tmpfs `/tmp`. `TELEMETRY_ENABLED=false`; PostgreSQL salva registros de instância, mas mensagens novas/updates/contatos/chats/histórico/labels ficam desativados e Redis não armazena instâncias. Não ligue a Evolution à rede `wa-lab` antes de passar `wa-lab.sh check`.

5. Confirme que `/opt/koinon-hml/config/wa-lab.env` tem dono do operador e modo `600`. O arquivo foi criado pelo gerador com `HML_WA_LAB_CONTAINER` do serviço Evolution separado, `HML_WA_EVOLUTION_ORIGIN` (origem exata), `HML_WA_EVOLUTION_API_KEY` (chave da Evolution) e `HML_WA_WEBHOOK_SECRET` distinto (32+ caracteres). Nunca coloque esses valores em `hml.env` ou no frontend.

6. Inspecione os valores apenas por ferramenta segura do host, rode `bash deploy/homologation/wa-lab.sh check`, revise a saída e então rode `bash deploy/homologation/wa-lab.sh on` e `bash deploy/homologation/wa-lab.sh probe`. O perfil mantém `KOINON_WHATSAPP_MOCK_ENABLED=false` e `KOINON_WHATSAPP_SIMULATION_ENABLED=false` tanto na API como no BFF. `KOINON_EVOLUTION_ENABLED=true`, `KOINON_EVOLUTION_COMMERCIAL_ENABLED=true`, `KOINON_WHATSAPP_CONNECTIONS_ENABLED=true` e `KOINON_WHATSAPP_CENTER_UI_ENABLED=true` são apenas para este perfil de HML. O valor legado `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=mock` fica inerte; o provider vem do canal persistido. A política comercial de Connect AI não é modificada.

## 4. Pareamento e envio manual

1. Entrar como gestor da organização sintética, criar um canal Evolution e confirmar o cartão de risco/aviso do provider não oficial.
2. Abrir Conectar WhatsApp e escanear o QR com o aparelho próprio autorizado. O QR é transitório; fechar/expirar o modal e solicitar outro renova o pareamento.
3. Confirmar estado conectado e número mascarado/aprovado pela equipe. Verificar evento e histórico sem imprimir QR, token ou payload.
4. Confirmar consentimento explícito e ausência de opt-out do destinatário sintético/operador, enviar um único texto individual de teste e guardar apenas ID, status normalizado e horário. Não repetir se o resultado ficar incerto; reconciliar pelo webhook/histórico.
5. Testar pausa, descadastro, desconexão e isolamento com duas organizações sintéticas antes de aprovar o roteiro. A tela não deve indicar entrega/leitura sem confirmação recebida do provider.

## 5. Persistência, backup e recuperação

PostgreSQL é o estado durável das instâncias/credenciais Evolution; Redis é cache/fila e pode ser reconstruído conforme o comportamento da versão fixada. Guardar volume PostgreSQL e backups criptografados fora do host; backup consistente antes de upgrades e em rotina diária com retenção aprovada. O backup do volume Redis não substitui o do PostgreSQL. Testar restauração em rede isolada, sem egress WhatsApp, antes de liberar o gateway. Proteger separadamente o armazenamento de sessão e qualquer volume adicionado após confirmar a versão. Perda de sessão exige pareamento manual; não contornar verificações.

Depois do pareamento, documentar prova de `wa-lab.sh probe`, saúde do stack, restore testado e logs sanitizados. Para voltar, seguir rollback da seção 2 e confirmar que a HML convencional funciona em Mock sem Evolution no runtime. Remover segredos/volumes só por procedimento aprovado de retenção; não automatizar purge.

## Evidência desta fase

Fixtures sintéticas, testes automatizados e o CI não realizam conexão com WhatsApp. Pareamento real, QR consumido em telefone, envio e receipts reais permanecem pendentes do operador em janela controlada. O roteiro de validação de rede do piloto usa dublê; sua aprovação não prova conectividade externa nem autoriza uso comercial.
