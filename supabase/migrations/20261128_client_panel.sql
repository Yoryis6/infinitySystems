-- Panel del cliente («Mis solicitudes», mis-solicitudes.html) — 28/11/2026.
-- Pedido del usuario: el cliente ve sus solicitudes con relojes como los del Panel
-- Técnico y puede agregar observaciones.
--
-- 1) Para calcular su reloj, el cliente necesita leer:
--    - los tiempos objetivo (no son datos sensibles: los ve cualquier cuenta),
--    - el historial de estados y las pausas, solo de SUS solicitudes.
-- 2) Observaciones del cliente: tabla nueva support_client_notes. El cliente solo
--    escribe en sus solicitudes que no estén cerradas; las leen él, el técnico
--    asignado y los administradores. Autor y fecha los pone el servidor.

-- 1) Lecturas para el reloj del cliente ------------------------------------------
drop policy if exists "El equipo ve los tiempos objetivo" on public.support_sla_policies;
create policy "Las cuentas ven los tiempos objetivo"
  on public.support_sla_policies for select to authenticated
  using (true);

drop policy if exists "Historial: técnico asignado y administradores" on public.support_status_history;
create policy "Historial: cliente, técnico asignado y administradores"
  on public.support_status_history for select to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.support_requests r
      where r.id = support_status_history.request_id
        and (r.user_id = (select auth.uid()) or r.assigned_to = (select auth.uid()))
    )
  );

drop policy if exists "Pausas: técnico asignado y administradores" on public.support_pauses;
create policy "Pausas: cliente, técnico asignado y administradores"
  on public.support_pauses for select to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.support_requests r
      where r.id = support_pauses.request_id
        and (r.user_id = (select auth.uid()) or r.assigned_to = (select auth.uid()))
    )
  );

-- 2) Observaciones del cliente -----------------------------------------------------
create table if not exists public.support_client_notes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.support_requests (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists support_client_notes_request_idx on public.support_client_notes (request_id, created_at);

alter table public.support_client_notes enable row level security;

-- Sin permisos para visitantes sin cuenta; las cuentas solo pueden leer y agregar
-- (no editar ni borrar), y al agregar solo envían la solicitud y el texto: el autor
-- (auth.uid()) y la fecha (now()) los pone el servidor.
revoke all on public.support_client_notes from anon, authenticated;
grant select on public.support_client_notes to authenticated;
grant insert (request_id, message) on public.support_client_notes to authenticated;

create policy "Observaciones: cliente, técnico asignado y administradores"
  on public.support_client_notes for select to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.support_requests r
      where r.id = support_client_notes.request_id
        and (r.user_id = (select auth.uid()) or r.assigned_to = (select auth.uid()))
    )
  );

create policy "El cliente agrega observaciones a sus solicitudes abiertas"
  on public.support_client_notes for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.support_requests r
      where r.id = support_client_notes.request_id
        and r.user_id = (select auth.uid())
        and r.status <> 'cerrado'
    )
  );
