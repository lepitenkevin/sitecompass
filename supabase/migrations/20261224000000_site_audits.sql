create table public.site_audits (
  id uuid primary key,
  workspace_id uuid not null,
  site text not null,
  report jsonb not null,
  created_at timestamptz not null default now()
);

create index site_audits_workspace_history_idx
  on public.site_audits (workspace_id, created_at desc);

alter table public.site_audits enable row level security;
revoke all on public.site_audits from anon, authenticated;
grant select, insert on public.site_audits to service_role;
