# Koinon

**Tecnologia que conecta vidas.** Protótipo funcional local para demonstrar gestão e cuidado de pessoas em igrejas. Esta versão usa exclusivamente registros fictícios. Não cadastre dados reais, especialmente dados religiosos ou de menores.

## Executar

Requer Node.js 20.9+ e npm.

```bash
npm install
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000). Use **Explorar demonstração**; não há conta ou senha. A seleção de perfil é ilustrativa e não concede permissão real.

## Acesso piloto

O ambiente autenticado fica em `/login`. Configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` em `.env.local` (o arquivo é ignorado pelo Git). O login usa Supabase Auth SSR, com cookies de sessão renovados em `src/proxy.ts`. A rota `/area` exige sessão e consulta exclusivamente o vínculo ativo da própria conta sob RLS; não há seletor de organização ou perfil no cliente.

O ambiente `/demo/*` permanece público, local e separado, com dados fictícios. Ele não compartilha armazenamento, permissões ou dados com o ambiente autenticado.

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Rotas

| Rota | Conteúdo |
| --- | --- |
| `/` | Site institucional |
| `/demo/gestor` | Indicadores e próximos passos |
| `/demo/gestor/pessoas` | Pessoas e perfis |
| `/demo/gestor/visitantes` | Central de visitantes |
| `/demo/gestor/cuidado` | Koinon Care, Kanban e lista |
| `/demo/gestor/ministerios`, `/grupos`, `/congregacoes` | Estrutura da igreja |
| `/demo/gestor/agenda` | Eventos |
| `/demo/gestor/frequencia` | Presença |
| `/demo/gestor/comunicacao` | Koinon Connect |
| `/demo/gestor/relatorios`, `/configuracoes` | Relatórios e dados locais |
| `/demo/lider`, `/demo/comunidade`, `/demo/admin` | Demais ambientes demonstrativos |
| `/login` | Login SSR do ambiente piloto |
| `/area` | Área piloto, protegida por sessão e vínculo ativo |

## Fluxo recomendado

Na central de visitantes, cadastre **um nome inventado**. Abra o perfil, registre visita, crie um acompanhamento com líder, registre contato e inscreva a pessoa em evento. Em Care, mova a etapa. Em Frequência, registre presença. Volte ao perfil para converter em membro e veja os indicadores mudarem. Troque a organização no topo para observar o recorte; restaure os dados pelo botão do topo.

## Arquitetura

| Diretório | Responsabilidade |
| --- | --- |
| `src/app` | Rotas App Router e estilos |
| `src/components` | Shell, seções e componentes shadcn/ui |
| `src/domain` | Tipos, seed e regras de negócio puras |
| `src/repositories` | Contrato de persistência e adaptador LocalStorage |
| `docs` | Arquitetura, segurança, design e roadmap |

O contexto React centraliza a organização ativa. A interface `DemoRepository` permite trocar o adaptador local por uma implementação futura com PostgreSQL/Supabase, após autenticação e RLS. A chave `koinon:demo:v1` contém um esquema versionado. Estado inválido é restaurado ao seed fictício.

## Capturas

- [Painel desktop](docs/screenshots/dashboard-desktop.png)
- [Landing mobile](docs/screenshots/landing-mobile.png)

O fluxo integral é coberto por `tests/flow.spec.ts`; as regras de domínio e a recuperação de dados locais são cobertas por `src/domain/logic.test.ts`. A auditoria visual estática pode ser repetida com `python <caminho-da-skill>/scripts/audit_project.py . --mode strict`; a última saída está em `premium-audit.json`.

## Limitações desta fase

- Os módulos autenticados ainda são somente leitura; as escritas permanecem bloqueadas pelas políticas RLS da fundação piloto.
- O portal público aceita apenas uma simulação local com nome fictício. Não há coleta pública nem envio de contatos reais.
- Mensagens podem ser copiadas, mas não são enviadas. Links do WhatsApp para telefones demonstrativos permanecem bloqueados.
- A agenda mensal e semanal mostram o recorte de novembro de 2026. A lista inclui todos os eventos.
- Ministérios, grupos e congregações têm criação e edição básica; vínculo de participantes é exibido a partir dos perfis demonstrativos.
- O Kanban move pessoas entre etapas, mas a configuração das etapas ainda não é editável. Modelos de comunicação são somente leitura.
- O painel do líder e a administração SaaS são experiências demonstrativas, sem permissões reais nem todos os controles operacionais futuros.
- A comparação de períodos no dashboard e os vínculos familiares editáveis ficam para a evolução do núcleo.
- Exportações CSV contêm apenas registros fictícios do navegador.

Não publique como sistema de produção nem use para armazenar dados pessoais. Veja [arquitetura](docs/ARCHITECTURE.md) e [segurança](docs/SECURITY.md).
