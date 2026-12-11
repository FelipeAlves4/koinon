-- Disposable Auth database only. Every fixture write rolls back.
begin;
select set_config('me03.manager',:'manager_a',false);
select set_config('me03.member_a',:'member_a',false);
select set_config('me03.member_b',:'member_b',false);
select set_config('me03.platform_admin',:'platform_admin',false);
create function pg_temp.become(p_name text) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object('sub',current_setting('me03.'||p_name),
  'role','authenticated','iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true)
$$;
create function pg_temp.ensure(p_ok boolean,p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'ME03: %',p_message; end if; end$$;
create function pg_temp.denied(p_sql text) returns void language plpgsql as $$
begin begin execute p_sql; exception when others then return; end;
 raise exception 'ME03: unexpectedly allowed %',p_sql; end$$;
grant execute on all functions in schema pg_temp to authenticated,anon;
create temp table me03_values(key text primary key,value uuid);
grant select,insert,update on me03_values to authenticated;

insert into public.congregations(id,organization_id,name,active)
 values('31111111-1111-4111-8111-111111111112','11111111-1111-4111-8111-111111111111','Alfa Norte',true);
insert into public.people(id,organization_id,congregation_id,name,status)
 values('41111111-1111-4111-8111-111111111113','11111111-1111-4111-8111-111111111111',
 '31111111-1111-4111-8111-111111111112','Membro Alfa Norte','membro');
with invites as (
 insert into public.member_invites(organization_id,slug,expires_at,created_by)
 values ('11111111-1111-4111-8111-111111111111','me03fixturealphasecure',now()+interval '1 day',current_setting('me03.manager')::uuid)
 returning id
), requests as (
 insert into public.member_access_requests(organization_id,identity_id,invite_id,requested_name,status,
 person_id,reviewed_by,reviewed_at,verification_method)
 select '11111111-1111-4111-8111-111111111111',current_setting('me03.member_a')::uuid,id,
 'Visitante Alfa Dois','approved','41111111-1111-4111-8111-111111111112',
 current_setting('me03.manager')::uuid,now(),'in_person' from invites returning id
)
insert into public.member_access(organization_id,identity_id,person_id,approved_request_id,approved_by)
 select '11111111-1111-4111-8111-111111111111',current_setting('me03.member_a')::uuid,
 '41111111-1111-4111-8111-111111111112',id,current_setting('me03.manager')::uuid from requests;
with invites as (
 insert into public.member_invites(organization_id,slug,expires_at,created_by)
 values ('11111111-1111-4111-8111-111111111111','me03fixturenorthsecure',now()+interval '1 day',current_setting('me03.manager')::uuid)
 returning id
), requests as (
 insert into public.member_access_requests(organization_id,identity_id,invite_id,requested_name,status,
 person_id,reviewed_by,reviewed_at,verification_method)
 select '11111111-1111-4111-8111-111111111111',current_setting('me03.member_b')::uuid,id,
 'Membro Alfa Norte','approved','41111111-1111-4111-8111-111111111113',
 current_setting('me03.manager')::uuid,now(),'in_person' from invites returning id
)
insert into public.member_access(organization_id,identity_id,person_id,approved_request_id,approved_by)
 select '11111111-1111-4111-8111-111111111111',current_setting('me03.member_b')::uuid,
 '41111111-1111-4111-8111-111111111113',id,current_setting('me03.manager')::uuid from requests;

set local role authenticated;
select pg_temp.become('manager');
insert into me03_values values('announcement',public.save_community_announcement(
 '11111111-1111-4111-8111-111111111111',null,'Aviso sintético','Conteúdo sintético seguro.',
 'congregations',array['31111111-1111-4111-8111-111111111111']::uuid[],null,null,true));
select pg_temp.ensure((select count(*)=0 from public.community_notification_events),'draft has no event');
select pg_temp.ensure((select count(*)=1 from public.community_announcement_audit where action='created'),'create audit');
select pg_temp.denied('insert into public.community_announcements(organization_id,title,body,audience,created_by,updated_by)
 values(''11111111-1111-4111-8111-111111111111'',''Proibido'',''Conteúdo proibido'',''all'',
 current_setting(''me03.manager'')::uuid,current_setting(''me03.manager'')::uuid)');
select pg_temp.ensure(public.publish_community_announcement('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='announcement'))='published','published');
select pg_temp.ensure(public.publish_community_announcement('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='announcement'))='published','idempotent publish');
select pg_temp.ensure((select count(*)=1 from public.community_notification_events),'one event');
insert into me03_values select 'notification',id from public.community_notification_events
 where announcement_id=(select value from me03_values where key='announcement');
select pg_temp.ensure((select count(*)=1 from public.community_announcement_audit where action='published'),'one publication audit');
select pg_temp.ensure(public.save_community_announcement('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='announcement'),'Aviso editado','Conteúdo editado e seguro.',
 'congregations',array['31111111-1111-4111-8111-111111111111']::uuid[],null,null,false)=
 (select value from me03_values where key='announcement'),'edit published');
select pg_temp.ensure((select count(*)=1 from public.community_announcement_audit where action='unfeatured'),'featured audit');
select pg_temp.denied('select public.save_community_announcement(''11111111-1111-4111-8111-111111111111'',
 (select value from me03_values where key=''announcement''),''Aviso distante'',''Conteúdo distante seguro.'',
 ''all'',''{}''::uuid[],now()+interval ''31 days'',null,false)');
select pg_temp.ensure((select public.community_announcement_read_count('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='announcement')))=0,'initial read count');
select pg_temp.become('member_a');
select pg_temp.ensure((select count(*)=1 from public.community_announcements),'audience member reads');
select pg_temp.ensure((select count(*)=0 from public.community_notification_events),'event metadata not directly exposed');
select pg_temp.ensure((select title='Aviso editado' from public.community_announcements),'edited content visible');
select pg_temp.ensure((select count(*)=1 from public.list_community_notifications('11111111-1111-4111-8111-111111111111')),'one notice');
select pg_temp.ensure(public.community_unread_notification_count('11111111-1111-4111-8111-111111111111')=1,'unread');
select public.mark_community_notification_read('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='notification'));
select pg_temp.ensure(public.community_unread_notification_count('11111111-1111-4111-8111-111111111111')=0,'individual notice read');
select public.mark_community_announcement_read('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='announcement'));
select public.mark_community_announcement_read('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='announcement'));
select pg_temp.ensure(public.community_unread_notification_count('11111111-1111-4111-8111-111111111111')=0,'read persisted');
select pg_temp.denied('select public.publish_community_announcement(''11111111-1111-4111-8111-111111111111'',
 (select value from me03_values where key=''announcement''))');
select pg_temp.denied('select public.mark_community_announcement_read(''22222222-2222-4222-8222-222222222222'',
 (select value from me03_values where key=''announcement''))');
select pg_temp.become('member_b');
select pg_temp.ensure((select count(*)=0 from public.community_announcements),'other congregation hidden');
select pg_temp.ensure((select count(*)=0 from public.list_community_notifications('11111111-1111-4111-8111-111111111111')),'other congregation notice hidden');
select pg_temp.denied('select public.mark_community_announcement_read(''11111111-1111-4111-8111-111111111111'',
 (select value from me03_values where key=''announcement''))');
select pg_temp.denied('select public.mark_community_notification_read(''11111111-1111-4111-8111-111111111111'',
 (select value from me03_values where key=''notification''))');
select pg_temp.become('platform_admin');
select pg_temp.ensure((select count(*)=0 from public.community_announcements),'global admin no implicit read');
select pg_temp.denied('select public.publish_community_announcement(''11111111-1111-4111-8111-111111111111'',
 (select value from me03_values where key=''announcement''))');
select pg_temp.become('manager');
select pg_temp.ensure((select public.community_announcement_read_count('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='announcement')))=1,'aggregate read count');
insert into me03_values values('all',public.save_community_announcement(
 '11111111-1111-4111-8111-111111111111',null,'Aviso geral sintético','Conteúdo geral seguro.',
 'all','{}'::uuid[],null,null,false));
select public.publish_community_announcement('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='all'));
select pg_temp.become('member_a');
select pg_temp.ensure(public.community_unread_notification_count('11111111-1111-4111-8111-111111111111')=1,'new notice unread');
select pg_temp.ensure((with first as (
 select id,created_at from public.list_community_notifications('11111111-1111-4111-8111-111111111111',null,null,1)
), second as (
 select n.id from first f cross join lateral public.list_community_notifications(
  '11111111-1111-4111-8111-111111111111',f.created_at,f.id,1) n
) select count(*)=1 from second),'keyset second page');
select public.mark_all_community_notifications_read('11111111-1111-4111-8111-111111111111');
select pg_temp.ensure(public.community_unread_notification_count('11111111-1111-4111-8111-111111111111')=0,'mark all persists');
select pg_temp.become('manager');
insert into me03_values values('future',public.save_community_announcement(
 '11111111-1111-4111-8111-111111111111',null,'Aviso futuro sintético','Conteúdo futuro seguro.',
 'all','{}'::uuid[],now()+interval '1 day',null,false));
select public.publish_community_announcement('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='future'));
select pg_temp.become('member_a');
select pg_temp.ensure(public.community_unread_notification_count('11111111-1111-4111-8111-111111111111')=0,'future notice not counted early');
select pg_temp.ensure((select count(*)=2 from public.list_community_notifications('11111111-1111-4111-8111-111111111111')),'future notice hidden');
select pg_temp.become('member_b');
select pg_temp.ensure((select count(*)=1 from public.community_announcements),'all audience reaches second congregation');
select pg_temp.ensure(public.community_unread_notification_count('11111111-1111-4111-8111-111111111111')=1,'other user unread unaffected');
select pg_temp.become('manager');
select pg_temp.ensure(public.archive_community_announcement('11111111-1111-4111-8111-111111111111',
 (select value from me03_values where key='announcement'))='archived','archive');
insert into me03_values values('too_future',public.save_community_announcement(
 '11111111-1111-4111-8111-111111111111',null,'Aviso distante sintético','Conteúdo distante seguro.',
 'all','{}'::uuid[],now()+interval '31 days',null,false));
select pg_temp.denied('select public.publish_community_announcement(''11111111-1111-4111-8111-111111111111'',
 (select value from me03_values where key=''too_future''))');
select pg_temp.become('member_a');
select pg_temp.ensure((select count(*)=1 from public.community_announcements),'archive hidden');
select pg_temp.ensure((select count(*)=1 from public.list_community_notifications('11111111-1111-4111-8111-111111111111') where not available),'archived tombstone');
reset role;
update public.member_access set revoked_at=now(),revoked_by=current_setting('me03.manager')::uuid
 where identity_id=current_setting('me03.member_a')::uuid and organization_id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
select pg_temp.become('member_a');
select pg_temp.denied('select * from public.list_community_notifications(''11111111-1111-4111-8111-111111111111'')');
select pg_temp.denied('select public.mark_all_community_notifications_read(''11111111-1111-4111-8111-111111111111'')');
reset role;
set local role anon;
select pg_temp.denied('select * from public.community_announcements');
select pg_temp.denied('select * from public.list_community_notifications(''11111111-1111-4111-8111-111111111111'')');
rollback;
