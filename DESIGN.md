# Koinon Design System V2

**Status:** proposta normativa para adoção incremental. Esta edição consolida decisões e contratos; não representa redesign nem declaração de conformidade WCAG ou desempenho medido.

## Identidade

Tecnologia que aproxima pessoas. Koinon deve parecer humano, sofisticado, confiável, inteligente, organizado e acolhedor. A marca visual preserva o símbolo de dois traços contínuos e a personalidade editorial atual. Evitamos símbolos religiosos como decoração, visual de ERP antigo, kits administrativos genéricos e estética gerada sem contexto.

## Princípios de produto

1. Segurança e requisitos funcionais prevalecem sobre preferências visuais.
2. Acessibilidade faz parte do comportamento padrão, não é acabamento.
3. Use uma hierarquia previsível e revele complexidade quando a tarefa pedir.
4. Dê mais peso ao conteúdo e à ação da tarefa que à navegação e decoração.
5. Use linguagem direta, dados verdadeiros e estados operacionais explícitos.
6. Componha padrões compartilhados; permita variação somente quando a tarefa exigir.
7. Faça mudanças pequenas, verificáveis e compatíveis com o contrato existente.

## Três experiências, uma identidade

- **Koinon Marketing:** narrativa editorial, apresentação comercial, demonstrações de produto e movimento seletivo. Pode ter mais espaço e expressividade.
- **Koinon Workspace:** People, Care, Flow, dashboard, relatórios e operações. Prioriza leitura, densidade equilibrada, orientação, previsibilidade e execução rápida.
- **Koinon Intelligence:** Connect, agentes e ferramentas. Distingue conteúdo gerado, informação consultada, confirmação necessária e operação concluída.

As três experiências compartilham marca, escala tipográfica, cores semânticas, foco, espaçamento, linguagem e comportamento reduzido de movimento. Não precisam compartilhar a mesma composição de página.

## Proposta de tokens

Preserve a paleta atual como identidade: Deep `#102D29`, Emerald `#258C78`, Mint `#8DDAB9`, Ivory `#F5F3EB`, Gold `#C9A76A`. Use os tokens semânticos por função; não presuma que toda cor de marca serve como texto, fundo ou estado. Valores candidatos e pares iniciais estão em [tokens](docs/design/design-tokens.md). **Gold Ink `#7A5F28`** (`--gold-ink`, cerca de 5,3:1 sobre Ivory) é o ouro para texto sobre superfície clara; o Gold oficial fica para linhas, pontos e texto sobre Deep.

O contraste foi calculado pela fórmula de luminância relativa WCAG para as combinações representativas: Deep/Ivory 13,22:1; Emerald/branco 4,12:1; `#176B59`/branco 6,40:1; Gold/Ivory 2,05:1. Portanto, Emerald é adequado a grandes elementos e gráficos, mas não como texto normal branco; `#176B59` é candidato a ação com texto branco; Gold fica em detalhe decorativo sobre claro. Medição de cor não certifica a interface inteira.

## Tipografia e layout

**Decisão (direção C, aprovada):** Geist é a fonte da interface; Fraunces aparece só em momentos editoriais (título de página, saudação da Home do membro, versículo do dia, nome Salmo23). Ambas autohospedadas via `@fontsource-variable/geist` e `@fontsource-variable/fraunces` (licença OFL), expostas em `--font-ui` e `--font-editorial` (`globals.css`). Georgia e Arial permanecem apenas na landing pública, que tem direção própria. Geist Mono não foi adotada. Regras detalhadas em [tipografia](docs/design/typography.md) e [layout](docs/design/layout-system.md).

Usar uma escala de espaço baseada em 4 px, containers responsivos, grade adaptável, conteúdo com `min-width: 0`, tabelas que declaram sua estratégia mobile e áreas seguras em dispositivos móveis. A sidebar pode ser reduzida/recolhida apenas com nome acessível e controle de teclado; no mobile, priorize navegação visível e alvos confortáveis. Evitar cartões aninhados sem necessidade funcional.

## Pessoas · aplicação incremental

No gestor, concentre indicadores da organização em um único resumo e dê prioridade ao nome de cada pessoa. Iniciais locais (sem foto ou busca externa) ajudam a reconhecer registros. Membro usa verde; visitante usa Ivory e Gold Ink como acolhimento, não como alerta; arquivado é neutro. A situação permanece escrita e não depende da cor. Em telas estreitas, a listagem se reorganiza em linhas empilhadas com rótulos visíveis. A ficha individual destaca a próxima ação e mantém as seções e ações existentes.

## Cuidado pastoral · aplicação incremental

O resumo do Cuidado destaca pessoas únicas sobre Deep, sem confundir contagem, prazo e integração. O próximo passo das jornadas usa Ivory e uma linha Gold; a ação continua verde. Vermelho indica prazo vencido, não prioridade alta; prioridade alta/média usam tons quentes com rótulos e baixa é neutra. O histórico usa verde para conclusão e neutro para cancelamento. Indicadores indisponíveis mostram traço com rótulo explícito. No celular, preserve a sequência de trabalho e a estratégia por etapa do quadro.

## Jornadas · aplicação incremental

A biblioteca apresenta status da definição com texto, contagem de etapas e pessoas em andamento; a amostra exibe as primeiras etapas reais, sem indicar progresso nem conclusão. Quando há alterações não publicadas, identifique o rascunho; se a consulta de pessoas falhar, use indisponível. No editor, o foco é a prévia da sequência em Deep com linha Gold, e os formulários mantêm superfícies claras. No celular, âncoras para a prévia e retorno às etapas preservam o rascunho. Os estados de publicação e as orientações de consentimento permanecem explícitos.

## Automações · aplicação incremental

A comunicação automatizada deve tornar verificável a sequência gatilho → destinatários e consentimento → modelo e horário. A prévia local usa Deep e linha Gold, com dados fictícios explicitados e sem indicadores de entrega inventados. Verde indica envio ou entrega persistidos, tons quentes indicam fila ou bloqueio, vermelho indica falha/incerteza e neutro indica simulação ou pausa. O provedor escrito é o configurado, não seu estado de conectividade. Métricas referem-se às mensagens carregadas, não a todos os envios da organização. O editor usa Radix Dialog, campos agrupados e prévia baseada no modelo selecionado.

## Comunicação · aplicação incremental

A conexão tem um destaque Deep com linha Gold; provedor, simulação, estado e eventual pausa aparecem por escrito. Os indicadores do canal distinguem entrega efetiva, pendência, falha e incerteza; métricas simuladas ficam neutras e rotuladas. O aviso de simulação refere-se ao canal atual, não às campanhas de outros provedores. A composição individual e o histórico são lado a lado quando há espaço, empilhados quando não há. A prévia da mensagem usa Ivory com linha Gold e nunca simula recibos; os modelos internos têm biblioteca com status, editor Dialog e exemplos fictícios completos. Campanhas conservam revisão e autorização separadas, com status dos itens carregados e prévia local do rascunho. O fallback legado segue a identidade, sem mudar integrações.

## Componentes e motion

Manter React, Tailwind CSS 4, Radix Dialog, padrão shadcn/ui existente, Lucide, seletores e date inputs nativos onde previstos no [UX-CONTRACT.md](UX-CONTRACT.md). Não introduzir um segundo dono para o mesmo comportamento. Consulte [contratos de componentes](docs/design/components.md) e [motion](docs/design/motion-system.md).

## Acessibilidade e conteúdo

Meta de projeto: WCAG 2.2 AA, verificada por critério e fluxo antes de qualquer alegação de conformidade. Contraste mínimo de texto normal 4,5:1, foco visível, teclado, nomes e instruções acessíveis, mensagens acionáveis, alternativa a arrastar e soltar, estados que não dependam só de cor e redução de movimento. Veja [acessibilidade](docs/design/accessibility.md).

Escrever em português brasileiro claro, humano e profissional. Preferir rótulos curtos, verbos de ação e mensagens que expliquem o próximo passo. Veja [voz e tom](docs/design/voice-and-tone.md).

## Dados e inteligência

Usar os dados disponíveis sem inventar valores. Recharts permanece a biblioteca de gráficos atual; apresentar unidade, período, fonte e alternativa textual/tabular quando necessário. Em Connect, nunca fingir execução, nem inventar confiança ou expor raciocínio interno. Veja [visualização](docs/design/data-visualization.md) e [experiência de IA](docs/design/ai-experience.md).

## Dependências e qualidade

React Bits é catálogo auxiliar. Adicionar uma dependência exige benefício de tarefa, licença compatível, acessibilidade, efeito de bundle, compatibilidade SSR/hidratação e manutenção avaliados. Veja [política React Bits](docs/design/react-bits-policy.md).

Revisões verificam conteúdo real e extremos, loading/vazio/erro/sucesso, largura móvel, teclado/foco, zoom, reduced motion, deslocamento de layout e custo do bundle. Usar testes e screenshots existentes quando a execução não sobrescrever trabalho em andamento; documentar medições e ambiente. Veja [revisão de design](docs/design/design-review.md).

## Governança

Skills e ferramentas externas não podem substituir identidade, arquitetura, acessibilidade ou comportamento funcional. Ordem normativa: (1) segurança e requisitos funcionais; (2) acessibilidade; (3) arquitetura; (4) este arquivo e UX-CONTRACT.md; (5) guias especializados; (6) desempenho; (7) skills externas; (8) preferência estética opcional. AGENTS.md mantém as instruções operacionais e o bloco gerenciado pelo Next.js.

## Auditoria inicial e adoção

O produto já tem marca original, cores centrais, foco global, componentes `Button` e `Dialog`, estados com live region, navegação mobile no workspace, select nativo para mover cartões e padrões explícitos de demonstração/segurança em Connect. Mantém Recharts, Lucide e testes Vitest/Playwright.

Pontos de evolução encontrados: CSS global muito concentrado em regras compactadas e hex literais; tokens atuais são principalmente primitivos; tons de estado (especialmente Care) se afastam da paleta sem mapeamento semântico; `#258C78` com texto branco fica abaixo do contraste AA normal; tamanhos de toque variam e botões pequenos aparecem em áreas operacionais; navegação mobile, densidade e comportamento de tabelas variam entre módulos; Connect não mostra streaming (compatível com backend síncrono atual) e o contrato deve seguir os resultados reais retornados; a configuração global não define uma fonte web otimizada. Estas observações são auditoria estática dos arquivos, não uma avaliação completa de todas as telas ou dispositivos.

**Plano:** (1) aprovar e medir os tokens semânticos; (2) adicionar aliases sem mudar aparência; (3) consolidar CSS por domínio em pequenas alterações; (4) adotar padrões comuns de page header, tabela, formulário e estados; (5) revisar individualmente mobile e Connect; (6) comparar tipografia e executar auditoria WCAG/performance com medições. Fase 03B segue independente de escolhas puramente estéticas.

## Guias especializados

- [Identidade da marca](docs/design/brand-identity.md)
- [Princípios](docs/design/design-principles.md)
- [Tokens](docs/design/design-tokens.md)
- [Tipografia](docs/design/typography.md)
- [Layout](docs/design/layout-system.md)
- [Componentes](docs/design/components.md)
- [Motion](docs/design/motion-system.md)
- [Acessibilidade](docs/design/accessibility.md)
- [Voz e tom](docs/design/voice-and-tone.md)
- [Visualização de dados](docs/design/data-visualization.md)
- [Experiência mobile](docs/design/mobile-experience.md)
- [Experiência de IA](docs/design/ai-experience.md)
- [Política React Bits](docs/design/react-bits-policy.md)
- [Revisão de design](docs/design/design-review.md)

## Referências de orientação

Os princípios consultados reforçam atenção hierárquica e clareza (Linear), navegação entre sidebar e área de dados (Attio), configuração simples (Vercel), fundamentos e reuso de componentes (Carbon e Atlassian) e critérios verificáveis de acessibilidade (WCAG 2.2). São referências de qualidade, não modelos para copiar. A evidência consultada está listada no relatório de revisão.

## PX 02 (2026-12-10): fundamentos compartilhados implementados

Camada semântica estendida em `src/app/design-system.css` (tokens `--k-*`, escala tipográfica, alturas de controle, foco), componentes `Button` (loading), `Field`, `StateMessage`, `Tabs`/`SectionNav` e `Dialog` com devolução de foco. Detalhes e medições: `docs/design/product-experience-02.md`; guias de [tokens](docs/design/design-tokens.md), [componentes](docs/design/components.md) e [tipografia](docs/design/typography.md). A decisão de fontes e a conformidade WCAG continuam sem alegação de conformidade integral.

## PX 03 (2026-12-10): navegação e composição no celular

Barra inferior de 4 destinos (Início, Pessoas, Cuidado, Mais) com menu completo em folha inferior; Cuidado em lista por etapa no celular; Perfil com navegação de seções fixa; pareamento em folha inferior; densidade da Visão geral por organização do conteúdo. Paleta, tipografia e tokens da PX 02 inalterados. Detalhes em `docs/design/product-experience-03.md`.


## Redesign Salmo23 (2026-12, branch `design/salmo23-unslop`)

- **Linha dourada:** assinatura visual das jornadas de cuidado (`JourneyThread`, `src/components/journey-thread.tsx`). Só aparece com etapa real; jornadas personalizadas não a mostram.
- **Gestor, Visão geral:** o foco é "Acompanhar hoje" (pessoa, etapa, prazo, responsável); os indicadores viram uma lista compacta ("A comunidade em números") e continuam links. Desde a interface acolhedora (2026-12-17), os painéis são cartões brancos com borda suave sobre Ivory (`docs/superpowers/specs/2026-12-17-interface-acolhedora-design.md`).
- **Home do membro:** saudação pelo horário de Brasília e nome ("Bom dia, Rodrigo") com a data em segundo plano; o versículo do dia é o único bloco escuro. Só dados reais; sem eventos ou jornada inventados.
- **Camada de estilo:** `src/app/salmo23-refresh.css`, carregada por último, com seletores `body ...` (sem `!important`). Detalhes e evidências em `docs/evidence/salmo23-unslop/`.
- Proposta tipográfica comparada (A, B, C): `docs/design/proposals/salmo23-direcao-tipografica.html`.
- **Central de acesso (`/`):** três caminhos (comunidade, igreja, conhecer o Salmo23) sobre o login existente; a landing comercial vive em `/igrejas`. A escolha na central nunca define perfil: cada área autoriza no servidor. Estilo em `src/app/central.css`.


## Gestor · refinamento Unslop (2026-12-16)

Direção aprovada para a Visão geral e a moldura compartilhada de `/area`: humana, acolhedora e organizada. Mantém a paleta e tipografia C já adotadas. Acompanhamentos ganham a superfície focal; os indicadores ficam agrupados com rótulos e contexto visíveis, não como cartões isolados. A linha dourada continua restrita a etapas reais de jornada. Âmbar distingue vencimento hoje e ausência de responsável; vermelho distingue atraso/alta prioridade. A navegação usa destaque discreto de seleção, sem depender apenas da cor (estado ativo existente e `aria-current`). A composição se adapta à largura útil do painel, inclusive com menu recolhido. Sem mudança de dados, permissões, navegação funcional ou CSS da área do membro.

Aplicação de Unslop, por Damir Sokolovsky (@heydamir), CC BY 4.0; subordinada ao Design System do Salmo23.
