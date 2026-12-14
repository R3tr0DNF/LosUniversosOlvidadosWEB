-- Schema base para comentarios y almacenamiento del panel de admin.
-- Ejecutar una sola vez desde Supabase Dashboard > SQL Editor.

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;
grant select on public.admin_users to authenticated;

create policy "admin can read own membership"
  on public.admin_users
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users as au
    where au.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create table if not exists public.admin_data (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

alter table public.admin_data enable row level security;
revoke all on public.admin_data from anon, authenticated;
grant select, insert, update, delete on public.admin_data to authenticated;

create policy "admins can read admin data"
  on public.admin_data
  for select
  to authenticated
  using (public.is_admin());

create policy "admins can insert admin data"
  on public.admin_data
  for insert
  to authenticated
  with check (public.is_admin());

create policy "admins can update admin data"
  on public.admin_data
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "admins can delete admin data"
  on public.admin_data
  for delete
  to authenticated
  using (public.is_admin());

-- GitHub Pages only receives keys explicitly marked as published. Drafts stay private.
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

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  thread text not null check (char_length(thread) between 1 and 120),
  parent_id uuid,
  name text not null check (char_length(trim(name)) between 1 and 60),
  body text not null check (char_length(trim(body)) between 1 and 3000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  is_author boolean not null default false,
  created_at timestamptz not null default now(),
  constraint comments_id_thread_unique unique (id, thread),
  constraint comments_parent_same_thread_fk
    foreign key (parent_id, thread)
    references public.comments (id, thread)
    on delete cascade
);

create index if not exists comments_thread_status_created_idx
  on public.comments (thread, status, created_at desc);
create index if not exists comments_parent_id_idx
  on public.comments (parent_id);

alter table public.comments enable row level security;
revoke all on public.comments from anon, authenticated;
grant select on public.comments to anon, authenticated;
grant insert on public.comments to authenticated;
grant update, delete on public.comments to authenticated;
grant select, insert on public.comments to service_role;

create policy "read approved comments"
  on public.comments
  for select
  to anon, authenticated
  using (status = 'approved');

create policy "admins can read all comments"
  on public.comments
  for select
  to authenticated
  using (public.is_admin());

create policy "admins can insert comments"
  on public.comments
  for insert
  to authenticated
  with check (public.is_admin());

create policy "admins can moderate comments"
  on public.comments
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "admins can delete comments"
  on public.comments
  for delete
  to authenticated
  using (public.is_admin());

insert into storage.buckets (id, name, public)
values ('admin-assets', 'admin-assets', true)
on conflict (id) do update set public = excluded.public;

create policy "admins can upload admin assets"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'admin-assets' and public.is_admin());

create policy "admins can update admin assets"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'admin-assets' and public.is_admin())
  with check (bucket_id = 'admin-assets' and public.is_admin());

create policy "admins can delete admin assets"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'admin-assets' and public.is_admin());

-- Tras invitar una cuenta en Authentication > Users, registrar su UUID aquí:
-- insert into public.admin_users (user_id)
-- values ('UUID-DE-LA-CUENTA-ADMIN');
