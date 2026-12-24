grant delete on public.audit_sites to service_role;

-- Pin new audits to the saved site that existed when they were requested.
-- A deleted site's work must not attach to a later re-add of the same origin.
alter table public.audit_sites
  add constraint audit_sites_version_key unique (user_id, origin, created_at);

alter table public.site_audits
  add column site_version timestamptz,
  add constraint site_audits_site_version_fk foreign key (user_id, site, site_version)
    references public.audit_sites (user_id, origin, created_at) on delete cascade;

alter table public.audit_jobs
  add column site_version timestamptz,
  add constraint audit_jobs_site_version_fk foreign key (user_id, site, site_version)
    references public.audit_sites (user_id, origin, created_at) on delete cascade;

create or replace function public.finish_site_audit_job(job_id uuid, token uuid, result jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  job public.audit_jobs;
begin
  -- Lock the parent before the job, matching the order used by a cascade delete.
  perform 1 from public.audit_sites as site
    join public.audit_jobs as pending
      on site.user_id = pending.user_id and site.origin = pending.site
   where pending.id = job_id and pending.lease_token = token
   for key share of site;

  update public.audit_jobs
     set status = 'complete', pages_crawled = jsonb_array_length(result->'pages'),
         lease_until = null, lease_token = null, checkpoint = null
   where id = job_id and status = 'running' and lease_token = token and lease_until > now()
   returning * into job;

  if not found then return false; end if;

  insert into public.site_audits (id, workspace_id, user_id, site, site_version, report, created_at)
  values (job.id, job.workspace_id, job.user_id, job.site, job.site_version, result, (result->>'createdAt')::timestamptz);
  return true;
end;
$$;

revoke all on function public.finish_site_audit_job(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.finish_site_audit_job(uuid, uuid, jsonb) to service_role;
