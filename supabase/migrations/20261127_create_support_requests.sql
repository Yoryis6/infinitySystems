-- Copia de la migración aplicada en Supabase (proyecto infinitySystems, uxznpobdqueqeturrrmg)
-- el 27/11/2026. Se guarda aquí como referencia y para poder recrear la base de datos.

-- Solicitudes de soporte de los clientes registrados de Infinity Systems.
create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 100),
  last_name text not null check (char_length(last_name) between 1 and 100),
  email text not null check (char_length(email) between 3 and 254),
  phone text check (char_length(phone) <= 30),
  city text not null check (char_length(city) between 1 and 100),
  neighborhood text check (char_length(neighborhood) <= 100),
  address text check (char_length(address) <= 200),
  message text not null check (char_length(message) between 1 and 10000),
  status text not null default 'recibida'
    check (status in ('recibida', 'en_proceso', 'resuelta', 'cerrada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.support_requests is 'Solicitudes de soporte de TI enviadas por clientes con sesión iniciada.';
comment on column public.support_requests.status is 'recibida | en_proceso | resuelta | cerrada. Solo el equipo de Infinity Systems la cambia (desde el panel de Supabase).';

create index support_requests_user_created_idx on public.support_requests (user_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger support_requests_set_updated_at
before update on public.support_requests
for each row execute function public.set_updated_at();

alter table public.support_requests enable row level security;

create policy "Clientes ven sus propias solicitudes"
on public.support_requests
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Clientes crean solicitudes a su nombre y en estado recibida"
on public.support_requests
for insert
to authenticated
with check ((select auth.uid()) = user_id and status = 'recibida');

revoke update, delete on public.support_requests from anon, authenticated;
grant select, insert on public.support_requests to authenticated;

-- La función del disparador de eventos "ensure_rls" no debe poder llamarse desde la API.
revoke execute on function public.rls_auto_enable() from anon, authenticated, public;
