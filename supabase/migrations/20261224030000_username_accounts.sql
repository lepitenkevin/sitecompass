create table public.sitecompass_accounts (
  username text primary key check (username ~ '^[a-z0-9][a-z0-9_-]{2,31}$'),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  login_email text not null unique,
  created_at timestamptz not null default now()
);

create index sitecompass_accounts_created_idx on public.sitecompass_accounts (created_at);

alter table public.sitecompass_accounts enable row level security;
revoke all on public.sitecompass_accounts from public, anon, authenticated, service_role;
grant select on public.sitecompass_accounts to service_role;

create function public.register_sitecompass_username()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Keep the username reservation and the Auth user creation in one transaction.
  perform pg_advisory_xact_lock(652472515295);
  if (
    select count(*) from public.sitecompass_accounts where created_at > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'Sitecompass registration rate limit reached';
  end if;

  insert into public.sitecompass_accounts (username, user_id, login_email)
  values (new.raw_app_meta_data->>'sitecompass_username', new.id, new.email);
  return new;
end;
$$;

revoke all on function public.register_sitecompass_username() from public, anon, authenticated, service_role;

create trigger register_sitecompass_username
after insert on auth.users
for each row
when (new.raw_app_meta_data ? 'sitecompass_username')
execute function public.register_sitecompass_username();
