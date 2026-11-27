-- Equipo de soporte con roles: «admin» (todo) y «tecnico» (atiende solicitudes).
-- Reemplaza la tabla admins. Aplicada en Supabase (uxznpobdqueqeturrrmg) el 27/11/2026.

-- 1. Tabla del equipo.
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'tecnico')),
  display_name text not null check (char_length(display_name) between 1 and 120),
  email text not null,
  created_at timestamptz not null default now()
);
comment on table public.staff is 'Equipo de Infinity Systems: administradores y técnicos con acceso al panel de soporte.';
insert into public.staff (user_id, role, display_name, email)
select a.user_id, 'admin',
       coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), split_part(u.email, '@', 1)),
       u.email
from public.admins a join auth.users u on u.id = a.user_id;

-- 2. Funciones para las reglas.
create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()));
$$;
create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()) and role = 'admin');
$$;
revoke all on function private.is_staff() from public;
grant execute on function private.is_staff() to authenticated;

-- 3. El equipo se ve entre sí (para asignar solicitudes). Solo se cambia con las funciones de abajo.
alter table public.staff enable row level security;
create policy "El equipo ve al equipo" on public.staff for select to authenticated
using ((select private.is_staff()) or user_id = (select auth.uid()));
revoke insert, update, delete on public.staff from anon, authenticated;
grant select on public.staff to authenticated;

-- Agregar o cambiar el rol de alguien del equipo (solo administradores).
-- El asesor de Supabase avisa que es «security definer» llamable por usuarios: es a propósito,
-- la función misma rechaza a quien no sea administrador (probado).
-- La persona debe haber creado su cuenta en el sitio y verificado su correo.
create or replace function public.staff_upsert(p_email text, p_role text)
returns public.staff
language plpgsql security definer set search_path = '' as $$
declare
  target auth.users%rowtype;
  result public.staff;
begin
  if not private.is_admin() then
    raise exception 'Solo un administrador puede gestionar el equipo' using errcode = '42501';
  end if;
  if p_role not in ('admin', 'tecnico') then
    raise exception 'Rol no válido' using errcode = '22023';
  end if;
  select * into target from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if not found then
    raise exception 'No existe una cuenta con ese correo' using errcode = 'P0002';
  end if;
  if target.email_confirmed_at is null then
    raise exception 'Esa cuenta aún no ha verificado su correo' using errcode = 'P0001';
  end if;
  if target.id = auth.uid() and p_role <> 'admin' then
    raise exception 'No puedes quitarte tu propio rol de administrador' using errcode = 'P0001';
  end if;
  insert into public.staff (user_id, role, display_name, email)
  values (
    target.id, p_role,
    coalesce(nullif(target.raw_user_meta_data ->> 'full_name', ''), split_part(target.email, '@', 1)),
    target.email
  )
  on conflict (user_id) do update set role = excluded.role
  returning * into result;
  return result;
end;
$$;

create or replace function public.staff_remove(p_user_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Solo un administrador puede gestionar el equipo' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'No puedes quitarte a ti mismo del equipo' using errcode = 'P0001';
  end if;
  delete from public.staff where user_id = p_user_id;
end;
$$;
revoke all on function public.staff_upsert(text, text) from public, anon;
revoke all on function public.staff_remove(uuid) from public, anon;
grant execute on function public.staff_upsert(text, text) to authenticated;
grant execute on function public.staff_remove(uuid) to authenticated;

-- 4. Asignar solicitudes a un técnico.
alter table public.support_requests
  add column assigned_to uuid references auth.users (id) on delete set null;
create index support_requests_assigned_idx on public.support_requests (assigned_to);
grant update (assigned_to) on public.support_requests to authenticated;

-- 5. Reglas: lo que antes era «administradores» ahora es «equipo» (admin + técnicos),
--    salvo cambiar los tiempos objetivo, que sigue siendo solo de administradores.
drop policy "Administradores ven todas las solicitudes" on public.support_requests;
drop policy "Administradores cambian el estado" on public.support_requests;
create policy "El equipo ve todas las solicitudes" on public.support_requests for select to authenticated
using ((select private.is_staff()));
create policy "El equipo cambia estado, prioridad y asignación" on public.support_requests for update to authenticated
using ((select private.is_staff())) with check ((select private.is_staff()));

drop policy "Clientes ven las respuestas de sus solicitudes; administradores, todas" on public.support_replies;
drop policy "Solo administradores responden" on public.support_replies;
create policy "Clientes ven las respuestas de sus solicitudes; el equipo, todas" on public.support_replies for select to authenticated
using (
  (select private.is_staff())
  or exists (select 1 from public.support_requests r where r.id = request_id and r.user_id = (select auth.uid()))
);
create policy "Solo el equipo responde" on public.support_replies for insert to authenticated
with check ((select private.is_staff()) and author_id = (select auth.uid()) and email_sent = false);

drop policy "Administradores ven el historial de estados" on public.support_status_history;
create policy "El equipo ve el historial de estados" on public.support_status_history for select to authenticated
using ((select private.is_staff()));

drop policy "Administradores ven los tiempos objetivo" on public.support_sla_policies;
create policy "El equipo ve los tiempos objetivo" on public.support_sla_policies for select to authenticated
using ((select private.is_staff()));
-- «Administradores cambian los tiempos objetivo» se mantiene (private.is_admin ahora lee staff).

-- 6. La tabla admins ya no se usa.
drop table public.admins;
