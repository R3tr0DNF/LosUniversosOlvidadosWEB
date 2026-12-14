-- The public static build may read only values deliberately moved to pub:* keys.
-- Draft keys and admin metadata remain protected by admin_data RLS.
create or replace function public.get_published_content()
returns table (key text, value jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select d.key, d.value
  from public.admin_data as d
  where d.key like 'pub:%'
  order by d.key;
$$;

revoke all on function public.get_published_content() from public, anon, authenticated;
grant execute on function public.get_published_content() to anon;
