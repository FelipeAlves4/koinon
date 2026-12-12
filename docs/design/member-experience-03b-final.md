# ME 03B · identidade e experiência final

**Branch:** `feature/member-experience-01`. **Base aprovada:** checkpoint `35a5497`. Esta entrega é visual e de interação; a identidade, as políticas RLS, as RPCs e as migrations da ME 01–03 permanecem como estavam. Sem deploy ou merge.

## Decisões aplicadas

- A marca aprovada do Bom Pastor substitui o antigo símbolo de infinito no componente compartilhado `Brand`. Os três PNGs originais ficam em `public/brand/salmo23/`, sem vetorização ou mudança de proporção. O nome é composto ao lado do símbolo para cabeçalhos compactos. A cor do nome acompanha a superfície clara ou escura; o desenho do símbolo permanece original. `src/app/icon.png` e `src/app/apple-icon.png` usam a arte aprovada; o navegador reduz as imagens para a dimensão do ícone. A versão transparente e a versão com fundo verde ficam disponíveis para futuras aplicações da marca.
- Shell e Home usam os mesmos componentes nas rotas reais e na prévia sintética. O cabeçalho mostra a igreja ativa, iniciais quando não há logo e contador real de notificações. A Home mostra apenas conteúdo e destinos existentes, com comunicado em destaque quando há dados.
- Avisos e detalhe, notificações e perfil foram extraídos para componentes de apresentação compartilhados. A origem dos dados, as ações e as regras de acesso das rotas autenticadas não foram trocadas pela fixture. Avisos distinguem destacado, novo e lido; notificações mantêm grupos por período e ações reais; perfil usa iniciais e seções de conta, comunidade e ajuda.
- O gestor usa os campos e a prévia de aviso compartilhados com a fixture. Datas digitadas como horário de Brasília são convertidas para UTC na ação existente e continuam armazenadas em UTC. A publicação e o arquivo pedem confirmação em diálogo acessível.
- O tour da ME 02 mantém seus quatro alvos, estado persistido e versão 1. Recebeu marca, barra de progresso e apresentação mais curta; o controle de reinício permanece no perfil. Não há segundo sistema de onboarding.
- O splash usa CSS e símbolo local, dura cerca de 850 ms, não segura a renderização ou o acesso, não reaparece a cada rota e é ignorado quando `prefers-reduced-motion: reduce` está ativo. A prévia permite reproduzi-lo. Os skeletons de Home, Avisos, detalhe, notificações e perfil representam suas estruturas reais em `loading.tsx`, sem atraso artificial; o shimmer para em movimento reduzido. Estados de erro e vazio continuam independentes.
- Movimento restrito a opacidade e transform, com feedback curto de toque, foco visível e transições de 150–250 ms. Sem dependências de animação, vídeos ou conteúdo inventado.

## Inventário de marca e integração

| Superfície | Estado nesta branch |
| --- | --- |
| Área do Membro, tour, splash | Nova marca aplicada nos componentes reais. |
| Login e recuperação, página pública, demonstração, sidebar do gestor, plataforma e convite | Usam `Brand` compartilhado; recebem a nova marca sem editar os fluxos de acesso. |
| Cadastro dentro do convite | Usa a mesma tela com `Brand`. |
| Eventuais telas comerciais novas | Conferir no merge se usam `Brand`; substituir referências isoladas ao infinito pelo componente ou pelo asset correto. |

Na integração com a branch comercial, preservar o contrato único de autenticação da ME 01. Comparar os arquivos concorrentes antes de mesclar, inclusive os prefixos de migrations `20261217120000` e `20261219120000`; não renomear migrations já aplicadas. Reconciliar `Brand`, ícones, `layout.tsx` e estilos em vez de copiar uma segunda implementação de identidade. Nenhum arquivo da branch comercial foi alterado aqui.

## Evidência e limites

Prévia local, somente em desenvolvimento e com dados sintéticos: `/visual-test/member-experience-03?view=home`. O parâmetro `view` aceita `announcements`, `detail`, `notifications`, `profile`, `manager`, `manager-preview`, `tour`, `splash`, `skeleton-home`, `skeleton-announcements`, `skeleton-detail`, `skeleton-notifications` e `skeleton-profile`. A prévia reutiliza os componentes das rotas autenticadas, sem persistir dados ou executar ações de produção.

Capturas finais: `docs/evidence/member-experience-03b/final/`. Chromium local em 320, 390, 768 e 1440 px: 36 combinações de nove telas sem overflow horizontal nem erro de página. Capturas revisadas em Home, Avisos, Perfil, Notificações, Tour, Splash e skeleton. Build, typecheck, ESLint direcionado e teste da conversão local↔UTC passaram (2/2). Playwright local confirmou reprodução do splash, duração reduzida e avançar/voltar/pular no tour. O comportamento autenticado anterior foi provado no CI ME 03 `48764761962`; os fluxos autenticados desta composição visual exigem novo CI. Aparelho físico, leitor de tela e teclado virtual não foram comprovados nesta rodada.

**Estado:** pronto para avaliação visual e integração controlada; publicação comercial ainda depende da decisão de titularidade/menores, limites operacionais do Auth, integração com a branch comercial e validação em dispositivo real registradas no handoff da ME 01–03.
