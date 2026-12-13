# Evolution API — topologia privada de referência

Este arquivo é um exemplo isolado para revisão; não é carregado por `docker-compose.production.yml`, não foi executado e não configura a VPS. O digest Evolution fixa a imagem `v2.3.8` (manifesto linux/amd64 consultado no registry). Revalidar assinatura, vulnerabilidades e proveniência antes de qualquer uso; manter digest, não tag flutuante. Redis está fixado em `7.4.2-alpine`; também deve ser resolvido para digest antes de produção.

## Rede e segredos

Não há `ports` no serviço Evolution. `expose` só documenta a porta para redes Docker conectadas e não publica a API no host. Conectar somente um gateway autenticado da aplicação à rede privada; restringir egress de forma independente no firewall/host. O serviço precisa de egress para WhatsApp Web, então rede Docker `internal` não basta para operação real. Não oferecer dashboard/API administrativa publicamente. Não colocar API key, URL com senha ou tokens em arquivos versionados ou logs. Os placeholders precisam vir do gerenciador de segredos do host. O gateway deve validar o destino fixo do operador e encaminhar apenas os endpoints necessários.

## Persistência, backup e recuperação

As sessões/instâncias devem persistir no PostgreSQL privado; Redis armazena cache/filas efêmeras neste exemplo. Mensagens, atualizações, contatos e chats não são persistidos pela aplicação. Antes da operação, provisionar PostgreSQL dedicado com volume persistente, TLS/segredo, backup criptografado diário e retenção aprovada; validar restauração em ambiente isolado. Copiar os registros de instância e seus arquivos de sessão associados de forma consistente. Backup de Redis não substitui o estado PostgreSQL. Procedimento: pausar conexão/envios, tirar snapshot consistente, testar restore sem conectar à rede WhatsApp, depois liberar tráfego após validação. Perda de sessão requer novo pareamento manual; não automatizar bypass de verificação.

## Recursos e licença

Limites iniciais de referência: 1.75 CPU e 1.1 GiB RAM para API, observados no piloto/lab; não são sizing validado de produção. Medir carga com dados sintéticos, cardinalidade de conexões, memória e latência antes de dimensionar. Orçar ainda PostgreSQL, Redis, backup, armazenamento e egress.

A Evolution API é provedor não oficial baseada em WhatsApp Web/Baileys, sujeita a alterações e bloqueios. Revisar LICENSE e dependências do digest fixado, avisos de licença, termos Meta/WhatsApp, proteção de dados e contrato comercial com assessoria jurídica antes de ativar. Nenhum mecanismo de evasão de limites/bloqueios será implementado. Flags comerciais continuam `false` por padrão.
