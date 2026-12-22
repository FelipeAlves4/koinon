# Roteiro de homologação e publicação do módulo financeiro

Este roteiro pressupõe autorização explícita de publicação. As branches financeiras permanecem em rascunho até a revisão aprovar a cadeia #50 → #51 → #52 → #53 → #54. Não executar contra produção antes dessa autorização.

## Homologação isolada

1. Use um projeto Supabase separado, sem dados importados de igrejas. Aplique o conjunto de migrations desde a versão registrada do projeto, nesta ordem e sem pular versões.
2. Confirme `supabase migration list`/histórico do Supabase e compare com `supabase/migrations`. Confira constraints, grants, RLS e funções `SECURITY DEFINER`; execute os testes SQL financeiros e os testes integrados do workflow em dados fictícios.
3. Crie usuários, organizações e movimentações sintéticas. Valide ativação, permissões individuais, Pix publicado/alterado/retirado, acesso de membro e negação entre organizações. Guarde logs e screenshots como artefatos do Actions; não exporte `.env`, chaves ou dados nominais.
4. Homologue com gestor, administrador financeiro, tesoureiro, leitor, membro e suporte. Confira mobile, temas claro/escuro, teclado, leitores de tela e estados vazio/erro/carregamento.

## Backup e janela de publicação

1. Antes de qualquer migration, registrar versão atual da aplicação, versão do schema e estado dos checks dos commits exatos.
2. Gerar backup gerenciado do banco e confirmar que o snapshot concluiu. Se o provedor permitir, fazer também exportação lógica protegida. Verificar tamanho, timestamp, retenção e procedimento de restauração; não considerar backup iniciado como backup válido.
3. Definir janela, responsáveis, canal de acompanhamento e limiar de interrupção. Suspender gravações financeiras durante a migration se as operações não forem compatíveis com escrita simultânea.
4. Confirmar espaço, conectividade e integridade do banco; revisar SQL de migrations e plano de execução. Aplicar migrations pelo mecanismo Supabase aprovado e manter a ordem original. Não editar migrations já aplicadas.

## Verificação pós-migration e publicação

1. Confirmar que todas as migrations esperadas estão aplicadas e nenhuma está pendente ou divergente.
2. Executar checks de schema e os testes SQL de isolamento, RLS, recuperação, auditoria, permissões, precisão em centavos e projeção pública Pix.
3. Publicar o artefato da aplicação aprovado e verificar rotas de gestor e membro. Fazer smoke test com organização sintética de homologação, inclusive publicação/alteração/retirada de Pix e acesso negado entre organizações.
4. Verificar logs por erros, latência, respostas 5xx e falhas de RPC. Confirmar que não há dados financeiros internos visíveis no portal do membro.
5. Encerrar a janela somente após aprovação funcional e de segurança, com checks do SHA publicado registrados.

## Interromper publicação se

- backup não concluiu ou restauração não foi comprovada;
- migration falha, diverge do histórico, bloqueia inesperadamente ou altera objetos Evolution/infraestrutura;
- qualquer teste de RLS, autorização, isolamento, auditoria ou projeção Pix falha;
- checks do commit candidato estão pendentes/falhos ou não correspondem ao SHA candidato;
- surgem erros 5xx/RPC, dados cruzados entre organizações, exposição de contribuintes ou discrepância monetária;
- a aplicação não permite confirmar o estado de publicação do Pix ou as rotas financeiras críticas.

Ao interromper, bloquear novas gravações se necessário, preservar logs e estado do schema e comunicar o responsável. Não improvisar alteração de migration.

## Rollback e recuperação

1. Reverter a aplicação para o artefato anterior somente se ele for compatível com o schema já aplicado. Migrations financeiras são tratadas como forward-only; não remover tabelas, dados ou trilhas de auditoria com rollback destrutivo.
2. Se o schema avançado causar incompatibilidade, interromper tráfego de escrita, restaurar o snapshot validado em uma instância controlada segundo o procedimento do provedor e reconciliar apenas após avaliação dos responsáveis. Registrar o ponto temporal e o impacto potencial em gravações.
3. Corrigir com nova migration aditiva e testá-la em cópia restaurada e homologação antes de retomar publicação.
4. Após rollback, validar login, isolamento, acessos, dados financeiros e publicação Pix, e manter o incidente aberto até a reconciliação ser aprovada.
