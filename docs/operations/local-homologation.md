# Homologação local · AUD-02 (validação humana do produto)

Objetivo: Felipe usar o Salmos23 no computador principal e no celular Android (Samsung Galaxy A17) com dados **sintéticos**, num ambiente **descartável e local**. Nada aqui usa Supabase, Firebase, Vercel, VPS ou serviços pagos de produção; o WhatsApp é o provedor **Mock** (nenhuma mensagem real sai).

Código do aplicativo: commit aprovado da PX 05 (`18f7d3f`, CI [48599848420](https://github.com/FelipeAlves4/koinon/actions/runs/48599848420)). A branch local `homologation/aud-02-local` só acrescenta `scripts/homologation/` e este documento; não altera `src/`, backend, migrations nem flags padrão. Não foi enviada ao GitHub.

## 1. Estado do ambiente nesta máquina (diagnóstico de 2026-12-10)

| Item | Estado |
| --- | --- |
| Node 24, dependências npm, OpenSSL (Git), Python 3.14 | presentes (o CI usa Python 3.13) |
| Rede | 192.168.18.22 na interface "Ethernet 2", categoria **Privada**; portas 3000, 8000, 54321, 54322 e 54399 livres |
| Memória / disco | 7,9 GB de RAM; 15,8 GB livres no C: (apertado, ver 3.2) |
| Regra de firewall da porta 3000 | ainda não criada (precisa de administrador) |
| **Docker** | **não instalado. É o único impedimento.** O Supabase local (Auth, PostgreSQL, PostgREST) roda em contêineres; sem ele não há login nem dados. O mesmo procedimento do CI (`supabase start`) foi mantido, sem criar outra arquitetura |
| Redis, RabbitMQ, Celery | **não são necessários**: o `docker-compose.yml` os usa só para o worker de produção; o fluxo autenticado do CI e o Mock da Central funcionam sem eles |

Não foi possível, portanto, subir o banco nem testar login aqui. O que foi verificado de fato está na seção 7.

## 2. O que Felipe precisa executar (uma vez)

1. **Instalar o Docker Desktop** (administrador, pede reinício se necessário):
   ```powershell
   winget install -e --id Docker.DockerDesktop
   ```
   Abra-o, aceite os termos (o uso pessoal/pequena empresa é gratuito; confirme a sua situação) e em *Settings*: desmarque "Start Docker Desktop when you sign in" e "Send usage statistics". Se ele avisar que a virtualização está desligada, ligue "Virtualização" na BIOS.
2. **Limitar a memória do Docker** (a máquina tem 7,9 GB). Crie `C:\Users\<você>\.wslconfig` com:
   ```
   [wsl2]
   memory=3GB
   processors=2
   swap=2GB
   ```
   e rode `wsl --shutdown`. Feche navegador pesado e IDE durante a sessão.
3. (Recomendado) Python 3.13, igual ao CI: `winget install -e --id Python.Python.3.13`.
4. Conferir (só lê, não altera nada):
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\homologation\check.ps1
   ```
5. **Só para o celular**, em PowerShell **como administrador**: abre UMA regra, TCP 3000, rede Privada, só a sub-rede local:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\homologation\firewall.ps1 -Open
   ```

## 3. Iniciar

```powershell
powershell -ExecutionPolicy Bypass -File scripts\homologation\start.ps1
```

Faz, nesta ordem: confere o computador; gera a chave de Auth descartável; `supabase start` enxuto (sem Studio, Realtime, Storage, e-mail); cria as 4 contas e a rotina da igreja (só na primeira vez); prepara o Flask num `venv` fora do repositório; sobe um proxy TLS **descartável** (o app em produção recusa Supabase em `http` por segurança; essa regra foi mantida); compila o app em **produção** (`next build`) e o inicia em `<IP>:3000`. A primeira vez leva de 10 a 20 minutos (imagens Docker e build); as seguintes, 1 a 3 minutos (`-SkipBuild` pula o build se nada mudou). Use `-PcOnly` para escutar só em 127.0.0.1 (sem celular).

Por que produção e não `next dev`: você vai avaliar velocidade e fluidez; `dev` é mais lento, recompila a cada página e exigiria alterar `next.config.ts` para aceitar o IP da rede.

### 3.1 Serviços e exposição

| Serviço | Endereço | Exposto na rede? |
| --- | --- | --- |
| App (Next.js, produção) | `<IP da LAN>:3000` | **sim, só ele**, e só com a regra de firewall |
| Flask (BFF) | 127.0.0.1:8000 | não |
| Supabase API / Auth | 127.0.0.1:54321 | não |
| PostgreSQL | 127.0.0.1:54322 | não |
| Proxy TLS local | 127.0.0.1:54399 | não |

O `start.ps1` confere ao final em que endereço cada porta escuta e avisa em vermelho se alguma estiver fora do loopback. Autenticação, CSRF, cookies e RLS **não foram alterados**. Dois detalhes de compatibilidade verificados no código: (a) os cookies de sessão do Supabase não levam o atributo `Secure`, então o login funciona em `http://IP:3000`; (b) `KOINON_APP_ORIGIN` fica sem valor de propósito, pois com `localhost` nele a checagem de origem (CSRF) recusaria o celular; sem ele, o app compara `Origin` com o `Host` da própria requisição.

### 3.2 Disco e memória

Imagens do Supabase enxuto: cerca de 4 GB; build do app: cerca de 1 GB; `venv`: 0,3 GB. Com 15,8 GB livres sobra pouco: não instale outras coisas grandes antes. `stop.ps1 -Reset` devolve o espaço dos dados (as imagens Docker ficam).

## 4. Endereços e contas

| Onde | URL |
| --- | --- |
| Computador | `http://localhost:3000` |
| Celular (mesma rede) | `http://<IP>:3000`: o `start.ps1` imprime o IP atual (hoje, `192.168.18.22`; pode mudar) |

O celular precisa estar no **mesmo Wi-Fi/roteador** do computador (o IP do celular deve começar igual, hoje `192.168.18.`). Redes de convidados e "isolamento de clientes" bloqueiam o acesso. Desligue VPN e DNS privado do celular durante o teste. Se o Chrome mostrar aviso de "conexão não segura" ou "Sempre usar conexões seguras", toque em continuar ou desative essa opção só durante a sessão: é `http` numa rede doméstica com senha sintética.

**Contas** (todas sintéticas; senha aleatória gerada na primeira inicialização e guardada **fora do repositório e do OneDrive**):

```powershell
Get-Content $env:USERPROFILE\.koinon-homologacao\contas-de-teste.txt
```

| Conta | Para quê |
| --- | --- |
| `manager-alpha@koinon.invalid` | gestor da igreja Alfa: use esta no roteiro |
| `colleague-alpha@koinon.invalid` | colaborador da Alfa (acesso restrito) |
| `manager-beta@koinon.invalid` | gestor de outra igreja (isolamento entre organizações) |
| `admin@koinon.invalid` | administrador da plataforma (`/platform`) |

Nunca cole a senha em chat, GitHub ou captura de tela. Ela só existe nesta máquina.

## 5. Dados da igreja sintética (organização "Comunidade Alfa Sintética")

Esperado após a primeira inicialização (o seed não pôde ser executado aqui por falta de Docker; se algo divergir, anote): 2 congregações (Alfa Centro, Alfa Norte); 38 pessoas (24 membros, 11 visitantes, 3 arquivados); 7 jornadas legadas em todas as seis etapas, com prazos vencidos, de hoje e futuros; 16 tarefas pastorais (13 pendentes, 2 concluídas, 1 cancelada), de prioridades e responsáveis variados (gestor e colaborador); histórico de cuidado e de tarefas coerente com isso; 4 visitantes sem jornada, para testar inserção. Comunicação e Central: cadastros e simulações nascem das próprias ações do roteiro (provedor Mock). Jornadas **personalizadas** são criadas no passo 8 a partir de um modelo, como na PX 05. Telefones são fictícios (`+5511961…`) e nada é enviado.

## 6. Roteiro da sessão

Base: [mobile-device-test-script.md](../design/mobile-device-test-script.md) (itens 1 a 23 e a tabela de resultados). Faça no celular; repita no computador o que quiser comparar. Marque em cada passo: **fez/não fez**, **funcionou**, **dúvida de uso** e **nota de beleza/clareza 1 a 5** (seção 8).

| # | Passo | O que fazer | O que observar |
| --- | --- | --- | --- |
| 1 | Login | `/login` com `manager-alpha` | teclado abre sem dar zoom; erro claro com senha errada; entra na Visão geral |
| 2 | Visão geral | rolar, tocar nos indicadores | números coerentes com a seção 5; nada cortado ou lado a lado indevido; velocidade |
| 3 | Cadastro rápido de visitante | Pessoas → nova pessoa (rápido) | campo certo no teclado (telefone numérico), botão visível com o teclado aberto, mensagem de sucesso |
| 4 | Cadastro completo | "Mais dados"/cadastro completo | rolagem do formulário, erros por campo (deixe o nome vazio), nada some ao girar a tela |
| 5 | Pesquisa de pessoas | buscar por nome, filtrar por status/congregação | resposta rápida; lista legível; arquivados fora por padrão |
| 6 | Perfil individual | abrir uma pessoa; navegar pelas seções | menu de seções, Voltar do Android, dado digitado não se perde ao trocar de seção |
| 7 | Cuidado Pastoral | abas Acompanhamentos, Tarefas, Histórico | prazos vencidos destacados; concluir uma tarefa e ver no Histórico |
| 8 | Jornadas personalizadas | Jornadas → criar a partir do modelo "Novos visitantes" → publicar → inserir "Visitante Alfa Um" | lista por etapa no celular (botões de etapa) e quadro no computador |
| 9 | Alteração de etapa | "Concluir etapa" da pessoa; recarregar a página | mudança permanece após recarregar; Quadro/Lista claros |
| 10 | Reinserção de pessoa já inscrita (base com a remediação `167b372`) | inserir de novo a mesma pessoa na mesma jornada | **não** cria segunda jornada, **não** aparece como erro, e a mensagem diz que a pessoa **já está** na jornada ("Esta pessoa já está…"); só um cartão da pessoa na jornada. Se a mensagem disser "Pessoa inserida" de novo, é defeito |
| 11 | Comunicação | modelos de mensagem, "Usar modelo" | alvos fáceis de tocar; texto claro sobre consentimento; nada é enviado |
| 12 | Central de Comunicação | `/area/comunicacao/central`, abas | abas por toque e setas; estados vazios compreensíveis |
| 13 | Pareamento simulado | conectar WhatsApp (Mock) | QR simulado, expiração, "Novo pareamento", fechar o diálogo; foco volta ao botão; **nenhum número real** |
| 14 | Connect | `/area/conectividade`, fazer 3 perguntas | resposta e rolagem da conversa; teclado não cobre o campo; tempo de resposta |
| 15 | Administração | sair; entrar com `admin@koinon.invalid` → `/platform` | tabela de igrejas legível no celular; só o administrador acessa; o gestor recebe 403/redirecionamento |
| 16 | Feedback de solicitação idempotente | na tela de inserir, toque **duas vezes rápido** em "Inserir" (ou reenvie após o aviso, com rede lenta) | no máximo uma jornada criada; mensagem "Esta solicitação já foi concluída" **ou** a de pessoa já inscrita, nunca erro nem duplicidade silenciosa. Difícil de provocar à mão: anote se não conseguiu |
| 17 | Cadastro com contato duplicado | Pessoas → nova pessoa com um telefone já existente (ex.: `+551196111001`, ver seção 5), qualquer nome novo | aparece a **revisão de duplicidade** apontando a pessoa existente; nada foi gravado ainda; dá para cancelar e voltar sem perder o que digitou |
| 18 | Confirmação de contato compartilhado | na mesma revisão, escolha "Cadastrar mesmo assim" | a segunda pessoa é criada (contato compartilhado é permitido, ex.: familiares); as duas aparecem na lista; nenhuma ficha foi mesclada ou apagada. Repita com o e-mail em maiúsculas/espaços e com um telefone de pessoa **arquivada** |
| 19 | Seção ativa do Perfil | abrir uma pessoa; tocar em cada seção do menu; usar Voltar do navegador | a seção atual fica **visivelmente marcada** (e o leitor de tela anuncia "página atual"/localização); ao voltar, a marca acompanha; ao abrir o Perfil, "Visão geral" já vem marcada |

**Extras no celular (itens 18 a 23 do roteiro de aparelho; repita os passos 17 a 19 no teclado do computador e no celular):**
- **Teclado virtual:** cada campo dos passos 1, 3, 4 e 14; o campo focado e o botão de enviar continuam visíveis; a barra inferior não cobre nada.
- **Orientação:** gire a tela no meio do passo 4 e no passo 8; o texto digitado fica; sem rolagem lateral.
- **Zoom e texto grande:** *Configurações do Android → Tela → Tamanho da fonte* no máximo, e zoom de pinça; sem rolagem horizontal e sem texto cortado em Visão geral, Pessoas e Perfil.
- **Toque:** alvos fáceis de acertar com o polegar; nenhum toque duplo acidental; menu "Mais".
- **TalkBack** (*Configurações → Acessibilidade → TalkBack*; atalho: segurar as duas teclas de volume por 3 s): passos 1, 3 (campos e erro), 7 (abas), 10 (mensagem de pessoa já inscrita), 17 (revisão de duplicidade), 19 (seção atual) e 13 (diálogo). Ouça se o nome de cada botão faz sentido sem ver a tela e se o foco volta ao lugar certo ao fechar o diálogo. **Nenhum leitor de tela foi usado por mim**: isto é teste humano.
- **Rede lenta:** desligue o Wi-Fi e use dados móveis só para ver a mensagem de erro (o ambiente fica inacessível, o que é esperado); depois volte ao Wi-Fi e confira que a página se recupera.

## 7. O que foi e o que não foi verificado

Verificado nesta máquina: diagnóstico (`check.ps1`, executado, resultado na seção 1); sintaxe dos scripts (analisador do PowerShell, 0 erros); build de produção do commit aprovado (`npm run build`, saída 0) e `next start` em 127.0.0.1:3000 sem Supabase: `/`, `/login` e `/demo/gestor` respondem 200; `/area`, `/area/pessoas` e `/platform` redirecionam (307) para o login; `/visual-test/*` dá 404; a porta escuta só em 127.0.0.1 e o processo foi encerrado por PID, deixando a porta livre; regras de CSRF e cookies lidas no código. **Não executado por falta de Docker:** `supabase start`, criação das contas, `seed-church.sql`, Flask, login, proxy TLS, e todo o roteiro. O `seed-church.sql` foi escrito contra as colunas e restrições das migrations e roda em transação única (se falhar, nada fica pela metade e o app continua com o seed básico do CI), mas **não foi executado**: a primeira execução na máquina do Felipe é o teste dele. Se ele falhar, `start.ps1` mostra o erro do `psql`; me envie a mensagem (sem senhas).

## 8. Avaliação qualitativa (humana, não automatizável)

Nota de 1 a 5 e uma frase para cada: beleza da interface; identidade visual (a Salmos23 parece uma marca?); consistência entre telas; clareza das informações; facilidade de navegação; velocidade percebida; fluidez; sensação de produto premium; facilidade de aprender sem ajuda; confiança transmitida (você entregaria dados da igreja a ele?). Para cada problema, anote: tela, o que fez, o que esperava, o que aconteceu, gravidade (impede / atrapalha / incomoda) e, se possível, uma captura (sem a senha). Capturas e anotações **não** devem ser commitadas.

Ressalva sobre velocidade: o app roda na sua rede local, sem CDN e sem a latência da internet; a velocidade que você sentir é um **limite superior** do que um usuário terá em produção.

## 9. Limitações do ambiente

- Docker é obrigatório (seção 2); sem ele, só as páginas públicas poderiam abrir.
- `http`, não `https`: a tela de cadastro por link público (formulários externos) depende de https e está **desligada**; os links de cadastro não funcionam nesta homologação.
- Mock de WhatsApp: pareamento e conversas são simulados; nada prova homologação com o WhatsApp real.
- Sem e-mail (recuperação de senha, convites), Studio, Realtime, Storage, Redis, RabbitMQ e Celery.
- Dados e senhas persistem entre reinícios; `stop.ps1 -Reset` os apaga.
- Medições de desempenho da PX 05 foram em laboratório (CI); esta sessão mede percepção, não INP.

## 10. Encerrar com segurança

```powershell
powershell -ExecutionPolicy Bypass -File scripts\homologation\stop.ps1          # mantém os dados
powershell -ExecutionPolicy Bypass -File scripts\homologation\stop.ps1 -Reset   # apaga dados, senhas, certificado e chave
powershell -ExecutionPolicy Bypass -File scripts\homologation\firewall.ps1 -Close   # como administrador: remove a regra da porta 3000
```

`stop.ps1` encerra somente os processos que o `start.ps1` iniciou (conferidos por PID e horário de início) e pára o Supabase local; não fecha o Docker Desktop (feche-o pela bandeja) nem remove a regra de firewall (exige administrador). No fim ele confere que as cinco portas ficaram livres. Se algo travar: `Get-Content $env:USERPROFILE\.koinon-homologacao\pids.json` lista os PIDs; `Stop-Process -Id <pid>` encerra cada um.

Enquanto o ambiente estiver no ar, não troque de branch nesta pasta, não rode `npm run build` nem os testes do Playwright (eles usam a porta 3000 e reaproveitariam este servidor).
