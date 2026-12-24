create function public.site_position_overview(
  owner_id uuid, requested_site text, rank_source text, requested_date date default null
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with tracked as materialized (
    select id, keyword from public.site_keywords
     where user_id = owner_id and site = requested_site and source = rank_source
  ), dates as materialized (
    select distinct position.observed_on
      from tracked join public.keyword_positions as position on position.keyword_id = tracked.id
  ), selected as (
    select max(observed_on) as observed_on from dates
     where requested_date is null or observed_on <= requested_date
  ), previous as (
    select max(dates.observed_on) as observed_on from dates, selected
     where dates.observed_on < selected.observed_on
  ), recent_dates as (
    select observed_on from dates order by observed_on desc limit 12
  ), chart_dates as (
    select observed_on from recent_dates
    union
    select observed_on from selected where observed_on is not null
  ), distribution as (
    select position.observed_on, count(*) as observed,
           round(avg(position.position), 2) as average,
           array[
             count(*) filter (where position.position <= 3),
             count(*) filter (where position.position > 3 and position.position <= 10),
             count(*) filter (where position.position > 10 and position.position <= 20),
             count(*) filter (where position.position > 20 and position.position <= 100),
             count(*) filter (where position.position > 100)
           ] as bands
      from tracked
      join public.keyword_positions as position on position.keyword_id = tracked.id
      join chart_dates on chart_dates.observed_on = position.observed_on
     group by position.observed_on
  ), ranked as materialized (
    select tracked.keyword, current_rank.position,
           earlier_rank.position - current_rank.position as change
      from tracked cross join selected cross join previous
      join public.keyword_positions as current_rank
        on current_rank.keyword_id = tracked.id and current_rank.observed_on = selected.observed_on
      left join public.keyword_positions as earlier_rank
        on earlier_rank.keyword_id = tracked.id and earlier_rank.observed_on = previous.observed_on
  ), leaders as (
    select * from ranked order by position, keyword limit 5
  ), improved as (
    select * from ranked where change > 0 order by change desc, keyword limit 5
  ), declined as (
    select * from ranked where change < 0 order by change, keyword limit 5
  )
  select jsonb_build_object(
    'tracked', (select count(*) from tracked),
    'dates', coalesce((select jsonb_agg(observed_on order by observed_on desc) from dates), '[]'::jsonb),
    'selected_date', (select observed_on from selected),
    'comparison_date', (select observed_on from previous),
    'history', coalesce((select jsonb_agg(to_jsonb(distribution) order by observed_on) from distribution), '[]'::jsonb),
    'improved_count', (select count(*) from ranked where change > 0),
    'declined_count', (select count(*) from ranked where change < 0),
    'unchanged_count', (select count(*) from ranked where change = 0),
    'leaders', coalesce((select jsonb_agg(to_jsonb(leaders) order by position, keyword) from leaders), '[]'::jsonb),
    'improved', coalesce((select jsonb_agg(to_jsonb(improved) order by change desc, keyword) from improved), '[]'::jsonb),
    'declined', coalesce((select jsonb_agg(to_jsonb(declined) order by change, keyword) from declined), '[]'::jsonb)
  )
$$;

revoke all on function public.site_position_overview(uuid, text, text, date) from public, anon, authenticated;
grant execute on function public.site_position_overview(uuid, text, text, date) to service_role;
