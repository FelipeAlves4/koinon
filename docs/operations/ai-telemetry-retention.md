# Retenção da telemetria de IA

`ai_usage_events.retention_until` marca cada evento para exclusão após 180 dias. A migration cria um índice nessa coluna e `koinon_private.prune_ai_usage()`, que apaga eventos vencidos e retorna a contagem. A função não concede execução a `anon` ou `authenticated`; execute somente com uma conta de manutenção PostgreSQL autorizada, fora do navegador e do Flask.

## Agendamento operacional

No ambiente isolado de homologação, execute diariamente com um agendador local ou `pg_cron` administrado pelo operador:

```sql
select koinon_private.prune_ai_usage();
```

Use a função somente no banco pretendido, com credenciais obtidas do gerenciador de segredos, TLS e logs que registrem horário, contagem e resultado sem conteúdo de eventos. Configure alerta em caso de falha e monitore `count(*)` de linhas com `retention_until < now()`. Não habilite um agendamento em produção nesta fase.

O job `isolated-sql` insere um evento vencido e verifica que apenas ele é removido. Antes de implantação, o operador deve definir a janela de execução, a conta mínima de manutenção, monitoramento e plano de restauração a partir de backup.
