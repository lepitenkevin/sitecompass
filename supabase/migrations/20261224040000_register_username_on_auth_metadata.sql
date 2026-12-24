create or replace function public.register_sitecompass_username()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Supabase Auth can write app metadata after the initial user insert.
  if exists (select from public.sitecompass_accounts where user_id = new.id) then
    if exists (
      select from public.sitecompass_accounts
       where user_id = new.id and username = new.raw_app_meta_data->>'sitecompass_username'
    ) then
      return new;
    end if;
    raise exception 'Sitecompass usernames cannot be changed';
  end if;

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

drop trigger register_sitecompass_username on auth.users;

create trigger register_sitecompass_username
after insert or update of raw_app_meta_data on auth.users
for each row
when (new.raw_app_meta_data ? 'sitecompass_username')
execute function public.register_sitecompass_username();

insert into public.sitecompass_accounts (username, user_id, login_email, created_at)
select raw_app_meta_data->>'sitecompass_username', id, email, created_at
  from auth.users
 where raw_app_meta_data ? 'sitecompass_username'
on conflict (user_id) do nothing;
