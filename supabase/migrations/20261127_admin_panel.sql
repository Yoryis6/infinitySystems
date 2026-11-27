-- Apartado «Administrador»: el equipo ve todas las solicitudes, responde y cambia el estado.
-- Aplicada en Supabase (proyecto uxznpobdqueqeturrrmg) el 27/11/2026.

-- 1. Quiénes son administradores. Solo se agregan desde el panel de Supabase (SQL o
--    Table Editor); desde el sitio nadie puede volverse administrador.
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.admins is 'Cuentas del equipo de Infinity Systems con acceso al apartado Administrador.';
alter table public.admins enable row level security;
create policy "Cada usuario puede ver si él mismo es administrador"
on public.admins for select to authenticated
using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.admins from anon, authenticated;
grant select on public.admins to authenticated;

-- 2. Función para las reglas: ¿el usuario actual es administrador?
--    Va en un esquema "private" que la API no publica.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

-- 3. Solicitudes: los administradores ven todas y solo pueden cambiar el estado.
create policy "Administradores ven todas las solicitudes"
on public.support_requests for select to authenticated
using ((select private.is_admin()));

create policy "Administradores cambian el estado"
on public.support_requests for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

grant update (status) on public.support_requests to authenticated;

-- 4. Respuestas del equipo (historial). El cliente ve las de sus solicitudes.
create table public.support_replies (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.support_requests (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  message text not null check (char_length(message) between 1 and 10000),
  email_sent boolean not null default false,
  created_at timestamptz not null default now()
);
comment on table public.support_replies is 'Respuestas del equipo a las solicitudes de soporte. El cliente las ve en «Mis solicitudes».';
create index support_replies_request_idx on public.support_replies (request_id, created_at);
create index support_replies_author_idx on public.support_replies (author_id);
alter table public.support_replies enable row level security;

create policy "Clientes ven las respuestas de sus solicitudes; administradores, todas"
on public.support_replies for select to authenticated
using (
  (select private.is_admin())
  or exists (
    select 1 from public.support_requests r
    where r.id = request_id and r.user_id = (select auth.uid())
  )
);

create policy "Solo administradores responden"
on public.support_replies for insert to authenticated
with check ((select private.is_admin()) and author_id = (select auth.uid()) and email_sent = false);

revoke update, delete on public.support_replies from anon, authenticated;
grant select, insert on public.support_replies to authenticated;
-- email_sent lo marca solo la función notify-client (con la clave de servicio).

-- 5. Primer administrador: la cuenta de Diomedes.
insert into public.admins (user_id) values ('c6fde509-bd34-4188-aab3-b4d849161dfc');
