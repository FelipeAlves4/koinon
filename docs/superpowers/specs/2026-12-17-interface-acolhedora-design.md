# Salmo23 · Interface acolhedora (design)

Data: 2026-12-17 · Status: aguardando aprovação · Tamanho: projeto, em 5 etapas

## Intenção e porquê

O gestor do Salmo23 funciona, mas passa frio e vazio: zeros gigantes, telas vazias só com texto, linguagem técnica, fundo apagado, formulários crus. O objetivo é que o usuário goste de usar o sistema, além de resolver o problema dele. Referência de sensação: o Amosh (amosh.com.br), que é acolhedor, personalizado e simples. Inspiração de padrões, sem copiar personagem, textos, ilustrações ou código.

## Quem é o usuário (proposta, a confirmar)

Pastor, líder ou secretária de igreja pequena ou média. Não é técnico, usa muito o celular, tem pouco tempo e muitas pessoas para cuidar. Abre o sistema e quer saber em 5 segundos: "o que eu faço agora?". Cada tela deve responder isso sem manual.

## Objetivos

1. Cada tela tem uma ação principal evidente e um texto que diz o que fazer.
2. Primeira impressão calorosa: saudação, versículo do dia e orientação de primeiros passos.
3. Telas vazias que convidam a agir, em vez de parecerem erro.
4. Textos humanos, sem jargão (simulação, provedor, UTC, vínculo etc.).
5. Visual coeso: fundo quente, cartões suaves, dourado como destaque, movimento discreto.
6. Menu e formulários mais simples.

## Não objetivos

- Não mudar regras de negócio, banco, autenticação, RLS, integrações ou migrações.
- Não redesenhar a landing pública (tem direção própria).
- Não criar mascote nem temas selecionáveis nesta fase.

## Anti-objetivos (seria fracasso mesmo funcionando)

- Parecer um clone do Amosh.
- Ficar bonito mas com mais passos ou mais confusão.
- Perder acessibilidade (contraste, foco, teclado, movimento reduzido).
- Inventar dados: números e progresso sempre vêm de dados reais.

## Restrições do projeto

- `DESIGN.md` e `UX-CONTRACT.md` mandam: manter a paleta (Deep, Emerald, Mint, Ivory, Gold), Geist na interface e Fraunces só em momentos editoriais, Gold Ink para texto dourado em fundo claro, WCAG 2.2 AA como meta.
- `DESIGN.md` diz para evitar símbolos religiosos como decoração. As ilustrações usarão formas abstratas: o símbolo de dois traços da marca, folhas, caminhos.
- Mudanças pequenas e verificáveis; testes existentes (incluindo `user-copy.test.ts`) são atualizados junto com os textos.
- Não tocar em Supabase remoto, Firebase, Vercel ou VPS; não fazer deploy nem migração.
- Ao terminar cada etapa, atualizar `docs/ai/HANDOFF.md`.

## Abordagens consideradas

- **A. Camada de vida (escolhida):** manter a estrutura, mudar a sensação (tokens, componentes de estado vazio, textos, painel).
- **B. Redesenho completo estilo Amosh:** parecido demais, grande demais, conflita com testes e contrato.
- **C. Só o painel:** útil para sentir a direção, mas não resolve o resto. Vira a Etapa 1 da A.

## Decisões de design (propostas minhas, o usuário pode mudar)

**Cores e fundo.** Fundo Ivory quente no lugar do cinza frio; cartões brancos com borda suave e sombra esverdeada leve; dourado só para destaques (versículo, conquistas, linhas); vermelho só para prazo vencido. Todos os pares de cor conferidos pelo contraste.

**Painel (Visão geral).** Saudação por horário com o nome; versículo do dia (o componente já existe na home do membro); cartão "Primeiros passos" calculado com dados reais (equipe convidada, primeiro visitante, primeira jornada, WhatsApp conectado) que some quando tudo estiver feito; "Quem precisa de você hoje" como foco; números só quando maiores que zero, e o resto vira frase ("Tudo em paz por aqui").

**Telas vazias.** Um componente único `EmptyState`: ilustração abstrata original, título acolhedor, uma frase de explicação e um botão de ação. Substitui os "Nenhuma X criada" de todas as telas.

**Textos.** Voz "você", frases curtas, verbo de ação. Detalhes técnicos (simulação, UTC, provedor) vão para um "Saiba mais" recolhido ou saem da tela. Exemplos: "Nenhuma jornada criada" vira "Comece pelo acolhimento de visitantes" com botão; "Acessos de membros" fica mais claro ("Convites e acessos").

**Formulários.** Seções com título e ajuda curta, campos agrupados, valores padrão sensatos, um botão principal, prévia ao lado quando fizer sentido (Avisos), datas com rótulos simples.

**Menu.** Mesmos destinos, linguagem mais clara, agrupamento por intenção (Pessoas e cuidado, Comunicar, Igreja), Congregações e Acessos sob "Igreja". Nomes definitivos a decidir na Etapa 4.

**Movimento.** Entrada suave, check animado nos primeiros passos, celebração discreta ao concluir; tudo desligado com movimento reduzido.

## Etapas

1. Fundação visual (tokens, fundo, cartões), componente `EmptyState`, e painel novo.
2. Telas vazias e textos nas telas existentes (Pessoas, Cuidado, Jornadas, Automações, Comunicação).
3. Formulários (Avisos, Congregações, Convites, Nova pessoa).
4. Menu e navegação, incluindo celular.
5. Revisão final: celular, acessibilidade, testes, capturas antes e depois.

## Verificação

`npm run typecheck`, `npm run lint`, `npm test`, verificação de contraste, capturas pela rota `/demo`, e conferência manual em largura de celular. Só se relata o que realmente rodou.

## Em aberto (a definir com o usuário durante as etapas)

- Nome final dos itens do menu.
- Estilo exato das ilustrações (traço fino, formas suaves).
- Se o versículo do dia aparece só no painel ou também em outras telas.
