-- Los visitantes envían comentarios a través de submit-comment, que valida el contenido
-- y aplica el límite de envíos en el servidor antes de insertar el estado pendiente.
drop policy if exists "visitors can submit pending comments" on public.comments;
revoke insert on public.comments from anon;
grant select, insert on public.comments to service_role;

-- El rol authenticated conserva el permiso necesario para que el autor modere
-- y añada respuestas desde el panel, sujeto a la política admins can insert comments.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

create table if not exists private.comment_submission_limits (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  attempts integer not null check (attempts > 0)
);
create index if not exists comment_submission_limits_window_idx
  on private.comment_submission_limits (window_started_at);
alter table private.comment_submission_limits enable row level security;
revoke all on private.comment_submission_limits from public, anon, authenticated, service_role;

create or replace function public.take_comment_submission_slot(
  p_fingerprint text,
  p_limit integer default 5,
  p_window_seconds integer default 3600
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_attempts integer;
begin
  if p_fingerprint !~ '^[0-9a-f]{64}$' or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid rate limit input';
  end if;

  delete from private.comment_submission_limits
    where window_started_at < now() - interval '24 hours';

  insert into private.comment_submission_limits as limits (fingerprint, window_started_at, attempts)
  values (p_fingerprint, now(), 1)
  on conflict (fingerprint) do update set
    window_started_at = case
      when limits.window_started_at < now() - make_interval(secs => p_window_seconds)
        then now()
      else limits.window_started_at
    end,
    attempts = case
      when limits.window_started_at < now() - make_interval(secs => p_window_seconds)
        then 1
      else limits.attempts + 1
    end
  returning attempts into current_attempts;

  return current_attempts <= p_limit;
end;
$$;

revoke all on function public.take_comment_submission_slot(text, integer, integer) from public, anon, authenticated;
grant execute on function public.take_comment_submission_slot(text, integer, integer) to service_role;
