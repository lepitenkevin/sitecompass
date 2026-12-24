create table public.audit_sites (
  user_id uuid not null references auth.users (id) on delete cascade,
  origin text not null,
  start_url text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, origin)
);

alter table public.audit_sites enable row level security;
revoke all on public.audit_sites from anon, authenticated, service_role;
grant select, insert on public.audit_sites to service_role;

alter table public.site_audits
  add column user_id uuid,
  add constraint site_audits_account_site_fk foreign key (user_id, site)
    references public.audit_sites (user_id, origin) on delete cascade,
  add constraint site_audits_account_workspace_check check (user_id is null or workspace_id = user_id);

alter table public.audit_jobs
  add column user_id uuid,
  add column checkpoint jsonb,
  add constraint audit_jobs_account_site_fk foreign key (user_id, site)
    references public.audit_sites (user_id, origin) on delete cascade,
  add constraint audit_jobs_account_workspace_check check (user_id is null or workspace_id = user_id);

create index site_audits_account_history_idx
  on public.site_audits (user_id, site, created_at desc) where user_id is not null;
create index audit_jobs_account_site_idx
  on public.audit_jobs (user_id, site, created_at desc) where user_id is not null;

drop index public.audit_jobs_workspace_active_idx;
create unique index audit_jobs_guest_active_idx
  on public.audit_jobs (workspace_id) where user_id is null and status in ('queued', 'running');
create unique index audit_jobs_account_site_active_idx
  on public.audit_jobs (user_id, site) where user_id is not null and status in ('queued', 'running');

create or replace function public.claim_site_audit_job()
returns setof public.audit_jobs
language plpgsql
set search_path = ''
as $$
begin
  if not pg_try_advisory_xact_lock(652472515294) then return; end if;
  if exists (select from public.audit_jobs where status = 'running' and lease_until > now()) then return; end if;

  update public.audit_jobs
     set status = 'failed', error = 'The crawl worker stopped twice. Start a new audit to retry.',
         lease_until = null, lease_token = null, checkpoint = null
   where status = 'running' and lease_until <= now() and attempts >= 2;

  return query
  update public.audit_jobs
     set status = 'running', pages_crawled = case when checkpoint is null then 0 else pages_crawled end,
         attempts = attempts + 1, lease_until = now() + interval '2 minutes', lease_token = gen_random_uuid()
   where id = (
     select id from public.audit_jobs
      where status = 'queued' or (status = 'running' and lease_until <= now())
      order by created_at limit 1
   )
  returning *;
end;
$$;

create or replace function public.finish_site_audit_job(job_id uuid, token uuid, result jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  job public.audit_jobs;
begin
  update public.audit_jobs
     set status = 'complete', pages_crawled = jsonb_array_length(result->'pages'),
         lease_until = null, lease_token = null, checkpoint = null
   where id = job_id and status = 'running' and lease_token = token and lease_until > now()
   returning * into job;

  if not found then return false; end if;

  insert into public.site_audits (id, workspace_id, user_id, site, report, created_at)
  values (job.id, job.workspace_id, job.user_id, job.site, result, (result->>'createdAt')::timestamptz);
  return true;
end;
$$;
