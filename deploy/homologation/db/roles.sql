-- Senhas dos papéis internos que ESTA pilha usa (Auth e PostgREST) = a senha do banco de homologação.
-- Storage e Functions não existem aqui; a imagem 17.11.0.018 também não cria supabase_functions_admin (comprovado no CI).
\set pgpass `echo "$POSTGRES_PASSWORD"`

ALTER USER authenticator WITH PASSWORD :'pgpass';
ALTER USER supabase_auth_admin WITH PASSWORD :'pgpass';
