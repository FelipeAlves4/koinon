# Evolution API — topologia privada de referência

Este arquivo é um exemplo isolado para revisão; não é carregado por `docker-compose.production.yml`, não foi executado e não configura a VPS. Os digests fixam Evolution `v2.3.8`, Redis `7.4.2-alpine` e PostgreSQL `17.5-alpine` (manifestos linux/amd64). Revalidar assinatura, vulnerabilidades e proveniência antes de qualquer uso; manter digest, não tag flutuante. Roteiro manual completo para homologação: [`wa02-evolution-real-homologation.md`](../../docs/operations/wa02-evolution-real-homologation.md).

## Runtime 2.3.8 e filesystem

A imagem usa `/evolution` como diretório de trabalho e não define usuário no metadata da imagem. `CONFIG_SESSION_PHONE_VERSION` foi removida antes da 2.3.8; omita-a para deixar o Baileys usar seu comportamento padrão. Não definir uma versão manualmente nem tratá-la como parâmetro suportado. O exemplo upstream para `v2.3.8` persiste `/evolution/instances`; esta topologia monta esse diretório em `evolution_instances` e mantém `read_only: true` no restante da raiz. A healthcheck executa `GET /instance/fetchInstances` com API key e `Origin` exatos da configuração, respeita o middleware CORS e valida a leitura do banco sem criar instâncias. O endpoint `/` consulta a versão mais recente do WhatsApp Web e não é adequado ao smoke com egress isolado. `/tmp` é tmpfs. Logs seguem para stdout/stderr. Não foi encontrada justificativa para liberar escrita em outros caminhos.

PostgreSQL mantém os registros das instâncias (`DATABASE_SAVE_DATA_INSTANCE=true`); `/evolution/instances` mantém os arquivos de sessão. Os volumes `evolution_prisma` e `evolution_prisma_client` cobrem, respectivamente, os arquivos de migração/preparação e o cliente gerado pelo Prisma (`/evolution/node_modules/.prisma`) exigidos no bootstrap. São exceções estreitas comprovadas pelo smoke real; ao atualizar a imagem, revisar e recriar ambos os volumes de runtime junto com a versão aprovada. Redis é cache efêmero, com persistência de instâncias em Redis desligada. Mensagens, updates, contatos, chats, histórico e labels ficam desligados explicitamente. O nome suportado para updates é `DATABASE_SAVE_MESSAGE_UPDATE`.

`TELEMETRY_ENABLED=false` desliga o envio opcional de telemetria da Evolution. O smoke test `bash deploy/evolution/ci-smoke.sh` inicia os três serviços fixados em redes internas, testa saúde, capabilities, raiz somente leitura, mounts restritos e persistência do volume de instâncias através de uma recriação do container. Não pareia telefone nem envia mensagens.

## Rede e segredos

Não há `ports` no serviço Evolution. `expose` só documenta a porta para redes Docker conectadas e não publica a API no host. PostgreSQL e Redis só participam da rede interna. Evolution tem rede de saída separada, sem porta publicada; restringir egress de forma independente no firewall/host. O serviço precisa de egress para WhatsApp Web, então rede Docker `internal` não basta para operação real. Não oferecer dashboard/API administrativa publicamente. Não colocar API key, URL com senha ou tokens em arquivos versionados ou logs. Os placeholders precisam vir do gerenciador de segredos do host. O gateway deve validar o destino fixo do operador e encaminhar apenas os endpoints necessários.

## Persistência, backup e recuperação

As sessões/instâncias devem persistir no PostgreSQL privado; Redis armazena cache/filas efêmeras neste exemplo. Mensagens, atualizações, contatos e chats não são persistidos pela aplicação. Antes da operação, provisionar PostgreSQL dedicado com volume persistente, TLS/segredo, backup criptografado diário e retenção aprovada; validar restauração em ambiente isolado. Copiar os registros de instância e seus arquivos de sessão associados de forma consistente. Backup de Redis não substitui o estado PostgreSQL. Procedimento: pausar conexão/envios, tirar snapshot consistente, testar restore sem conectar à rede WhatsApp, depois liberar tráfego após validação. Perda de sessão requer novo pareamento manual; não automatizar bypass de verificação.

## Recursos e licença

Limites iniciais de referência: Evolution 0.85 CPU/1100 MiB, PostgreSQL 0.25 CPU/384 MiB e Redis 0.10 CPU/96 MiB; somam cerca de 1.2 CPU/1.6 GiB, sem o host, HML e produção. Não são sizing validado. Medir carga com dados sintéticos, cardinalidade de conexões, memória e latência antes de dimensionar. Orçar ainda backup, armazenamento e egress.

A Evolution API é provedor não oficial baseada em WhatsApp Web/Baileys, sujeita a alterações e bloqueios. Revisar LICENSE e dependências do digest fixado, avisos de licença, termos Meta/WhatsApp, proteção de dados e contrato comercial com assessoria jurídica antes de ativar. Nenhum mecanismo de evasão de limites/bloqueios será implementado. Flags comerciais continuam `false` por padrão.
