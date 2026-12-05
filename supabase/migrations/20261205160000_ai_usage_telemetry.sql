-- Local-only. Backend-signed, JWT-scoped usage. No prompts, responses or credentials.
create extension if not exists pgcrypto with schema extensions;
create table koinon_private.ai_telemetry_signing_keys (
 singleton boolean primary key default true check(singleton),
 secret text not null check(octet_length(secret)>=32),
 rotated_at timestamptz not null default now()
);
alter table koinon_private.ai_telemetry_signing_keys enable row level security;
revoke all on koinon_private.ai_telemetry_signing_keys from public,anon,authenticated;

create table public.ai_usage_events (
 organization_id uuid not null references public.organizations(id),
 request_id uuid not null,
 payload_hash bytea not null,
 created_at timestamptz not null default now(),
 retention_until timestamptz not null default now()+interval '180 days',
 provider text check(provider is null or char_length(provider) between 1 and 80),
 model text check(model is null or char_length(model) between 1 and 120),
 rulebook_version text check(rulebook_version is null or char_length(rulebook_version)<=60),
 input_tokens bigint check(input_tokens is null or input_tokens>=0),
 output_tokens bigint check(output_tokens is null or output_tokens>=0),
 thinking_tokens bigint check(thinking_tokens is null or thinking_tokens>=0),
 cached_tokens bigint check(cached_tokens is null or cached_tokens>=0),
 provider_total_tokens bigint check(provider_total_tokens is null or provider_total_tokens>=0),
 calculated_total_tokens bigint check(calculated_total_tokens is null or calculated_total_tokens>=0),
 latency_ms integer check(latency_ms is null or latency_ms>=0),
 model_calls smallint not null check(model_calls between 0 and 8),
 tools text[] not null default '{}',
 status text not null check(status in ('success','error','timeout','forbidden')),
 error_code text check(error_code is null or error_code in
   ('tool_forbidden','data_forbidden','dependency_unavailable','timeout','provider_unavailable',
    'rate_limited')),
 estimated_cost numeric(20,8) check(estimated_cost is null or estimated_cost>=0),
 currency text check(currency is null or currency ~ '^[A-Z]{3}$'),
 pricing_version text check(pricing_version is null or char_length(pricing_version)<=80),
 pricing_effective_date date,
 billed_cost numeric(20,8),
 mode text not null check(mode in ('mock','real','unknown')),
 primary key(organization_id,request_id),
 check(cardinality(tools)<=8),
 check((estimated_cost is null and currency is null and pricing_version is null)
   or (estimated_cost is not null and currency is not null and pricing_version is not null)),
 check(billed_cost is null)
);
create index ai_usage_organization_time_idx on public.ai_usage_events(organization_id,created_at desc);
create index ai_usage_time_model_idx on public.ai_usage_events(created_at desc,provider,model);
create index ai_usage_status_time_idx on public.ai_usage_events(status,created_at desc);
create index ai_usage_retention_idx on public.ai_usage_events(retention_until);
alter table public.ai_usage_events enable row level security;
revoke all on public.ai_usage_events from public,anon,authenticated;
grant select on public.ai_usage_events to authenticated;
create policy ai_usage_platform_read on public.ai_usage_events for select to authenticated
 using(koinon_private.is_platform_administrator());

create function koinon_private.record_ai_usage(
 p_organization_id uuid,p_request_id uuid,p_payload text,p_signature text
) returns boolean language plpgsql security definer set search_path='' as $$
declare v_secret text; v_message text:=''; v_part text; v_expected bytea; v_given bytea;
 v_diff integer:=0; v_i integer; v_data jsonb; v_tool text; v_existing_hash bytea;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 if p_request_id is null or p_payload is null or octet_length(p_payload)>6000
   or p_signature is null or p_signature !~ '^[0-9a-f]{64}$' then
  raise exception 'invalid telemetry request';end if;
 select secret into v_secret from koinon_private.ai_telemetry_signing_keys where singleton=true;
 if v_secret is null then raise exception 'telemetry signing key unavailable';end if;
 foreach v_part in array array[p_organization_id::text,auth.uid()::text,p_request_id::text,p_payload] loop
  v_message:=v_message||pg_catalog.octet_length(pg_catalog.convert_to(v_part,'UTF8'))::text||':'||v_part;
 end loop;
 v_expected:=extensions.hmac(pg_catalog.convert_to(v_message,'UTF8'),
   pg_catalog.convert_to(v_secret,'UTF8'),'sha256');
 v_given:=pg_catalog.decode(p_signature,'hex');
 for v_i in 0..31 loop
  v_diff:=v_diff | (pg_catalog.get_byte(v_expected,v_i) # pg_catalog.get_byte(v_given,v_i));
 end loop;
 if v_diff<>0 then raise exception 'invalid telemetry signature';end if;
 v_data:=p_payload::jsonb;
 if jsonb_typeof(v_data)<>'object' or exists(
  select 1 from pg_catalog.jsonb_object_keys(v_data) as fields(key)
  where key not in ('provider','model','rulebook_version','input_tokens','output_tokens',
    'thinking_tokens','cached_tokens','provider_total_tokens','calculated_total_tokens',
    'latency_ms','model_calls','tools','status','error_code','estimated_cost','currency',
    'pricing_version','pricing_effective_date','mode')) then raise exception 'invalid telemetry fields';end if;
 if jsonb_typeof(v_data->'tools')<>'array' or jsonb_array_length(v_data->'tools')>8 then
  raise exception 'invalid telemetry tools';end if;
 for v_tool in select jsonb_array_elements_text(v_data->'tools') loop
  if v_tool not in ('get_monthly_visitors','get_pending_followups',
    'get_overdue_tasks','get_organization_metrics') then raise exception 'invalid telemetry tool';end if;
 end loop;
 insert into public.ai_usage_events(organization_id,request_id,payload_hash,provider,model,rulebook_version,
  input_tokens,output_tokens,thinking_tokens,cached_tokens,provider_total_tokens,
  calculated_total_tokens,latency_ms,model_calls,tools,status,error_code,estimated_cost,
  currency,pricing_version,pricing_effective_date,mode)
 values(p_organization_id,p_request_id,
  extensions.digest(pg_catalog.convert_to(p_payload,'UTF8'),'sha256'),
  v_data->>'provider',v_data->>'model',
  v_data->>'rulebook_version',(v_data->>'input_tokens')::bigint,
  (v_data->>'output_tokens')::bigint,(v_data->>'thinking_tokens')::bigint,
  (v_data->>'cached_tokens')::bigint,(v_data->>'provider_total_tokens')::bigint,
  (v_data->>'calculated_total_tokens')::bigint,(v_data->>'latency_ms')::integer,
  (v_data->>'model_calls')::smallint,
  array(select jsonb_array_elements_text(v_data->'tools')),
  v_data->>'status',v_data->>'error_code',(v_data->>'estimated_cost')::numeric,
  v_data->>'currency',v_data->>'pricing_version',
  (v_data->>'pricing_effective_date')::date,v_data->>'mode')
 on conflict(organization_id,request_id) do nothing;
 if found then return true;end if;
 select payload_hash into v_existing_hash from public.ai_usage_events
  where organization_id=p_organization_id and request_id=p_request_id;
 if v_existing_hash is distinct from
  extensions.digest(pg_catalog.convert_to(p_payload,'UTF8'),'sha256') then
  raise exception 'telemetry request conflict';end if;
 return false;
end$$;
revoke all on function koinon_private.record_ai_usage(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function koinon_private.record_ai_usage(uuid,uuid,text,text) to authenticated;
create function public.record_ai_usage(
 p_organization_id uuid,p_request_id uuid,p_payload text,p_signature text
) returns boolean language sql security invoker set search_path='' as $$
 select koinon_private.record_ai_usage(p_organization_id,p_request_id,p_payload,p_signature)
$$;
revoke all on function public.record_ai_usage(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_ai_usage(uuid,uuid,text,text) to authenticated;

-- Only privileged maintenance sessions can prune expired usage; no client delete grant.
create function koinon_private.prune_ai_usage() returns integer language plpgsql
 security definer set search_path='' as $$
declare v_count integer;
begin
 delete from public.ai_usage_events where retention_until<now();
 get diagnostics v_count=row_count;
 return v_count;
end$$;
revoke all on function koinon_private.prune_ai_usage() from public,anon,authenticated;

alter table public.platform_audit_log drop constraint if exists platform_audit_log_action_check;
alter table public.platform_audit_log add constraint platform_audit_log_action_check check(action in (
 'membership_assigned','membership_revoked','organization_created','organization_updated',
 'organization_status_changed','congregation_created','congregation_updated','ai_metrics_viewed'
));

create function koinon_private.platform_ai_usage_dashboard(
 p_start date,p_end date,p_organization_id uuid default null,p_provider text default null,
 p_model text default null,p_status text default null,p_page integer default 1
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb;
begin
 perform koinon_private.assert_platform_administrator();
 if p_start is null or p_end is null or p_end<p_start or p_end-p_start>366
   or p_page not between 1 and 10000
   or (p_provider is not null and char_length(p_provider)>80)
   or (p_model is not null and char_length(p_model)>120)
   or (p_status is not null and p_status not in ('success','error','timeout','forbidden'))
   then raise exception 'invalid AI dashboard filters';end if;
 with filtered as materialized (
  select e.*,coalesce(e.provider_total_tokens,e.calculated_total_tokens) as display_tokens
  from public.ai_usage_events e
  where e.created_at>=p_start::timestamptz and e.created_at<(p_end+1)::timestamptz
   and (p_organization_id is null or e.organization_id=p_organization_id)
   and (p_provider is null or e.provider=p_provider)
   and (p_model is null or e.model=p_model)
   and (p_status is null or e.status=p_status)
 ), organization_totals as (
  select organization_id,count(*) as requests,sum(display_tokens) as tokens,
   case when count(distinct currency)=1 then sum(estimated_cost) else null end as estimated_cost,
   case when count(distinct currency)=1 then max(currency) else null end as currency,
   count(*) filter(where status<>'success') as errors,
   max(created_at) as last_activity from filtered group by organization_id
 )
 select jsonb_build_object(
  'summary',(select jsonb_build_object('requests',count(*),'tokens',sum(display_tokens),
   'estimated_cost',case when count(distinct currency)=1 then sum(estimated_cost) else null end,
   'currency',case when count(distinct currency)=1 then max(currency) else null end,
   'success_rate',
   case when count(*)=0 then null else round(100.0*count(*) filter(where status='success')/count(*),2) end,
   'latency_avg',round(avg(latency_ms)::numeric,1),
   'latency_p95',percentile_cont(0.95) within group(order by latency_ms),
   'tool_calls',coalesce(sum(cardinality(tools)),0),'errors',count(*) filter(where status<>'success'),
   'mock_requests',count(*) filter(where mode='mock'),
   'real_requests',count(*) filter(where mode='real')) from filtered),
  'daily',(select coalesce(jsonb_agg(to_jsonb(d) order by d.day),'[]'::jsonb) from (
   select created_at::date as day,count(*) as requests,sum(display_tokens) as tokens,
    count(*) filter(where status<>'success') as errors,round(avg(latency_ms)::numeric,1) as latency_avg
   from filtered group by created_at::date order by created_at::date
  ) d),
  'models',(select coalesce(jsonb_agg(to_jsonb(m) order by m.requests desc),'[]'::jsonb) from (
   select provider,model,mode,currency,count(*) as requests,sum(display_tokens) as tokens,
    sum(estimated_cost) as estimated_cost from filtered
   group by provider,model,mode,currency order by requests desc limit 30
  ) m),
  'organizations',(select coalesce(jsonb_agg(to_jsonb(o) order by o.requests desc),'[]'::jsonb)
   from (select t.organization_id,org.name,t.requests,t.tokens,t.estimated_cost,t.currency,
    t.errors,t.last_activity from organization_totals t
    join public.organizations org on org.id=t.organization_id
    order by t.requests desc,t.organization_id limit 10 offset (p_page-1)*10) o),
  'organization_total',(select count(*) from organization_totals)
 ) into v_result;
 insert into public.platform_audit_log(actor_user_id,action,organization_id,details)
 values(auth.uid(),'ai_metrics_viewed',p_organization_id,
  jsonb_build_object('start',p_start,'end',p_end,'page',p_page));
 return v_result;
end$$;
revoke all on function koinon_private.platform_ai_usage_dashboard(date,date,uuid,text,text,text,integer)
 from public,anon,authenticated;
grant execute on function koinon_private.platform_ai_usage_dashboard(date,date,uuid,text,text,text,integer)
 to authenticated;
create function public.platform_ai_usage_dashboard(
 p_start date,p_end date,p_organization_id uuid default null,p_provider text default null,
 p_model text default null,p_status text default null,p_page integer default 1
) returns jsonb language sql security invoker set search_path='' as $$
 select koinon_private.platform_ai_usage_dashboard(p_start,p_end,p_organization_id,
  p_provider,p_model,p_status,p_page)
$$;
revoke all on function public.platform_ai_usage_dashboard(date,date,uuid,text,text,text,integer)
 from public,anon,authenticated;
grant execute on function public.platform_ai_usage_dashboard(date,date,uuid,text,text,text,integer)
 to authenticated;
