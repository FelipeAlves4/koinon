-- Executable only in an isolated local Supabase database with both migrations applied.
-- It rolls back all fixtures. Run with psql or `supabase db query --file` as database owner.
begin;
create temporary table koinon_test_ids(manager uuid,other_manager uuid,admin uuid,target uuid,org_a uuid,org_b uuid) on commit drop;
insert into koinon_test_ids values(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid());
insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select manager,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','manager@rls.test','not-used',now(),'{}','{}',now(),now() from koinon_test_ids union all
select other_manager,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','other@rls.test','not-used',now(),'{}','{}',now(),now() from koinon_test_ids union all
select admin,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','admin@rls.test','not-used',now(),'{}','{}',now(),now() from koinon_test_ids union all
select target,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','target@rls.test','not-used',now(),'{}','{}',now(),now() from koinon_test_ids;
insert into public.organizations(id,name,status) select org_a,'Fixture ativa','active' from koinon_test_ids union all select org_b,'Fixture suspensa','suspended' from koinon_test_ids;
insert into public.organization_memberships(organization_id,user_id,role,active) select org_a,manager,'gestor',true from koinon_test_ids union all select org_b,manager,'gestor',true from koinon_test_ids union all select org_a,other_manager,'gestor',false from koinon_test_ids;
insert into public.platform_administrators(user_id,active) select admin,true from koinon_test_ids union all select other_manager,true from koinon_test_ids;
insert into public.congregations(id,organization_id,name) select gen_random_uuid(),org_a,'Sede' from koinon_test_ids;
insert into public.people(organization_id,congregation_id,name,status) select t.org_a,c.id,'Pessoa pastoral','membro' from koinon_test_ids t cross join public.congregations c where c.organization_id=t.org_a;
set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.is_anonymous','false',true);

-- Manager: own active organization works; suspended and inactive/cross-org memberships do not.
select set_config('request.jwt.claim.sub',manager::text,true) from koinon_test_ids;
do $$declare n int;begin select count(*) into n from public.people;if n<>1 then raise exception 'manager own organization failed: %',n;end if;select count(*) into n from public.organization_memberships;if n<>1 then raise exception 'suspended membership was visible: %',n;end if;end$$;

-- Recursion evidence: each policy calls private helpers, and this select completes without stack overflow.
do $$declare n int;begin select count(*) into n from public.organizations;if n<>1 then raise exception 'organization policy failed or leaked: %',n;end if;end$$;

-- Inactive member gets no operational rows.
select set_config('request.jwt.claim.sub',other_manager::text,true) from koinon_test_ids;
do $$declare n int;begin select count(*) into n from public.people;if n<>0 then raise exception 'inactive membership leaked people';end if;end$$;

-- Global admin reads administrative data only, never pastoral data.
select set_config('request.jwt.claim.sub',admin::text,true) from koinon_test_ids;
do $$declare n int;begin select count(*) into n from public.organizations;if n<>2 then raise exception 'admin organization read failed';end if;select count(*) into n from public.people;if n<>0 then raise exception 'admin pastoral access leaked';end if;end$$;
select public.assign_organization_membership(org_a,target,'lider',true) from koinon_test_ids;
do $$declare n int;begin select count(*) into n from public.platform_audit_log;if n<>1 then raise exception 'audit missing';end if;end$$;
do $$begin begin perform public.assign_organization_membership(org_a,admin,'gestor',true) from koinon_test_ids;raise exception 'self escalation unexpectedly succeeded';exception when others then if position('forbidden' in sqlerrm)=0 then raise;end if;end;end$$;
do $$begin begin perform public.assign_organization_membership(org_a,other_manager,'gestor',true) from koinon_test_ids;raise exception 'administrator-to-administrator escalation unexpectedly succeeded';exception when others then if position('administrator target forbidden' in sqlerrm)=0 then raise;end if;end;end$$;
do $$begin begin insert into public.organization_memberships(organization_id,user_id,role,active) select org_a,target,'gestor',true from koinon_test_ids;raise exception 'direct membership write unexpectedly succeeded';exception when insufficient_privilege then null;end;end$$;

-- Anonymous JWT cannot invoke controlled administrative operation.
select set_config('request.jwt.claim.is_anonymous','true',true);
do $$begin begin perform public.assign_organization_membership(org_a,target,'gestor',true) from koinon_test_ids;raise exception 'anonymous assignment unexpectedly succeeded';exception when others then if position('administrator required' in sqlerrm)=0 then raise;end if;end;end$$;
rollback;
