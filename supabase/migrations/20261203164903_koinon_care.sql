-- Koinon Care: operational relationship journeys. This migration is intentionally
-- local-only until it is reviewed and applied through the established release flow.
alter table public.journeys add column if not exists started_at timestamptz not null default now();
alter table public.journeys add column if not exists updated_at timestamptz not null default now();
alter table public.journeys add column if not exists last_interaction_at timestamptz;
alter table public.journeys add column if not exists created_by uuid references auth.users(id);
alter table public.journeys add constraint journeys_organization_id_id_key unique(organization_id,id);
alter table public.visits add column if not exists congregation_id uuid;
alter table public.visits add column if not exists registered_by uuid references auth.users(id);
alter table public.visits add column if not exists notes text;
alter table public.visits add constraint visits_congregation_tenant_fk foreign key (organization_id, congregation_id) references public.congregations(organization_id,id);
alter table public.visits add constraint visits_notes_length check(notes is null or char_length(trim(notes)) <= 1000);

create table public.care_tasks (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 person_id uuid not null,
 journey_id uuid,
 assigned_user_id uuid,
 created_by uuid not null references auth.users(id),
 title text not null check(char_length(trim(title)) between 1 and 180),
 priority text not null default 'media' check(priority in ('baixa','media','alta')),
 status text not null default 'pendente' check(status in ('pendente','concluida','cancelada')),
 due_date date,
 completed_at timestamptz,
 cancelled_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,id),
 foreign key(organization_id,person_id) references public.people(organization_id,id),
 foreign key(organization_id,journey_id) references public.journeys(organization_id,id),
 foreign key(organization_id,assigned_user_id) references public.organization_memberships(organization_id,user_id)
);
create table public.care_journey_history (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 journey_id uuid not null,
 person_id uuid not null,
 actor_user_id uuid not null references auth.users(id),
 action text not null check(action in ('journey_started','stage_changed','responsible_changed','due_date_changed')),
 from_stage text check(from_stage is null or from_stage in ('primeira-visita','contato-pendente','contato-realizado','integracao','discipulado','integrado')),
 to_stage text check(to_stage is null or to_stage in ('primeira-visita','contato-pendente','contato-realizado','integracao','discipulado','integrado')),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 foreign key(organization_id,journey_id) references public.journeys(organization_id,id),
 foreign key(organization_id,person_id) references public.people(organization_id,id)
);
create table public.care_task_history (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 task_id uuid not null,
 actor_user_id uuid not null references auth.users(id),
 action text not null check(action in ('task_created','task_updated','task_rescheduled','task_completed','task_cancelled')),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 foreign key(organization_id,task_id) references public.care_tasks(organization_id,id)
);

create index care_tasks_queue_idx on public.care_tasks(organization_id,status,due_date);
create index care_tasks_person_idx on public.care_tasks(organization_id,person_id,created_at desc);
create index care_journey_history_idx on public.care_journey_history(organization_id,journey_id,created_at desc);
create index care_visit_history_idx on public.visits(organization_id,person_id,visited_at desc);

alter table public.care_tasks enable row level security;
alter table public.care_journey_history enable row level security;
alter table public.care_task_history enable row level security;
revoke all on public.care_tasks,public.care_journey_history,public.care_task_history from public,anon,authenticated;
grant select on public.care_tasks,public.care_journey_history,public.care_task_history to authenticated;
create policy care_task_manager_read on public.care_tasks for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create policy care_journey_history_manager_read on public.care_journey_history for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create policy care_task_history_manager_read on public.care_task_history for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));

create or replace function koinon_private.assert_care_person(p_organization_id uuid,p_person_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 if p_person_id is null or not exists(select 1 from public.people p where p.id=p_person_id and p.organization_id=p_organization_id and p.status<>'arquivado') then
   raise exception 'active person required';
 end if;
end$$;
create or replace function koinon_private.assert_care_assignee(p_organization_id uuid,p_user_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_user_id is not null and not exists(select 1 from public.organization_memberships m where m.organization_id=p_organization_id and m.user_id=p_user_id and m.active) then
   raise exception 'active organization assignee required';
 end if;
end$$;
create or replace function koinon_private.start_care_journey(p_person_id uuid,p_organization_id uuid,p_assigned_user_id uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_journey_id uuid; v_assignee uuid;
begin
 perform koinon_private.assert_care_person(p_organization_id,p_person_id);
 v_assignee:=coalesce(p_assigned_user_id,auth.uid()); perform koinon_private.assert_care_assignee(p_organization_id,v_assignee);
 select id into v_journey_id from public.journeys where organization_id=p_organization_id and person_id=p_person_id for update;
 if v_journey_id is not null then return v_journey_id; end if;
 insert into public.journeys(organization_id,person_id,assigned_user_id,stage,started_at,updated_at,created_by)
 values(p_organization_id,p_person_id,v_assignee,'primeira-visita',now(),now(),auth.uid()) on conflict(organization_id,person_id) do nothing returning id into v_journey_id;
 if v_journey_id is null then select id into strict v_journey_id from public.journeys where organization_id=p_organization_id and person_id=p_person_id; return v_journey_id; end if;
 insert into public.care_journey_history(organization_id,journey_id,person_id,actor_user_id,action,to_stage)
 values(p_organization_id,v_journey_id,p_person_id,auth.uid(),'journey_started','primeira-visita');
 return v_journey_id;
end$$;
create or replace function koinon_private.move_care_journey(p_journey_id uuid,p_organization_id uuid,p_stage text,p_due_date date default null,p_assigned_user_id uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare v_old_stage text; v_person_id uuid; v_old_assignee uuid; v_old_due_date date; v_new_due_date date; v_new_assignee uuid;
begin
 if p_stage is null or p_stage not in ('primeira-visita','contato-pendente','contato-realizado','integracao','discipulado','integrado') then raise exception 'invalid care stage'; end if;
 perform koinon_private.assert_people_manager(p_organization_id);
 select j.stage,j.person_id,j.assigned_user_id,j.due_date into v_old_stage,v_person_id,v_old_assignee,v_old_due_date from public.journeys j where j.id=p_journey_id and j.organization_id=p_organization_id for update;
 if not found then raise exception 'journey not found'; end if;
 v_new_assignee:=coalesce(p_assigned_user_id,v_old_assignee,auth.uid()); perform koinon_private.assert_care_assignee(p_organization_id,v_new_assignee);
 perform koinon_private.assert_care_person(p_organization_id,v_person_id);
 v_new_due_date:=coalesce(p_due_date,v_old_due_date);
 update public.journeys set stage=p_stage,due_date=v_new_due_date,assigned_user_id=v_new_assignee,updated_at=now(),last_interaction_at=now() where id=p_journey_id and organization_id=p_organization_id;
 if v_old_stage is distinct from p_stage then insert into public.care_journey_history(organization_id,journey_id,person_id,actor_user_id,action,from_stage,to_stage) values(p_organization_id,p_journey_id,v_person_id,auth.uid(),'stage_changed',v_old_stage,p_stage); end if;
 if v_old_assignee is distinct from v_new_assignee then insert into public.care_journey_history(organization_id,journey_id,person_id,actor_user_id,action,details) values(p_organization_id,p_journey_id,v_person_id,auth.uid(),'responsible_changed',jsonb_build_object('assigned_user_id',v_new_assignee)); end if;
 if v_old_due_date is distinct from v_new_due_date then insert into public.care_journey_history(organization_id,journey_id,person_id,actor_user_id,action,details) values(p_organization_id,p_journey_id,v_person_id,auth.uid(),'due_date_changed',jsonb_build_object('due_date',v_new_due_date)); end if;
end$$;
create or replace function koinon_private.save_care_task(p_task_id uuid,p_organization_id uuid,p_person_id uuid,p_journey_id uuid,p_title text,p_priority text default 'media',p_due_date date default null,p_assigned_user_id uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_task_id uuid; v_action text; v_assignee uuid; v_old_assignee uuid;
begin
 perform koinon_private.assert_care_person(p_organization_id,p_person_id);
 if p_task_id is not null then
   select assigned_user_id into v_old_assignee from public.care_tasks where id=p_task_id and organization_id=p_organization_id and person_id=p_person_id and journey_id is not distinct from p_journey_id and status='pendente' for update;
   if not found then raise exception 'pending task not found or person/journey mismatch'; end if;
 end if;
 v_assignee:=coalesce(p_assigned_user_id,v_old_assignee,auth.uid()); perform koinon_private.assert_care_assignee(p_organization_id,v_assignee);
 if p_title is null or char_length(trim(p_title)) not between 1 and 180 or p_priority is null or p_priority not in ('baixa','media','alta') then raise exception 'invalid care task'; end if;
 if p_journey_id is not null and not exists(select 1 from public.journeys j where j.id=p_journey_id and j.organization_id=p_organization_id and j.person_id=p_person_id) then raise exception 'journey does not match person'; end if;
 if p_task_id is null then
   insert into public.care_tasks(organization_id,person_id,journey_id,title,priority,due_date,assigned_user_id,created_by) values(p_organization_id,p_person_id,p_journey_id,trim(p_title),p_priority,p_due_date,v_assignee,auth.uid()) returning id into v_task_id; v_action='task_created';
 else
   update public.care_tasks set title=trim(p_title),priority=p_priority,due_date=p_due_date,assigned_user_id=v_assignee,updated_at=now() where id=p_task_id and organization_id=p_organization_id and person_id=p_person_id and journey_id is not distinct from p_journey_id and status='pendente' returning id into v_task_id;
   if v_task_id is null then raise exception 'pending task not found'; end if; v_action='task_updated';
 end if;
 insert into public.care_task_history(organization_id,task_id,actor_user_id,action,details) values(p_organization_id,v_task_id,auth.uid(),v_action,jsonb_build_object('title',trim(p_title),'priority',p_priority,'due_date',p_due_date));
 return v_task_id;
end$$;
create or replace function koinon_private.set_care_task_status(p_task_id uuid,p_organization_id uuid,p_status text,p_due_date date default null) returns void language plpgsql security definer set search_path='' as $$
declare v_action text; v_person_id uuid; v_assignee uuid;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 if p_task_id is null or p_status is null or p_status not in ('pendente','concluida','cancelada') then raise exception 'invalid task status'; end if;
 select person_id,assigned_user_id into v_person_id,v_assignee from public.care_tasks where id=p_task_id and organization_id=p_organization_id and status='pendente' for update;
 if not found then raise exception 'pending task not found'; end if;
 -- Cancellation remains available for cleanup after archiving; other actions require an active person.
 if p_status<>'cancelada' then perform koinon_private.assert_care_person(p_organization_id,v_person_id); end if;
 if p_status='pendente' then perform koinon_private.assert_care_assignee(p_organization_id,v_assignee); end if;
 update public.care_tasks set status=p_status,due_date=case when p_status='pendente' then p_due_date else due_date end,completed_at=case when p_status='concluida' then now() else null end,cancelled_at=case when p_status='cancelada' then now() else null end,updated_at=now() where id=p_task_id and organization_id=p_organization_id and status='pendente';
 if not found then raise exception 'pending task not found'; end if;
 v_action=case p_status when 'concluida' then 'task_completed' when 'cancelada' then 'task_cancelled' else 'task_rescheduled' end;
 insert into public.care_task_history(organization_id,task_id,actor_user_id,action,details) values(p_organization_id,p_task_id,auth.uid(),v_action,jsonb_build_object('due_date',p_due_date));
end$$;
create or replace function koinon_private.record_care_visit(p_person_id uuid,p_organization_id uuid,p_congregation_id uuid,p_visited_at date,p_notes text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_visit_id uuid;
begin
 perform koinon_private.assert_care_person(p_organization_id,p_person_id);
 if p_visited_at is null or p_visited_at>current_date then raise exception 'valid visit date required'; end if;
 if p_congregation_id is null or not exists(select 1 from public.congregations c where c.id=p_congregation_id and c.organization_id=p_organization_id and c.active) then raise exception 'active congregation required'; end if;
 if p_notes is not null and char_length(trim(p_notes))>1000 then raise exception 'visit note too long'; end if;
 insert into public.visits(organization_id,person_id,congregation_id,visited_at,notes,registered_by) values(p_organization_id,p_person_id,p_congregation_id,p_visited_at,nullif(trim(p_notes),''),auth.uid()) returning id into v_visit_id;
 update public.journeys set last_interaction_at=now(),updated_at=now() where organization_id=p_organization_id and person_id=p_person_id;
 return v_visit_id;
end$$;

revoke all on function koinon_private.assert_care_person(uuid,uuid),koinon_private.assert_care_assignee(uuid,uuid),koinon_private.start_care_journey(uuid,uuid,uuid),koinon_private.move_care_journey(uuid,uuid,text,date,uuid),koinon_private.save_care_task(uuid,uuid,uuid,uuid,text,text,date,uuid),koinon_private.set_care_task_status(uuid,uuid,text,date),koinon_private.record_care_visit(uuid,uuid,uuid,date,text) from public,anon,authenticated;
grant execute on function koinon_private.start_care_journey(uuid,uuid,uuid),koinon_private.move_care_journey(uuid,uuid,text,date,uuid),koinon_private.save_care_task(uuid,uuid,uuid,uuid,text,text,date,uuid),koinon_private.set_care_task_status(uuid,uuid,text,date),koinon_private.record_care_visit(uuid,uuid,uuid,date,text) to authenticated;
create or replace function public.start_care_journey(p_person_id uuid,p_organization_id uuid,p_assigned_user_id uuid default null) returns uuid language sql security invoker set search_path='' as $$select koinon_private.start_care_journey(p_person_id,p_organization_id,p_assigned_user_id)$$;
create or replace function public.move_care_journey(p_journey_id uuid,p_organization_id uuid,p_stage text,p_due_date date default null,p_assigned_user_id uuid default null) returns void language sql security invoker set search_path='' as $$select koinon_private.move_care_journey(p_journey_id,p_organization_id,p_stage,p_due_date,p_assigned_user_id)$$;
create or replace function public.save_care_task(p_task_id uuid,p_organization_id uuid,p_person_id uuid,p_journey_id uuid,p_title text,p_priority text default 'media',p_due_date date default null,p_assigned_user_id uuid default null) returns uuid language sql security invoker set search_path='' as $$select koinon_private.save_care_task(p_task_id,p_organization_id,p_person_id,p_journey_id,p_title,p_priority,p_due_date,p_assigned_user_id)$$;
create or replace function public.set_care_task_status(p_task_id uuid,p_organization_id uuid,p_status text,p_due_date date default null) returns void language sql security invoker set search_path='' as $$select koinon_private.set_care_task_status(p_task_id,p_organization_id,p_status,p_due_date)$$;
create or replace function public.record_care_visit(p_person_id uuid,p_organization_id uuid,p_congregation_id uuid,p_visited_at date,p_notes text default null) returns uuid language sql security invoker set search_path='' as $$select koinon_private.record_care_visit(p_person_id,p_organization_id,p_congregation_id,p_visited_at,p_notes)$$;
revoke all on function public.start_care_journey(uuid,uuid,uuid),public.move_care_journey(uuid,uuid,text,date,uuid),public.save_care_task(uuid,uuid,uuid,uuid,text,text,date,uuid),public.set_care_task_status(uuid,uuid,text,date),public.record_care_visit(uuid,uuid,uuid,date,text) from public,anon;
grant execute on function public.start_care_journey(uuid,uuid,uuid),public.move_care_journey(uuid,uuid,text,date,uuid),public.save_care_task(uuid,uuid,uuid,uuid,text,text,date,uuid),public.set_care_task_status(uuid,uuid,text,date),public.record_care_visit(uuid,uuid,uuid,date,text) to authenticated;
