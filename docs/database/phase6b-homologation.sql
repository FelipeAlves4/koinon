-- Execute in an isolated local Supabase database after both migrations. Requires a database owner.
begin;
create temporary table koinon_test_ids(manager uuid,other_manager uuid,admin uuid,target uuid,org_a uuid,org_b uuid,org_suspended uuid,org_pending uuid) on commit drop;
insert into koinon_test_ids values(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid());
grant select on koinon_test_ids to authenticated;
insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select manager,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','manager@rls.test','not-used',now(),'{}','{}',now(),now() from koinon_test_ids union all select other_manager,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','other@rls.test','not-used',now(),'{}','{}',now(),now() from koinon_test_ids union all select admin,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','admin@rls.test','not-used',now(),'{}','{}',now(),now() from koinon_test_ids union all select target,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','target@rls.test','not-used',now(),'{}','{}',now(),now() from koinon_test_ids;
insert into public.organizations(id,name,status) select org_a,'Fixture ativa A','active' from koinon_test_ids union all select org_b,'Fixture ativa B','active' from koinon_test_ids union all select org_suspended,'Fixture suspensa','suspended' from koinon_test_ids union all select org_pending,'Fixture pendente','pending' from koinon_test_ids;
insert into public.organization_memberships(organization_id,user_id,role,active) select org_a,manager,'gestor',true from koinon_test_ids union all select org_suspended,manager,'gestor',true from koinon_test_ids union all select org_pending,manager,'gestor',true from koinon_test_ids union all select org_b,other_manager,'gestor',true from koinon_test_ids union all select org_a,target,'gestor',false from koinon_test_ids;
insert into public.platform_administrators(user_id,active) select admin,true from koinon_test_ids;
insert into public.congregations(id,organization_id,name) select gen_random_uuid(),org_a,'A' from koinon_test_ids union all select gen_random_uuid(),org_b,'B' from koinon_test_ids union all select gen_random_uuid(),org_suspended,'S' from koinon_test_ids union all select gen_random_uuid(),org_pending,'P' from koinon_test_ids;
insert into public.people(organization_id,congregation_id,name,status) select o.id,c.id,'Pessoa-'||o.name,'membro' from public.organizations o join public.congregations c on c.organization_id=o.id where o.name like 'Fixture %';
set local role authenticated;

-- A complete claims object is required by both auth.uid() and auth.jwt().
select set_config('request.jwt.claims',json_build_object('sub',manager::text,'role','authenticated','is_anonymous',false)::text,true) from koinon_test_ids;
do $$declare people_count int;membership_count int;organization_count int;begin select count(*) into people_count from public.people;if people_count<>1 then raise exception 'cross/suspended/pending people leaked: %',people_count;end if;select count(*) into membership_count from public.organization_memberships;if membership_count<>1 then raise exception 'inactive or unavailable membership leaked: %',membership_count;end if;select count(*) into organization_count from public.organizations;if organization_count<>1 then raise exception 'policy recursion or organization leak: %',organization_count;end if;end$$;

-- Active manager B cannot see organization A; inactive target sees no operational records.
select set_config('request.jwt.claims',json_build_object('sub',other_manager::text,'role','authenticated','is_anonymous',false)::text,true) from koinon_test_ids;
do $$declare n int;begin select count(*) into n from public.people;if n<>1 then raise exception 'manager B does not see exactly its own organization: %',n;end if;end$$;
select set_config('request.jwt.claims',json_build_object('sub',target::text,'role','authenticated','is_anonymous',false)::text,true) from koinon_test_ids;
do $$declare n int;begin select count(*) into n from public.people;if n<>0 then raise exception 'inactive membership leaked pastoral data';end if;end$$;

-- Global admin may read administrative structure but never pastoral rows; authorized action is audited.
select set_config('request.jwt.claims',json_build_object('sub',admin::text,'role','authenticated','is_anonymous',false)::text,true) from koinon_test_ids;
do $$declare o int;p int;begin select count(*) into o from public.organizations;if o<>4 then raise exception 'admin organization read failed: %',o;end if;select count(*) into p from public.people;if p<>0 then raise exception 'admin pastoral access leaked: %',p;end if;end$$;
select public.assign_organization_membership(org_a,other_manager,'lider',true) from koinon_test_ids;
do $$declare n int;begin select count(*) into n from public.platform_audit_log;if n<>1 then raise exception 'audit missing';end if;end$$;
do $$begin begin perform public.assign_organization_membership(org_a,admin,'gestor',true) from koinon_test_ids;raise exception 'self escalation succeeded';exception when others then if position('forbidden' in sqlerrm)=0 then raise;end if;end;end$$;
do $$begin begin insert into public.organization_memberships(organization_id,user_id,role,active) select org_a,target,'gestor',true from koinon_test_ids;raise exception 'direct write succeeded';exception when insufficient_privilege then null;end;end$$;

-- Anonymous claim is rejected even though the Postgres role remains authenticated.
select set_config('request.jwt.claims',json_build_object('sub',admin::text,'role','authenticated','is_anonymous',true)::text,true) from koinon_test_ids;
do $$begin begin perform public.assign_organization_membership(org_a,target,'gestor',true) from koinon_test_ids;raise exception 'anonymous operation succeeded';exception when others then if position('administrator required' in sqlerrm)=0 then raise;end if;end;end$$;
rollback;
do $$begin if exists(select 1 from auth.users where email like '%@rls.test') or exists(select 1 from public.organizations where name like 'Fixture %') then raise exception 'homologation fixture survived rollback';end if;end$$;
