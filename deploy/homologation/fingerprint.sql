-- Impressão digital SOMENTE LEITURA do conteúdo da homologação: uma linha "tabela|linhas|md5" por tabela.
-- Serve para provar que uma atualização incremental, um backup ou uma restauração não alteraram dados.
-- Exclui só hml_ops.state (cresce de propósito a cada migration; é conferida à parte). Em public.communication_automations
-- ignora as duas colunas que a PX 06 acrescenta (archived_at, removal_kind): o restante da linha precisa continuar idêntico.
with t as (
  select n.nspname, c.relname
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and n.nspname in ('public', 'koinon_private', 'koinon_whatsapp', 'auth', 'hml_ops')
    and not (n.nspname = 'hml_ops' and c.relname = 'state')
)
select t.nspname || '.' || t.relname || '|' ||
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', t.nspname, t.relname), false, true, '')))[1]::text || '|' ||
  (xpath('/row/h/text()', query_to_xml(format(
      'select md5(coalesce(string_agg(j, %L order by j), %L)) as h from (select (%s)::text as j from %I.%I x) q',
      '|', '',
      case when t.nspname = 'public' and t.relname = 'communication_automations'
           then 'to_jsonb(x) - ''archived_at'' - ''removal_kind''' else 'to_jsonb(x)' end,
      t.nspname, t.relname), false, true, '')))[1]::text
from t order by 1;
