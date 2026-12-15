-- Disposable Auth database only. Synthetic scripture and member records roll back.
begin;
select set_config('scripture.manager',:'manager_a',false);
select set_config('scripture.member_a',:'member_a',false);
select set_config('scripture.member_b',:'member_b',false);
create function pg_temp.become_scripture(p_name text) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object('sub',current_setting('scripture.'||p_name),
  'role','authenticated','iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true)
$$;
create function pg_temp.ensure_scripture(p_ok boolean,p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'scripture: %',p_message; end if; end$$;
create function pg_temp.denied_scripture(p_sql text) returns void language plpgsql as $$
begin begin execute p_sql; exception when others then return; end;
 raise exception 'scripture: unexpectedly allowed %',p_sql; end$$;
grant execute on all functions in schema pg_temp to authenticated,anon;

insert into public.congregations(id,organization_id,name,active) values
 ('31111111-1111-4111-8111-111111111114','11111111-1111-4111-8111-111111111111','Escritura sintética',true);
insert into public.people(id,organization_id,congregation_id,name,status) values
 ('41111111-1111-4111-8111-111111111114','11111111-1111-4111-8111-111111111111','31111111-1111-4111-8111-111111111114','Membro sintético A','membro'),
 ('41111111-1111-4111-8111-111111111115','11111111-1111-4111-8111-111111111111','31111111-1111-4111-8111-111111111114','Membro sintético B','membro');
with invites as (
 insert into public.member_invites(organization_id,slug,expires_at,created_by) values
 ('11111111-1111-4111-8111-111111111111','aaaaaaaaaaaaaaaaaaaaaa',now()+interval '1 day',current_setting('scripture.manager')::uuid),
 ('11111111-1111-4111-8111-111111111111','bbbbbbbbbbbbbbbbbbbbbb',now()+interval '1 day',current_setting('scripture.manager')::uuid) returning id,slug
), requests as (
 insert into public.member_access_requests(organization_id,identity_id,invite_id,requested_name,status,person_id,reviewed_by,reviewed_at,verification_method)
 select '11111111-1111-4111-8111-111111111111',case when slug like 'a%' then current_setting('scripture.member_a')::uuid else current_setting('scripture.member_b')::uuid end,
 id,case when slug like 'a%' then 'Membro sintético A' else 'Membro sintético B' end,'approved',
 case when slug like 'a%' then '41111111-1111-4111-8111-111111111114'::uuid else '41111111-1111-4111-8111-111111111115'::uuid end,
 current_setting('scripture.manager')::uuid,now(),'in_person' from invites returning id,identity_id,person_id
)
insert into public.member_access(organization_id,identity_id,person_id,approved_request_id,approved_by)
select '11111111-1111-4111-8111-111111111111',identity_id,person_id,id,current_setting('scripture.manager')::uuid from requests;

insert into public.scripture_translations(code,display_name,language_code,publisher,source_url,source_revision,source_sha256,license_name,license_version,license_url,license_record_id,license_document_sha256,attribution_text,attribution_url,attribution_required,share_alike_required,license_perpetual,commercial_use_allowed,storage_allowed,display_allowed,clipboard_copy_allowed,external_sharing_allowed,license_verified_at,license_expires_at,active)
 values('testfixture','Fixture sintética','pt','Teste','https://example.invalid/synthetic-source','test-fixture-v1',repeat('b',64),'Conteúdo sintético de teste','1.0','https://example.invalid/synthetic-license','synthetic-test-only',repeat('a',64),'Atribuição sintética','https://example.invalid/synthetic-source',true,false,false,true,true,true,true,true,now(),now()+interval '1 year',true);
insert into public.scripture_books(id,name,abbreviation,testament,sort_order) values(66,'Livro Sintético','ls','new',66);
insert into public.scripture_chapters(book_id,chapter_number) values(66,1);
insert into public.scripture_verses(translation_code,book_id,chapter_number,verse_number,text)
 values('testfixture',66,1,1,'Este texto é sintético e existe apenas neste teste.');

set local role authenticated;
select pg_temp.become_scripture('member_a');
select pg_temp.ensure_scripture((select count(*)=1 from public.scripture_verses where translation_code='testfixture'),'approved fixture is readable');
insert into public.member_scripture_favorites(organization_id,identity_id,translation_code,book_id,chapter_number,verse_number)
 values('11111111-1111-4111-8111-111111111111',current_setting('scripture.member_a')::uuid,'testfixture',66,1,1);
select pg_temp.ensure_scripture((select count(*)=1 from public.member_scripture_favorites),'member A sees own favorite');

select pg_temp.become_scripture('member_b');
select pg_temp.ensure_scripture((select count(*)=0 from public.member_scripture_favorites),'member B cannot see member A favorite');
delete from public.member_scripture_favorites where identity_id=current_setting('scripture.member_a')::uuid;
select pg_temp.ensure_scripture((select count(*)=0 from public.member_scripture_favorites),'member B cannot delete member A favorite');
insert into public.member_scripture_favorites(organization_id,identity_id,translation_code,book_id,chapter_number,verse_number)
 values('11111111-1111-4111-8111-111111111111',current_setting('scripture.member_b')::uuid,'testfixture',66,1,1);
select pg_temp.ensure_scripture((select count(*)=1 from public.member_scripture_favorites),'member B can save own favorite');
select public.set_member_scripture_favorite('11111111-1111-4111-8111-111111111111'::uuid,'testfixture',66::smallint,1::smallint,1::smallint,false);
select pg_temp.ensure_scripture((select count(*)=0 from public.member_scripture_favorites),'member B can remove own favorite');
select public.set_member_scripture_favorite('11111111-1111-4111-8111-111111111111'::uuid,'testfixture',66::smallint,1::smallint,1::smallint,true);
select pg_temp.denied_scripture('select public.set_member_scripture_favorite(''22222222-2222-4222-8222-222222222222''::uuid,''testfixture'',66::smallint,1::smallint,1::smallint,true)');
select pg_temp.denied_scripture('insert into public.member_scripture_favorites(organization_id,identity_id,translation_code,book_id,chapter_number,verse_number) values(''22222222-2222-4222-8222-222222222222'',current_setting(''scripture.member_b'')::uuid,''testfixture'',66,1,1)');

reset role;
update public.scripture_translations set active=false where code='testfixture';
set local role authenticated;
select pg_temp.become_scripture('member_a');
select pg_temp.ensure_scripture((select count(*)=0 from public.scripture_verses where translation_code='testfixture'),'unapproved translation is hidden');
select pg_temp.ensure_scripture((select count(*)=0 from public.scripture_books),'catalog requires an active licensed translation');
rollback;
