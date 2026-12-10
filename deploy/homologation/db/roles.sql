-- Senhas dos papéis internos do Supabase = a senha do banco de homologação (padrão do Compose oficial de self-hosting).
-- Só altera os papéis que EXISTEM nesta imagem (a imagem 17.11.0.018 não traz supabase_functions_admin; o CI de 1ª execução provou isso):
-- authenticator (PostgREST) e supabase_auth_admin (GoTrue) são obrigatórios e a etapa db-up os confere um a um.
\set pgpass `echo "$POSTGRES_PASSWORD"`

select format('alter user %I with password %L', rolname, :'pgpass')
from pg_roles
where rolname in ('authenticator', 'supabase_auth_admin', 'supabase_storage_admin', 'supabase_functions_admin')
\gexec
