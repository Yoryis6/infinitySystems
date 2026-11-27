-- «Trabaja con nosotros»: postulaciones de técnicos aliados (freelance) con hoja de vida.
-- Aplicada en Supabase (uxznpobdqueqeturrrmg) el 27/11/2026.

-- 1. Postulaciones: una por cuenta (se puede actualizar).
create table public.job_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 100),
  last_name text not null check (char_length(last_name) between 1 and 100),
  email text not null check (char_length(email) between 3 and 254),
  phone text not null check (char_length(phone) between 7 and 30),
  city text not null check (char_length(city) between 1 and 100),
  zones text check (char_length(zones) <= 500),
  specialties text[] not null default '{}',
  experience text not null check (experience in ('menos_1', '1_3', '3_5', 'mas_5')),
  availability text[] not null default '{}',
  transport text not null check (transport in ('moto', 'carro', 'bicicleta', 'publico', 'ninguno')),
  own_tools boolean not null default false,
  about text check (char_length(about) <= 3000),
  cv_path text check (char_length(cv_path) <= 300),
  data_consent_at timestamptz not null,
  terms_consent_at timestamptz not null,
  status text not null default 'nuevo'
    check (status in ('nuevo', 'revision', 'entrevista', 'contratado', 'descartado')),
  admin_notes text check (char_length(admin_notes) <= 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.job_applications is 'Postulaciones de «Trabaja con nosotros» (técnicos aliados independientes).';
create index job_applications_status_idx on public.job_applications (status, created_at desc);

create trigger job_applications_set_updated_at
before update on public.job_applications
for each row execute function public.set_updated_at();

-- El postulante no puede cambiar su estado ni las notas internas; solo un administrador.
create or replace function private.protect_application_review()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    if tg_op = 'INSERT' then
      new.status := 'nuevo';
      new.admin_notes := null;
    elsif new.status is distinct from old.status or new.admin_notes is distinct from old.admin_notes then
      raise exception 'Solo un administrador puede cambiar el estado de la postulación' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.protect_application_review() from public;
create trigger job_applications_protect_review
before insert or update on public.job_applications
for each row execute function private.protect_application_review();

alter table public.job_applications enable row level security;
create policy "Cada postulante ve su postulación; administradores, todas"
on public.job_applications for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "Cada cuenta crea su propia postulación"
on public.job_applications for insert to authenticated
with check (user_id = (select auth.uid()));
create policy "El postulante actualiza la suya; administradores, todas"
on public.job_applications for update to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()))
with check (user_id = (select auth.uid()) or (select private.is_admin()));
revoke delete on public.job_applications from anon, authenticated;
grant select, insert, update on public.job_applications to authenticated;

-- 2. Hojas de vida: almacenamiento PRIVADO, solo PDF de hasta 5 MB.
--    Cada cuenta sube a su carpeta <user_id>/; solo el dueño y los administradores la leen.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hojas-de-vida', 'hojas-de-vida', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

create policy "Postulante sube su hoja de vida"
on storage.objects for insert to authenticated
with check (bucket_id = 'hojas-de-vida' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Postulante reemplaza su hoja de vida"
on storage.objects for update to authenticated
using (bucket_id = 'hojas-de-vida' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'hojas-de-vida' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Postulante y administradores leen hojas de vida"
on storage.objects for select to authenticated
using (bucket_id = 'hojas-de-vida' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));
