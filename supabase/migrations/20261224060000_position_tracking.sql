create table public.site_keywords (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  site text not null,
  site_version timestamptz not null,
  source text not null check (source in ('manual', 'search-console')),
  keyword text not null check (char_length(keyword) between 1 and 200),
  unique (user_id, site, source, keyword),
  foreign key (user_id, site, site_version)
    references public.audit_sites (user_id, origin, created_at) on delete cascade
);

create table public.keyword_positions (
  keyword_id uuid not null references public.site_keywords (id) on delete cascade,
  observed_on date not null,
  position numeric(8, 2) not null check (position between 1 and 10000),
  primary key (keyword_id, observed_on)
);

alter table public.site_keywords enable row level security;
alter table public.keyword_positions enable row level security;
revoke all on public.site_keywords, public.keyword_positions from public, anon, authenticated, service_role;
grant select on public.site_keywords, public.keyword_positions to service_role;

create function public.record_site_positions(
  owner_id uuid, requested_site text, requested_version timestamptz,
  rank_source text, snapshot_date date, entries jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.audit_sites
   where user_id = owner_id and origin = requested_site and created_at = requested_version
   for key share;
  if not found then return false; end if;

  insert into public.site_keywords (user_id, site, site_version, source, keyword)
  select owner_id, requested_site, requested_version, rank_source, entry.keyword
    from jsonb_to_recordset(entries) as entry(keyword text, position numeric)
  on conflict (user_id, site, source, keyword) do nothing;

  insert into public.keyword_positions (keyword_id, observed_on, position)
  select tracked.id, snapshot_date, entry.position
    from jsonb_to_recordset(entries) as entry(keyword text, position numeric)
    join public.site_keywords as tracked on tracked.keyword = entry.keyword
     and tracked.user_id = owner_id and tracked.site = requested_site and tracked.source = rank_source
   where entry.position is not null
  on conflict (keyword_id, observed_on) do update set position = excluded.position;
  return true;
end;
$$;

create function public.site_position_history(owner_id uuid, requested_site text, rank_source text)
returns table (id uuid, keyword text, snapshots jsonb)
language sql
stable
set search_path = ''
as $$
  select tracked.id, tracked.keyword, coalesce(recent.snapshots, '[]'::jsonb)
    from public.site_keywords as tracked
    left join lateral (
      select jsonb_agg(to_jsonb(snapshot) order by snapshot.observed_on desc) as snapshots
        from (
          select observed_on, position from public.keyword_positions
           where keyword_id = tracked.id order by observed_on desc limit 8
        ) as snapshot
    ) as recent on true
   where tracked.user_id = owner_id and tracked.site = requested_site and tracked.source = rank_source
$$;

create function public.sitecompass_project_overview(owner_id uuid)
returns table (
  origin text, start_url text, created_at timestamptz, latest_report jsonb,
  audit_count bigint, keyword_count bigint, active_job text
)
language sql
stable
set search_path = ''
as $$
  select site.origin, site.start_url, site.created_at,
         (select audit.report from public.site_audits as audit
           where audit.user_id = site.user_id and audit.site = site.origin order by audit.created_at desc limit 1),
         (select count(*) from public.site_audits as audit where audit.user_id = site.user_id and audit.site = site.origin),
         (select count(distinct keyword) from public.site_keywords where user_id = site.user_id and site_keywords.site = site.origin),
         (select job.status from public.audit_jobs as job
           where job.user_id = site.user_id and job.site = site.origin and job.status in ('queued', 'running') limit 1)
    from public.audit_sites as site
   where site.user_id = owner_id
   order by site.created_at desc, site.origin
$$;

revoke all on function public.record_site_positions(uuid, text, timestamptz, text, date, jsonb) from public, anon, authenticated;
revoke all on function public.site_position_history(uuid, text, text) from public, anon, authenticated;
revoke all on function public.sitecompass_project_overview(uuid) from public, anon, authenticated;
grant execute on function public.record_site_positions(uuid, text, timestamptz, text, date, jsonb) to service_role;
grant execute on function public.site_position_history(uuid, text, text) to service_role;
grant execute on function public.sitecompass_project_overview(uuid) to service_role;
