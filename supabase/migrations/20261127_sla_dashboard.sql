-- Tiempos de atención (ANS/SLA) y tablero de monitoreo del apartado Administrador.
-- Aplicada en Supabase (proyecto uxznpobdqueqeturrrmg) el 27/11/2026.

-- 1. Prioridad de cada solicitud (la fija el equipo). Define los tiempos objetivo.
alter table public.support_requests
  add column priority text not null default 'media'
  check (priority in ('baja', 'media', 'alta', 'critica'));
grant update (priority) on public.support_requests to authenticated;

-- 2. Tiempos objetivo por prioridad, en minutos (editables desde el tablero).
--    response = desde que llega hasta que se atiende (sale de «recibida» o se responde).
--    resolution = desde que llega hasta que queda «resuelta» o «cerrada».
create table public.support_sla_policies (
  priority text primary key check (priority in ('baja', 'media', 'alta', 'critica')),
  response_minutes integer not null check (response_minutes between 1 and 43200),
  resolution_minutes integer not null check (resolution_minutes between 1 and 129600),
  updated_at timestamptz not null default now()
);
comment on table public.support_sla_policies is 'Tiempos objetivo de atención y solución por prioridad (en minutos).';
insert into public.support_sla_policies (priority, response_minutes, resolution_minutes) values
  ('critica', 60, 240),
  ('alta', 240, 1440),
  ('media', 480, 4320),
  ('baja', 1440, 7200);
alter table public.support_sla_policies enable row level security;
create policy "Administradores ven los tiempos objetivo"
on public.support_sla_policies for select to authenticated using ((select private.is_admin()));
create policy "Administradores cambian los tiempos objetivo"
on public.support_sla_policies for update to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));
revoke insert, delete, update on public.support_sla_policies from anon, authenticated;
grant select on public.support_sla_policies to authenticated;
grant update (response_minutes, resolution_minutes) on public.support_sla_policies to authenticated;

create trigger support_sla_policies_set_updated_at
before update on public.support_sla_policies
for each row execute function public.set_updated_at();

-- 3. Historial de estados: cuándo entró cada solicitud a cada estado.
create table public.support_status_history (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.support_requests (id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);
comment on table public.support_status_history is 'Cada cambio de estado de una solicitud (lo llena un disparador).';
create index support_status_history_request_idx on public.support_status_history (request_id, changed_at);
create index support_status_history_changed_by_idx on public.support_status_history (changed_by);
alter table public.support_status_history enable row level security;
create policy "Administradores ven el historial de estados"
on public.support_status_history for select to authenticated using ((select private.is_admin()));
revoke insert, update, delete on public.support_status_history from anon, authenticated;
grant select on public.support_status_history to authenticated;

create or replace function private.log_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.support_status_history (request_id, from_status, to_status, changed_by, changed_at)
    values (new.id, null, new.status, auth.uid(), new.created_at);
  elsif new.status is distinct from old.status then
    insert into public.support_status_history (request_id, from_status, to_status, changed_by)
    values (new.id, old.status, new.status, auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function private.log_status_change() from public;

create trigger support_requests_log_status
after insert or update of status on public.support_requests
for each row execute function private.log_status_change();

-- Solicitudes que ya existían: registrar su llegada.
insert into public.support_status_history (request_id, from_status, to_status, changed_at)
select id, null, 'recibida', created_at from public.support_requests;
insert into public.support_status_history (request_id, from_status, to_status, changed_at)
select id, 'recibida', status, updated_at from public.support_requests where status <> 'recibida';
