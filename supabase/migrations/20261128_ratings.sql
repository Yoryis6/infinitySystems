-- Calificaciones del cliente (pedido del usuario, 28/11/2026): cuando su solicitud
-- está solucionada o cerrada, el cliente califica al técnico y al servicio (1 a 5
-- estrellas) y puede dejar un comentario. El administrador ve el ranking de técnicos
-- y la calificación de cada servicio; cada técnico ve las suyas.
create table if not exists public.support_ratings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.support_requests (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  technician_id uuid references auth.users (id) on delete set null,
  tech_score smallint not null check (tech_score between 1 and 5),
  service_score smallint not null check (service_score between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_ratings_technician_idx on public.support_ratings (technician_id);

alter table public.support_ratings enable row level security;

-- El técnico calificado y las fechas los pone el servidor: el cliente solo envía la
-- solicitud, las estrellas y el comentario.
create or replace function private.prepare_rating()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.created_at := now();
    select r.assigned_to into new.technician_id from public.support_requests r where r.id = new.request_id;
  else
    new.request_id := old.request_id;
    new.user_id := old.user_id;
    new.technician_id := old.technician_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists support_ratings_prepare on public.support_ratings;
create trigger support_ratings_prepare
  before insert or update on public.support_ratings
  for each row execute function private.prepare_rating();

revoke all on public.support_ratings from anon, authenticated;
grant select on public.support_ratings to authenticated;
grant insert (request_id, tech_score, service_score, comment) on public.support_ratings to authenticated;
grant update (tech_score, service_score, comment) on public.support_ratings to authenticated;

create policy "Calificaciones: cliente, técnico calificado y administradores"
  on public.support_ratings for select to authenticated
  using (
    user_id = (select auth.uid())
    or technician_id = (select auth.uid())
    or (select private.is_admin())
  );

create policy "El cliente califica sus solicitudes terminadas"
  on public.support_ratings for insert to authenticated
  with check (
    exists (
      select 1 from public.support_requests r
      where r.id = support_ratings.request_id
        and r.user_id = (select auth.uid())
        and r.status in ('solucionado', 'cerrado')
    )
  );

create policy "El cliente cambia su calificación"
  on public.support_ratings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter publication supabase_realtime add table public.support_ratings;
