create table public.audit_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  site text not null,
  start_url text not null,
  page_limit integer not null check (page_limit between 21 and 1000),
  pages_crawled integer not null default 0 check (pages_crawled between 0 and page_limit),
  status text not null default 'queued' check (status in ('queued', 'running', 'complete', 'failed')),
  attempts integer not null default 0,
  lease_token uuid,
  lease_until timestamptz,
  error text,
  created_at timestamptz not null default now()
);

create unique index audit_jobs_workspace_active_idx
  on public.audit_jobs (workspace_id) where status in ('queued', 'running');
create index audit_jobs_active_queue_idx
  on public.audit_jobs (created_at) where status in ('queued', 'running');

alter table public.audit_jobs enable row level security;
revoke all on public.audit_jobs from anon, authenticated, service_role;
grant select, insert, update on public.audit_jobs to service_role;

create function public.claim_site_audit_job()
returns setof public.audit_jobs
language plpgsql
set search_path = ''
as $$
begin
  -- Serialize claims so the project runs at most one large crawl at a time.
  if not pg_try_advisory_xact_lock(652472515294) then return; end if;
  if exists (select from public.audit_jobs where status = 'running' and lease_until > now()) then return; end if;

  update public.audit_jobs
     set status = 'failed', error = 'The crawl worker stopped twice. Start a new audit to retry.',
         lease_until = null, lease_token = null
   where status = 'running' and lease_until <= now() and attempts >= 2;

  return query
  update public.audit_jobs
     set status = 'running', pages_crawled = 0, attempts = attempts + 1,
         lease_until = now() + interval '2 minutes', lease_token = gen_random_uuid()
   where id = (
     select id from public.audit_jobs
      where status = 'queued' or (status = 'running' and lease_until <= now())
      order by created_at limit 1
   )
  returning *;
end;
$$;

create function public.finish_site_audit_job(job_id uuid, token uuid, result jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  job public.audit_jobs;
begin
  update public.audit_jobs
     set status = 'complete', pages_crawled = jsonb_array_length(result->'pages'),
         lease_until = null, lease_token = null
   where id = job_id and status = 'running' and lease_token = token and lease_until > now()
   returning * into job;

  if not found then return false; end if;

  insert into public.site_audits (id, workspace_id, site, report, created_at)
  values (job.id, job.workspace_id, job.site, result, (result->>'createdAt')::timestamptz);
  return true;
end;
$$;

revoke all on function public.claim_site_audit_job() from public, anon, authenticated;
revoke all on function public.finish_site_audit_job(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.claim_site_audit_job() to service_role;
grant execute on function public.finish_site_audit_job(uuid, uuid, jsonb) to service_role;
