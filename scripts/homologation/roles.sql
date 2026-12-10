-- AUD-02 · papel de banco SEM superusuário e SEM bypass de RLS, usado só pelo Flask (Central de Comunicação).
-- Espelha o passo "koinon_center_e2e" do CI. Variável psql: center_password. Banco descartável local.
\set ON_ERROR_STOP on
create role koinon_center_local login nosuperuser nobypassrls password :'center_password';
grant koinon_whatsapp_gateway to koinon_center_local;
