-- Servicio en sitio: estados de campo, pausas, número de ticket, tipo de falla,
-- técnicos por ciudad con asignación automática, rechazo con reasignación,
-- técnicos ven solo lo suyo y cierre automático 24 h después de solucionado.
-- Aplicada en Supabase (uxznpobdqueqeturrrmg) el 27/11/2026.

-- 1. Estados nuevos.
--    pendiente (sin técnico) → asignado (esperando que acepte) → aceptada → en_camino
--    → en_sitio → en_proceso → solucionado → cerrado (automático a las 24 h).
alter table public.support_requests drop constraint support_requests_status_check;
update public.support_requests set status = case status
  when 'recibida' then case when assigned_to is null then 'pendiente' else 'asignado' end
  when 'resuelta' then 'solucionado'
  when 'cerrada' then 'cerrado'
  else status end;
update public.support_status_history set
  to_status = case to_status when 'recibida' then 'pendiente' when 'resuelta' then 'solucionado' when 'cerrada' then 'cerrado' else to_status end,
  from_status = case from_status when 'recibida' then 'pendiente' when 'resuelta' then 'solucionado' when 'cerrada' then 'cerrado' else from_status end;
alter table public.support_requests alter column status set default 'pendiente';
alter table public.support_requests add constraint support_requests_status_check
  check (status in ('pendiente', 'asignado', 'aceptada', 'en_camino', 'en_sitio', 'en_proceso', 'solucionado', 'cerrado'));

-- 2. Número de ticket legible (#INF-0001), tipo de falla y pausa actual.
alter table public.support_requests add column ticket_number bigint generated always as identity;
alter table public.support_requests add constraint support_requests_ticket_number_key unique (ticket_number);
alter table public.support_requests add column fault_type text not null default 'otro'
  check (fault_type in ('red', 'hardware', 'impresora', 'camaras', 'software', 'mantenimiento', 'otro'));
alter table public.support_requests add column paused_at timestamptz;
alter table public.support_requests add column pause_reason text check (char_length(pause_reason) <= 300);
grant update (fault_type) on public.support_requests to authenticated;

-- 3. Pausas (esperando al cliente, un repuesto…): el reloj del tiempo objetivo se detiene.
create table public.support_pauses (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.support_requests (id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 300),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_by uuid references auth.users (id) on delete set null
);
create index support_pauses_request_idx on public.support_pauses (request_id, started_at);
create index support_pauses_created_by_idx on public.support_pauses (created_by);
alter table public.support_pauses enable row level security;
revoke insert, update, delete on public.support_pauses from anon, authenticated;
grant select on public.support_pauses to authenticated;

-- 4. Rechazos: el técnico es independiente y puede no aceptar un servicio.
create table public.support_rejections (
  request_id uuid not null references public.support_requests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (request_id, user_id)
);
create index support_rejections_user_idx on public.support_rejections (user_id);
alter table public.support_rejections enable row level security;
revoke insert, update, delete on public.support_rejections from anon, authenticated;
grant select on public.support_rejections to authenticated;
create policy "Administradores ven los rechazos" on public.support_rejections for select to authenticated
using ((select private.is_admin()));

-- 5. Técnicos: ciudades que atienden y si están disponibles para recibir servicios.
alter table public.staff add column cities text[] not null default '{}';
alter table public.staff add column available boolean not null default true;

create or replace function private.norm_city(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(
    lower(translate(trim(coalesce(p, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')),
    '[\s,]*d\.?\s*c\.?$', '')
$$;

-- El técnico disponible de esa ciudad con menos servicios abiertos.
create or replace function private.pick_technician(p_city text, p_exclude uuid[])
returns uuid language sql stable security definer set search_path = '' as $$
  select s.user_id
  from public.staff s
  where s.available
    and not (s.user_id = any (coalesce(p_exclude, '{}')))
    and exists (select 1 from unnest(s.cities) c where private.norm_city(c) = private.norm_city(p_city))
  order by (
    select count(*) from public.support_requests r
    where r.assigned_to = s.user_id and r.status not in ('solucionado', 'cerrado')
  ), s.created_at
  limit 1
$$;

-- 6. Al crear una solicitud: se asigna sola por ciudad. El cliente no elige estado,
--    técnico ni prioridad.
create or replace function private.prepare_new_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    new.priority := 'media';
    new.paused_at := null;
    new.pause_reason := null;
    new.assigned_to := private.pick_technician(new.city, '{}');
  end if;
  new.status := case when new.assigned_to is null then 'pendiente' else 'asignado' end;
  return new;
end;
$$;
revoke all on function private.prepare_new_request() from public;
create trigger support_requests_prepare_new
before insert on public.support_requests
for each row execute function private.prepare_new_request();

drop policy "Clientes crean solicitudes a su nombre y en estado recibida" on public.support_requests;
create policy "Clientes crean solicitudes a su nombre" on public.support_requests for insert to authenticated
with check ((select auth.uid()) = user_id and status in ('pendiente', 'asignado'));

-- 7. Cambios directos: el administrador puede todo; el técnico solo corrige el tipo de
--    falla. Los demás cambios del técnico pasan por support_action (que valida el flujo).
create or replace function private.guard_request_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or current_setting('infinity.action', true) = '1' then
    return new; -- tareas del sistema (cierre automático) o support_action
  end if;
  if private.is_admin() then
    if new.assigned_to is distinct from old.assigned_to then
      if new.assigned_to is null and new.status in ('asignado', 'aceptada') then new.status := 'pendiente'; end if;
      if new.assigned_to is not null and new.status in ('pendiente', 'aceptada') then new.status := 'asignado'; end if;
    end if;
    return new;
  end if;
  if (to_jsonb(new) - 'fault_type' - 'updated_at') is distinct from (to_jsonb(old) - 'fault_type' - 'updated_at') then
    raise exception 'Usa los botones del panel para cambiar el estado' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_request_update() from public;
create trigger support_requests_guard_update
before update on public.support_requests
for each row execute function private.guard_request_update();

-- 8. Acciones del panel (botones rápidos), con las reglas del flujo.
create or replace function public.support_action(p_request_id uuid, p_action text, p_reason text default null, p_user uuid default null)
returns public.support_requests
language plpgsql security definer set search_path = '' as $$
declare
  r public.support_requests;
  me uuid := auth.uid();
  admin boolean := private.is_admin();
  next_tech uuid;
  reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into r from public.support_requests where id = p_request_id for update;
  if not found then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  if not admin and (r.assigned_to is distinct from me or not private.is_staff()) then
    raise exception 'Esta solicitud no está asignada a ti' using errcode = '42501';
  end if;
  if p_action in ('reabrir', 'cerrar', 'asignar', 'desasignar') and not admin then
    raise exception 'Solo un administrador puede hacer esto' using errcode = '42501';
  end if;

  perform set_config('infinity.action', '1', true);

  if p_action = 'aceptar' then
    if r.status <> 'asignado' then raise exception 'Solo se acepta un servicio asignado' using errcode = 'P0001'; end if;
    update public.support_requests set status = 'aceptada' where id = r.id;

  elsif p_action = 'rechazar' then
    if r.status not in ('asignado', 'aceptada') or r.assigned_to is null then
      raise exception 'Solo se rechaza un servicio antes de salir hacia el cliente' using errcode = 'P0001';
    end if;
    insert into public.support_rejections (request_id, user_id, reason)
    values (r.id, r.assigned_to, reason) on conflict do nothing;
    next_tech := private.pick_technician(r.city, array(select user_id from public.support_rejections where request_id = r.id));
    update public.support_requests
    set assigned_to = next_tech, status = case when next_tech is null then 'pendiente' else 'asignado' end
    where id = r.id;

  elsif p_action = 'en_camino' then
    if r.status <> 'aceptada' then raise exception 'Primero acepta el servicio' using errcode = 'P0001'; end if;
    update public.support_requests set status = 'en_camino' where id = r.id;

  elsif p_action = 'llegue' then
    if r.status <> 'en_camino' then raise exception 'Primero marca «En camino»' using errcode = 'P0001'; end if;
    update public.support_requests set status = 'en_sitio' where id = r.id;

  elsif p_action = 'iniciar' then
    if r.status <> 'en_sitio' then raise exception 'Primero marca que llegaste al sitio' using errcode = 'P0001'; end if;
    update public.support_requests set status = 'en_proceso' where id = r.id;

  elsif p_action = 'pausar' then
    if r.status not in ('en_sitio', 'en_proceso') then raise exception 'Solo se pausa un servicio en sitio o en proceso' using errcode = 'P0001'; end if;
    if r.paused_at is not null then raise exception 'El servicio ya está en pausa' using errcode = 'P0001'; end if;
    if reason is null then raise exception 'Escribe el motivo de la pausa' using errcode = 'P0001'; end if;
    insert into public.support_pauses (request_id, reason, created_by) values (r.id, reason, me);
    update public.support_requests set paused_at = now(), pause_reason = reason where id = r.id;

  elsif p_action = 'reanudar' then
    if r.paused_at is null then raise exception 'El servicio no está en pausa' using errcode = 'P0001'; end if;
    update public.support_pauses set ended_at = now() where request_id = r.id and ended_at is null;
    update public.support_requests set paused_at = null, pause_reason = null where id = r.id;

  elsif p_action = 'solucionar' then
    if r.status not in ('en_sitio', 'en_proceso') then raise exception 'Solo se soluciona un servicio en sitio o en proceso' using errcode = 'P0001'; end if;
    update public.support_pauses set ended_at = now() where request_id = r.id and ended_at is null;
    update public.support_requests set status = 'solucionado', paused_at = null, pause_reason = null where id = r.id;

  elsif p_action = 'reabrir' then
    if r.status not in ('solucionado', 'cerrado') then raise exception 'Solo se reabre un servicio solucionado o cerrado' using errcode = 'P0001'; end if;
    update public.support_requests set status = case when assigned_to is null then 'pendiente' else 'en_proceso' end where id = r.id;

  elsif p_action = 'cerrar' then
    if r.status <> 'solucionado' then raise exception 'Solo se cierra un servicio solucionado' using errcode = 'P0001'; end if;
    update public.support_requests set status = 'cerrado' where id = r.id;

  elsif p_action = 'asignar' then
    if p_user is null or not exists (select 1 from public.staff where user_id = p_user) then
      raise exception 'Elige un técnico del equipo' using errcode = 'P0001';
    end if;
    update public.support_requests
    set assigned_to = p_user,
        status = case when status in ('pendiente', 'asignado', 'aceptada') then 'asignado' else status end
    where id = r.id;

  elsif p_action = 'desasignar' then
    update public.support_requests
    set assigned_to = null,
        status = case when status in ('asignado', 'aceptada') then 'pendiente' else status end
    where id = r.id;

  else
    raise exception 'Acción no válida' using errcode = '22023';
  end if;

  perform set_config('infinity.action', '', true);
  select * into r from public.support_requests where id = p_request_id;
  return r;
end;
$$;
revoke all on function public.support_action(uuid, text, text, uuid) from public, anon;
grant execute on function public.support_action(uuid, text, text, uuid) to authenticated;

-- 9. Reglas: el administrador ve todo; el técnico, solo lo que tiene asignado.
drop policy "El equipo ve todas las solicitudes" on public.support_requests;
drop policy "El equipo cambia estado, prioridad y asignación" on public.support_requests;
create policy "Administradores ven todo; técnicos, lo asignado" on public.support_requests for select to authenticated
using ((select private.is_admin()) or assigned_to = (select auth.uid()));
create policy "Administradores cambian todo; técnicos, lo asignado" on public.support_requests for update to authenticated
using ((select private.is_admin()) or assigned_to = (select auth.uid()))
with check ((select private.is_admin()) or assigned_to = (select auth.uid()));

drop policy "Clientes ven las respuestas de sus solicitudes; el equipo, toda" on public.support_replies;
drop policy "Solo el equipo responde" on public.support_replies;
create policy "Respuestas: cliente, técnico asignado y administradores" on public.support_replies for select to authenticated
using (
  (select private.is_admin())
  or exists (select 1 from public.support_requests r where r.id = request_id and (r.user_id = (select auth.uid()) or r.assigned_to = (select auth.uid())))
);
create policy "Responden el técnico asignado y los administradores" on public.support_replies for insert to authenticated
with check (
  author_id = (select auth.uid()) and email_sent = false
  and ((select private.is_admin()) or exists (select 1 from public.support_requests r where r.id = request_id and r.assigned_to = (select auth.uid())))
);

drop policy "El equipo ve el historial de estados" on public.support_status_history;
create policy "Historial: técnico asignado y administradores" on public.support_status_history for select to authenticated
using ((select private.is_admin()) or exists (select 1 from public.support_requests r where r.id = request_id and r.assigned_to = (select auth.uid())));

create policy "Pausas: técnico asignado y administradores" on public.support_pauses for select to authenticated
using ((select private.is_admin()) or exists (select 1 from public.support_requests r where r.id = request_id and r.assigned_to = (select auth.uid())));

-- 10. Equipo: ciudades (administrador) y disponibilidad (el propio técnico).
create or replace function public.staff_update(p_user_id uuid, p_cities text[], p_available boolean)
returns public.staff language plpgsql security definer set search_path = '' as $$
declare result public.staff;
begin
  if not private.is_admin() then
    raise exception 'Solo un administrador puede gestionar el equipo' using errcode = '42501';
  end if;
  update public.staff
  set cities = coalesce((select array_agg(distinct trim(c)) from unnest(p_cities) c where trim(c) <> ''), '{}'),
      available = coalesce(p_available, available)
  where user_id = p_user_id
  returning * into result;
  return result;
end;
$$;
create or replace function public.staff_set_available(p_available boolean)
returns public.staff language plpgsql security definer set search_path = '' as $$
declare result public.staff;
begin
  update public.staff set available = p_available where user_id = auth.uid() returning * into result;
  if result is null then
    raise exception 'No eres parte del equipo' using errcode = '42501';
  end if;
  return result;
end;
$$;
revoke all on function public.staff_update(uuid, text[], boolean) from public, anon;
revoke all on function public.staff_set_available(boolean) from public, anon;
grant execute on function public.staff_update(uuid, text[], boolean) to authenticated;
grant execute on function public.staff_set_available(boolean) to authenticated;

-- 11. Cierre automático: «solucionado» pasa a «cerrado» 24 h después.
create or replace function private.auto_close_solved()
returns integer language plpgsql security definer set search_path = '' as $$
declare closed integer;
begin
  update public.support_requests r set status = 'cerrado'
  where r.status = 'solucionado'
    and (select max(h.changed_at) from public.support_status_history h
         where h.request_id = r.id and h.to_status = 'solucionado') < now() - interval '24 hours';
  get diagnostics closed = row_count;
  return closed;
end;
$$;
revoke all on function private.auto_close_solved() from public;

create extension if not exists pg_cron;
select cron.schedule('cerrar-solucionadas', '17 * * * *', 'select private.auto_close_solved()');
