# ADR 0011 — Respostas de leitura do AI Gateway no histórico do Connect

## Contexto

`connect_receive` é a entrada transacional do Connect determinístico. Ela grava a mensagem do usuário, resolve confirmações e gera a resposta. O gateway Flask executa apenas consultas autorizadas e não deve ganhar permissão de escrita no banco ou substituir esse fluxo.

## Decisão

O Server Action existente seleciona somente as quatro intenções de leitura quando `KOINON_AI_CONNECT_ENABLED=true`. Ele confirma vínculo de gestor, obtém o JWT da sessão, chama o Flask pelo BFF e grava o par usuário/assistente com `connect_ai_exchange`. Flask valida novamente JWT, vínculo e organização; os repositórios Supabase consultam com esse mesmo JWT, sujeitos a RLS.

A função SQL aceita apenas uma resposta acompanhada de HMAC produzido pelo BFF. A chave é configurada fora do repositório em `KOINON_AI_MEMORY_SECRET` no Next.js e na tabela privada `koinon_private.connect_ai_signing_keys` no PostgreSQL, por uma sessão privilegiada. A tabela tem RLS ativo e nenhum grant para `anon` ou `authenticated`. Os dois valores precisam coincidir e ter pelo menos 32 bytes. A serialização usa prefixo do comprimento UTF-8 de cada campo, sem separador ambíguo; a comparação percorre todos os 32 bytes do HMAC. A função valida o vínculo, a conversa pertencente ao usuário, limites de tamanho e taxa, e faz a gravação em ordem numa transação. O ID da requisição controla replay sem duplicação. Nenhuma chave é enviada ao navegador. A migration fica local até o processo de release.

O Connect determinístico continua responsável por comandos, ações pendentes e confirmações. O contexto enviado ao gateway contém no máximo dez mensagens recentes com até 400 caracteres cada. A flag começa desativada tanto no Next.js como no Flask.

## Consequências

Uma falha do gateway deixa a mensagem sem gravação e permite repetir a mesma requisição. Uma falha na gravação após resposta pode repetir uma consulta de leitura; o ID evita duplicação quando a transação anterior tiver concluído. A habilitação exige aplicar a migration e configurar a chave em ambos os lados. Sem isso, o fluxo retorna erro de indisponibilidade em vez de apresentar sucesso falso.
