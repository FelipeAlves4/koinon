# Prompt para o Claude Code · Interface acolhedora do Salmo23

Cole este texto no Claude Code, na raiz do repositório koinon, já na branch `feat/interface-acolhedora`.

Você vai melhorar a interface do gestor do Salmo23 (repositório koinon) para ela ser acolhedora, simples e agradável de usar. Hoje ela funciona, mas passa frio e vazio.

## Comece assim

1. Confira que está na branch `feat/interface-acolhedora` (`git branch --show-current`). Nunca trabalhe na `main`. Se estiver nela, pare e avise.
2. Siga o `CLAUDE.md` e o `AGENTS.md`: `git status -sb`, depois `docs/ai/PROJECT-STATE.md` e `docs/ai/HANDOFF.md`.
3. Leia o design aprovado: `docs/superpowers/specs/2026-12-17-interface-acolhedora-design.md`. É a fonte de verdade deste trabalho. Leia também `DESIGN.md`, `UX-CONTRACT.md` e `docs/design/voice-and-tone.md`.

## Por que

Os problemas, vistos nas telas do gestor (Visão geral, Pessoas, Cuidado Pastoral, Jornadas, Avisos, Acessos de membros, Automações, Comunicação, Congregações):

- zeros gigantes e conta com cara de vazia;
- telas vazias só com texto ("Nenhuma jornada criada");
- textos técnicos demais ("simulação", "provedor simulado", "salvas em UTC", "a conta não é vinculada automaticamente a Pessoas");
- fundo cinza apagado, cartões todos iguais, dourado quase ausente;
- formulários crus (Avisos, Congregações);
- sem personalidade nem movimento.

Referência de sensação: o Amosh (amosh.com.br) é acolhedor, personalizado ("Olá, Renata!") e simples. Inspire-se nos padrões. Não copie o personagem, os textos, as ilustrações nem o código deles. O Salmo23 deve ter identidade própria.

## Quem é o usuário

Pastor, líder ou secretária de igreja pequena ou média. Não é técnico, usa muito o celular, tem pouco tempo. Abre o sistema querendo saber em 5 segundos: "o que eu faço agora?". Cada tela deve ter uma ação principal evidente e um texto que diga o que fazer, sem manual. Simples vence bonito: nada que adicione passos ou confusão.

## Regras que não podem ser quebradas

- Não mudar regras de negócio, banco, autenticação, RLS, integrações, migrações nem feature flags.
- Não tocar em Supabase remoto, Firebase, Vercel ou VPS. Sem deploy, sem merge, sem push, a menos que eu peça exatamente isso.
- Nunca ler nem imprimir valores de `.env*`.
- Manter a paleta (Deep `#102D29`, Emerald `#258C78`, Mint `#8DDAB9`, Ivory `#F5F3EB`, Gold `#C9A76A`), Geist na interface e Fraunces só em momentos editoriais. Texto dourado sobre fundo claro usa Gold Ink `#7A5F28`.
- Sem símbolos religiosos como decoração (o `DESIGN.md` proíbe). Ilustrações abstratas e originais: os dois traços da marca, folhas, caminhos.
- Acessibilidade WCAG 2.2 AA como meta: contraste 4,5:1 para texto, foco visível, teclado, estado nunca só por cor, `prefers-reduced-motion` respeitado.
- Nunca inventar dados. Números, progresso e conquistas vêm de dados reais.
- Mudanças pequenas e verificáveis. Reaproveitar os componentes e os tokens existentes (`design-system.css`, `--k-*`). Não criar um segundo sistema.
- Atualizar os testes existentes junto com os textos (`user-copy.test.ts` e outros). Não apagar teste para passar.
- Não alterar a landing pública (`landing.css`, `.l23`).

## Decisões de design (propostas, já combinadas)

- Cores e fundo: fundo Ivory quente no lugar do cinza frio; cartões brancos com borda suave e sombra esverdeada leve; dourado só para destaques (versículo, conquistas, linhas); vermelho só para prazo vencido.
- Painel (Visão geral): saudação por horário com o nome; versículo do dia (reaproveite `daily-scripture-card`); cartão "Primeiros passos" calculado com dados reais (equipe convidada, primeiro visitante, primeira jornada, WhatsApp conectado), que some quando tudo estiver feito; "Quem precisa de você hoje" como foco; números só quando maiores que zero, o resto vira frase ("Tudo em paz por aqui").
- Telas vazias: um componente único `EmptyState` (ilustração abstrata original, título acolhedor, uma frase, um botão de ação) para substituir todos os "Nenhuma X criada".
- Textos: voz "você", frases curtas, verbo de ação. Detalhes técnicos vão para um "Saiba mais" recolhido ou saem da tela. Ex.: "Acessos de membros" fica "Convites e acessos".
- Formulários: seções com título e ajuda curta, campos agrupados, valores padrão sensatos, um botão principal, prévia ao lado quando fizer sentido (Avisos).
- Menu: mesmos destinos, linguagem mais clara, agrupado por intenção (Pessoas e cuidado, Comunicar, Igreja). Nomes finais a decidir comigo na Etapa 4.
- Movimento: entrada suave, check animado nos primeiros passos, celebração discreta ao concluir, tudo desligado com movimento reduzido.

## Etapas (faça UMA por vez e pare para eu revisar)

1. Fundação visual e painel: tokens de fundo e cartão, componente `EmptyState`, ilustrações abstratas, painel novo (saudação, versículo, primeiros passos, foco do dia).
2. Telas vazias e textos: Pessoas, Cuidado Pastoral, Jornadas, Automações, Comunicação.
3. Formulários: Avisos, Congregações, Convites, Nova pessoa.
4. Menu e navegação, incluindo celular. Pergunte-me os nomes antes de renomear.
5. Revisão final: celular, acessibilidade, testes, capturas antes e depois.

Agora execute somente a Etapa 1. Se algo no código contradisser este plano ou o design aprovado, pare e me pergunte em vez de decidir sozinho.

## Como verificar

Rode o mínimo relevante e relate apenas o que realmente rodou: `npm run typecheck`, `npm run lint`, `npm test -- <arquivo>`, e `git diff --check`. Confira contraste dos pares de cor novos. Se conseguir subir a rota `/demo` ou `/visual-test`, tire capturas antes e depois; se não conseguir, diga.

## Como entregar

- Commits pequenos na branch `feat/interface-acolhedora`, mensagens claras, só dos arquivos que você mudou.
- Atualize `docs/ai/HANDOFF.md` no mesmo commit (skill `agent-handoff`).
- No fim, me diga em poucas linhas: o que mudou, o que foi verificado, o que ficou pendente e qual é a próxima etapa.
