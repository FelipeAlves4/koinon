-- ME 03. One notification event per publication, never fan out on publish.
create table public.community_announcements (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 title text not null check (char_length(trim(title)) between 3 and 140),
 body text not null check (char_length(trim(body)) between 5 and 10000),
 status text not null default 'draft' check (status in ('draft','published','archived')),
 audience text not null check (audience in ('all','congregations')),
 featured boolean not null default false,
 visible_from timestamptz,
 visible_until timestamptz,
 created_by uuid not null references koinon_private.identities(id),
 updated_by uuid not null references koinon_private.identities(id),
 published_by uuid references koinon_private.identities(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 published_at timestamptz,
 archived_at timestamptz,
 unique (organization_id,id),
 check (visible_from is null or visible_until is null or visible_from<visible_until),
 check ((status='draft' and published_at is null and archived_at is null) or
        (status='published' and published_at is not null and archived_at is null) or
        (status='archived' and archived_at is not null))
);
create index community_announcements_feed_idx on public.community_announcements(organization_id,status,published_at desc,id desc);

create table public.community_announcement_audience (
 organization_id uuid not null,
 announcement_id uuid not null,
 congregation_id uuid not null,
 primary key (organization_id,announcement_id,congregation_id),
 foreign key (organization_id,announcement_id) references public.community_announcements(organization_id,id) on delete cascade,
 foreign key (organization_id,congregation_id) references public.congregations(organization_id,id)
);
create index community_audience_congregation_idx on public.community_announcement_audience(organization_id,congregation_id,announcement_id);

create table public.community_announcement_audit (
 id bigint generated always as identity primary key,
 organization_id uuid not null,
 announcement_id uuid not null,
 actor_id uuid not null references koinon_private.identities(id),
 action text not null check (action in ('created','edited','published','featured','unfeatured','archived')),
 created_at timestamptz not null default now(),
 foreign key (organization_id,announcement_id) references public.community_announcements(organization_id,id)
);
create index community_announcement_audit_idx on public.community_announcement_audit(organization_id,announcement_id,created_at desc);

create table public.community_announcement_reads (
 organization_id uuid not null,
 announcement_id uuid not null,
 identity_id uuid not null references koinon_private.identities(id),
 read_at timestamptz not null default now(),
 primary key (organization_id,announcement_id,identity_id),
 foreign key (organization_id,announcement_id) references public.community_announcements(organization_id,id)
);
create index community_reads_count_idx on public.community_announcement_reads(organization_id,announcement_id);

create table public.community_notification_events (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 announcement_id uuid not null unique,
 created_at timestamptz not null default now(),
 unique (organization_id,id),
 foreign key (organization_id,announcement_id) references public.community_announcements(organization_id,id)
);
create index community_notifications_page_idx on public.community_notification_events(organization_id,created_at desc,id desc);

create table public.community_notification_reads (
 organization_id uuid not null,
 notification_id uuid not null,
 identity_id uuid not null references koinon_private.identities(id),
 read_at timestamptz not null default now(),
 primary key (organization_id,notification_id,identity_id),
 foreign key (organization_id,notification_id) references public.community_notification_events(organization_id,id)
);
create table public.community_notification_watermarks (
 organization_id uuid not null references public.organizations(id),
 identity_id uuid not null references koinon_private.identities(id),
 read_through timestamptz not null,
 primary key (organization_id,identity_id)
);

alter table public.community_announcements enable row level security;
alter table public.community_announcement_audience enable row level security;
alter table public.community_announcement_audit enable row level security;
alter table public.community_announcement_reads enable row level security;
alter table public.community_notification_events enable row level security;
alter table public.community_notification_reads enable row level security;
alter table public.community_notification_watermarks enable row level security;
revoke all on public.community_announcements,public.community_announcement_audience,
 public.community_announcement_audit,public.community_announcement_reads,
 public.community_notification_events,public.community_notification_reads,
 public.community_notification_watermarks from public,anon,authenticated;
grant select on public.community_announcements,public.community_announcement_audience,
 public.community_announcement_audit,public.community_announcement_reads,
 public.community_notification_events to authenticated;

-- Checks use canonical identity and current People congregation. They bypass table
-- RLS internally but do not grant the caller wider data access.
create function koinon_private.can_receive_announcement(p_organization_id uuid,p_announcement_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select koinon_private.has_member_access(p_organization_id) and exists (
  select 1 from public.community_announcements a
  join public.member_access m on m.organization_id=a.organization_id
    and m.identity_id=koinon_private.current_identity_id() and m.revoked_at is null
  join public.people p on (p.organization_id,p.id)=(m.organization_id,m.person_id)
  where a.organization_id=p_organization_id and a.id=p_announcement_id
   and (a.audience='all' or exists (
    select 1 from public.community_announcement_audience x
    where x.organization_id=a.organization_id and x.announcement_id=a.id
     and x.congregation_id=p.congregation_id))
 )
$$;
revoke all on function koinon_private.can_receive_announcement(uuid,uuid) from public,anon;
grant execute on function koinon_private.can_receive_announcement(uuid,uuid) to authenticated;

create function koinon_private.can_view_announcement(p_organization_id uuid,p_announcement_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select koinon_private.can_receive_announcement(p_organization_id,p_announcement_id)
  and exists (select 1 from public.community_announcements a
   where a.organization_id=p_organization_id and a.id=p_announcement_id
    and a.status='published' and a.published_at<=now()
    and (a.visible_from is null or a.visible_from<=now())
    and (a.visible_until is null or a.visible_until>now()))
$$;
revoke all on function koinon_private.can_view_announcement(uuid,uuid) from public,anon;
grant execute on function koinon_private.can_view_announcement(uuid,uuid) to authenticated;

create policy community_announcement_read on public.community_announcements for select to authenticated
 using (koinon_private.has_active_membership(organization_id,'gestor') or
  koinon_private.can_view_announcement(organization_id,id));
create policy community_audience_manager_read on public.community_announcement_audience for select to authenticated
 using (koinon_private.has_active_membership(organization_id,'gestor'));
create policy community_audit_manager_read on public.community_announcement_audit for select to authenticated
 using (koinon_private.has_active_membership(organization_id,'gestor'));
create policy community_own_read on public.community_announcement_reads for select to authenticated
 using (identity_id=(select koinon_private.current_identity_id()) and
  koinon_private.has_member_access(organization_id));
create policy community_notification_event_read on public.community_notification_events for select to authenticated
 using (koinon_private.has_active_membership(organization_id,'gestor'));

create function public.save_community_announcement(p_organization_id uuid,p_id uuid,p_title text,p_body text,
 p_audience text,p_congregation_ids uuid[],p_visible_from timestamptz,p_visible_until timestamptz,p_featured boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_actor uuid; v_old public.community_announcements%rowtype; v_ids uuid[];
begin
 v_actor:=koinon_private.current_identity_id();
 if not koinon_private.has_active_membership(p_organization_id,'gestor')
  or char_length(trim(coalesce(p_title,''))) not between 3 and 140
  or char_length(trim(coalesce(p_body,''))) not between 5 and 10000
  or p_audience not in ('all','congregations') or p_audience is null
  or p_featured is null or (p_visible_from is not null and p_visible_until is not null and p_visible_from>=p_visible_until)
 then raise exception 'announcement denied'; end if;
 select array_agg(distinct x order by x) into v_ids from unnest(coalesce(p_congregation_ids,'{}'::uuid[])) x;
 if p_audience='congregations' and (coalesce(array_length(v_ids,1),0)=0 or
  exists (select 1 from unnest(v_ids) x where not exists (
   select 1 from public.congregations c where c.organization_id=p_organization_id and c.id=x and c.active)))
 then raise exception 'announcement audience denied'; end if;
 if p_id is null then
  insert into public.community_announcements(organization_id,title,body,audience,featured,visible_from,visible_until,created_by,updated_by)
   values(p_organization_id,trim(p_title),trim(p_body),p_audience,p_featured,p_visible_from,p_visible_until,v_actor,v_actor)
   returning id into v_id;
  insert into public.community_announcement_audit(organization_id,announcement_id,actor_id,action)
   values(p_organization_id,v_id,v_actor,'created');
 else
  select * into v_old from public.community_announcements where organization_id=p_organization_id and id=p_id for update;
  if not found or v_old.status='archived' then raise exception 'announcement unavailable'; end if;
  if v_old.status='published' and p_visible_from is not null
   and p_visible_from>now()+interval '30 days' then
   raise exception 'announcement visibility period unavailable';
  end if;
  update public.community_announcements set title=trim(p_title),body=trim(p_body),audience=p_audience,
   featured=p_featured,visible_from=p_visible_from,visible_until=p_visible_until,
   updated_by=v_actor,updated_at=now() where organization_id=p_organization_id and id=p_id;
  v_id:=p_id;
  insert into public.community_announcement_audit(organization_id,announcement_id,actor_id,action)
   values(p_organization_id,v_id,v_actor,'edited');
  if v_old.featured is distinct from p_featured then
   insert into public.community_announcement_audit(organization_id,announcement_id,actor_id,action)
    values(p_organization_id,v_id,v_actor,case when p_featured then 'featured' else 'unfeatured' end);
  end if;
 end if;
 delete from public.community_announcement_audience where organization_id=p_organization_id and announcement_id=v_id;
 if p_audience='congregations' then
  insert into public.community_announcement_audience(organization_id,announcement_id,congregation_id)
   select p_organization_id,v_id,x from unnest(v_ids) x;
 end if;
 return v_id;
end$$;
revoke all on function public.save_community_announcement(uuid,uuid,text,text,text,uuid[],timestamptz,timestamptz,boolean) from public,anon;
grant execute on function public.save_community_announcement(uuid,uuid,text,text,text,uuid[],timestamptz,timestamptz,boolean) to authenticated;

create function public.publish_community_announcement(p_organization_id uuid,p_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare a public.community_announcements%rowtype; v_actor uuid;
begin
 v_actor:=koinon_private.current_identity_id();
 if not koinon_private.has_active_membership(p_organization_id,'gestor') then raise exception 'announcement denied'; end if;
 select * into a from public.community_announcements where organization_id=p_organization_id and id=p_id for update;
 if not found or a.status='archived' then raise exception 'announcement unavailable'; end if;
 if a.status='published' then return 'published'; end if;
 if (a.visible_from is not null and a.visible_from>now()+interval '30 days')
  or (a.visible_until is not null and a.visible_until<=now())
 then raise exception 'announcement visibility period unavailable'; end if;
 if a.audience='congregations' and not exists(select 1 from public.community_announcement_audience
  where organization_id=p_organization_id and announcement_id=p_id) then raise exception 'announcement audience required'; end if;
 update public.community_announcements set status='published',published_at=now(),published_by=v_actor,
  updated_by=v_actor,updated_at=now() where organization_id=p_organization_id and id=p_id;
 insert into public.community_notification_events(organization_id,announcement_id)
  values(p_organization_id,p_id) on conflict(announcement_id) do nothing;
 insert into public.community_announcement_audit(organization_id,announcement_id,actor_id,action)
  values(p_organization_id,p_id,v_actor,'published');
 return 'published';
end$$;
revoke all on function public.publish_community_announcement(uuid,uuid) from public,anon;
grant execute on function public.publish_community_announcement(uuid,uuid) to authenticated;

create function public.archive_community_announcement(p_organization_id uuid,p_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare a public.community_announcements%rowtype;
begin
 if not koinon_private.has_active_membership(p_organization_id,'gestor') then raise exception 'announcement denied'; end if;
 select * into a from public.community_announcements where organization_id=p_organization_id and id=p_id for update;
 if not found then raise exception 'announcement unavailable'; end if;
 if a.status='archived' then return 'archived'; end if;
 update public.community_announcements set status='archived',archived_at=now(),
  updated_by=koinon_private.current_identity_id(),updated_at=now() where organization_id=p_organization_id and id=p_id;
 insert into public.community_announcement_audit(organization_id,announcement_id,actor_id,action)
  values(p_organization_id,p_id,koinon_private.current_identity_id(),'archived');
 return 'archived';
end$$;
revoke all on function public.archive_community_announcement(uuid,uuid) from public,anon;
grant execute on function public.archive_community_announcement(uuid,uuid) to authenticated;

create function public.mark_community_announcement_read(p_organization_id uuid,p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_identity uuid;
begin
 if not koinon_private.can_view_announcement(p_organization_id,p_id) then raise exception 'announcement unavailable'; end if;
 v_identity:=koinon_private.current_identity_id();
 insert into public.community_announcement_reads(organization_id,announcement_id,identity_id)
  values(p_organization_id,p_id,v_identity) on conflict do nothing;
 insert into public.community_notification_reads(organization_id,notification_id,identity_id)
  select p_organization_id,n.id,v_identity from public.community_notification_events n
   where n.organization_id=p_organization_id and n.announcement_id=p_id on conflict do nothing;
end$$;
revoke all on function public.mark_community_announcement_read(uuid,uuid) from public,anon;
grant execute on function public.mark_community_announcement_read(uuid,uuid) to authenticated;

create function public.mark_community_notification_read(p_organization_id uuid,p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare n public.community_notification_events%rowtype;
begin
 select * into n from public.community_notification_events where organization_id=p_organization_id and id=p_id;
 if not found or not koinon_private.can_receive_announcement(p_organization_id,n.announcement_id)
  then raise exception 'notification unavailable'; end if;
 insert into public.community_notification_reads(organization_id,notification_id,identity_id)
  values(p_organization_id,p_id,koinon_private.current_identity_id()) on conflict do nothing;
end$$;
revoke all on function public.mark_community_notification_read(uuid,uuid) from public,anon;
grant execute on function public.mark_community_notification_read(uuid,uuid) to authenticated;

create function public.mark_all_community_notifications_read(p_organization_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not koinon_private.has_member_access(p_organization_id) then raise exception 'notification unavailable'; end if;
 insert into public.community_notification_watermarks(organization_id,identity_id,read_through)
  values(p_organization_id,koinon_private.current_identity_id(),now())
  on conflict(organization_id,identity_id) do update set read_through=greatest(
   public.community_notification_watermarks.read_through,excluded.read_through);
end$$;
revoke all on function public.mark_all_community_notifications_read(uuid) from public,anon;
grant execute on function public.mark_all_community_notifications_read(uuid) to authenticated;

-- Keyset pagination: constant page size, no per-member publication fan-out.
create function public.list_community_notifications(p_organization_id uuid,p_before_at timestamptz default null,
 p_before_id uuid default null,p_limit integer default 20)
returns table(id uuid,announcement_id uuid,title text,available boolean,created_at timestamptz,is_read boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if not koinon_private.has_member_access(p_organization_id) or p_limit not between 1 and 50
  or (p_before_at is null) <> (p_before_id is null) then raise exception 'notification unavailable'; end if;
 return query select n.id,n.announcement_id,
  case when koinon_private.can_view_announcement(p_organization_id,a.id) then a.title else null end,
  koinon_private.can_view_announcement(p_organization_id,a.id),n.created_at,
  (r.notification_id is not null or n.created_at<=coalesce(w.read_through,'-infinity'::timestamptz))
 from public.community_notification_events n
 join public.community_announcements a on (a.organization_id,a.id)=(n.organization_id,n.announcement_id)
 left join public.community_notification_reads r on r.organization_id=n.organization_id
  and r.notification_id=n.id and r.identity_id=koinon_private.current_identity_id()
 left join public.community_notification_watermarks w on w.organization_id=n.organization_id
  and w.identity_id=koinon_private.current_identity_id()
 where n.organization_id=p_organization_id and n.created_at>now()-interval '90 days'
  and (a.visible_from is null or a.visible_from<=now())
  and (p_before_at is null or (n.created_at,n.id)<(p_before_at,p_before_id))
  and koinon_private.can_receive_announcement(p_organization_id,n.announcement_id)
 order by n.created_at desc,n.id desc limit p_limit;
end$$;
revoke all on function public.list_community_notifications(uuid,timestamptz,uuid,integer) from public,anon;
grant execute on function public.list_community_notifications(uuid,timestamptz,uuid,integer) to authenticated;

create function public.community_unread_notification_count(p_organization_id uuid)
returns integer language plpgsql stable security definer set search_path='' as $$
declare v_count integer;
begin
 if not koinon_private.has_member_access(p_organization_id) then raise exception 'notification unavailable'; end if;
 select count(*) into v_count from public.community_notification_events n
 join public.community_announcements a on (a.organization_id,a.id)=(n.organization_id,n.announcement_id)
 left join public.community_notification_reads r on r.organization_id=n.organization_id
  and r.notification_id=n.id and r.identity_id=koinon_private.current_identity_id()
 left join public.community_notification_watermarks w on w.organization_id=n.organization_id
  and w.identity_id=koinon_private.current_identity_id()
 where n.organization_id=p_organization_id and n.created_at>now()-interval '90 days'
  and (a.visible_from is null or a.visible_from<=now())
  and r.notification_id is null and n.created_at>coalesce(w.read_through,'-infinity'::timestamptz)
  and koinon_private.can_receive_announcement(p_organization_id,n.announcement_id);
 return v_count;
end$$;
revoke all on function public.community_unread_notification_count(uuid) from public,anon;
grant execute on function public.community_unread_notification_count(uuid) to authenticated;

create function public.community_announcement_read_count(p_organization_id uuid,p_id uuid)
returns integer language plpgsql stable security definer set search_path='' as $$
declare v_count integer;
begin
 if not koinon_private.has_active_membership(p_organization_id,'gestor')
  or not exists (select 1 from public.community_announcements where organization_id=p_organization_id and id=p_id)
 then raise exception 'announcement unavailable'; end if;
 select count(*) into v_count from public.community_announcement_reads
  where organization_id=p_organization_id and announcement_id=p_id;
 return v_count;
end$$;
revoke all on function public.community_announcement_read_count(uuid,uuid) from public,anon;
grant execute on function public.community_announcement_read_count(uuid,uuid) to authenticated;
