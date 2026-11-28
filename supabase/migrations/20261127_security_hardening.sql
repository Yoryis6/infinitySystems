-- Endurecimiento tras la auditoría de seguridad del 27/11/2026.
-- Aplicada en Supabase (uxznpobdqueqeturrrmg) el 27/11/2026.

-- 1. Permisos de más. Supabase da por defecto a los roles de la API (anon y authenticated)
--    permisos como TRUNCATE (vaciar tabla, que no respeta RLS), TRIGGER y REFERENCES.
--    La API no los usa, pero se quitan por si acaso (defensa en profundidad).
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
--    El visitante sin sesión (anon) no necesita ninguna tabla: todo pide cuenta.
revoke all on all tables in schema public from anon;
--    Lo mismo para tablas futuras creadas por el dueño de la base de datos.
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke truncate, trigger, references on tables from authenticated;

-- 2. Fechas que decide el servidor, no el navegador.
--    Antes, un cliente podía crear una solicitud con una fecha de llegada falsa (por ejemplo,
--    de hace un mes) y así alterar los relojes de tiempo objetivo y las estadísticas.
create or replace function private.prepare_new_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    new.priority := 'media';
    new.paused_at := null;
    new.pause_reason := null;
    new.created_at := now();
    new.updated_at := now();
    new.assigned_to := private.pick_technician(new.city, '{}');
  end if;
  new.status := case when new.assigned_to is null then 'pendiente' else 'asignado' end;
  return new;
end;
$$;

--    Postulaciones: la fecha de envío y la de cada autorización las pone el servidor,
--    y no se pueden cambiar después (son la prueba del consentimiento, Ley 1581).
create or replace function private.protect_application_review()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    if tg_op = 'INSERT' then
      new.status := 'nuevo';
      new.admin_notes := null;
      new.created_at := now();
      new.data_consent_at := now();
      new.terms_consent_at := now();
    else
      if new.status is distinct from old.status or new.admin_notes is distinct from old.admin_notes then
        raise exception 'Solo un administrador puede cambiar el estado de la postulación' using errcode = '42501';
      end if;
      new.user_id := old.user_id;
      new.created_at := old.created_at;
      new.data_consent_at := old.data_consent_at;
      new.terms_consent_at := old.terms_consent_at;
      -- La hoja de vida solo puede estar en la carpeta del propio postulante.
      if new.cv_path is not null and split_part(new.cv_path, '/', 1) <> old.user_id::text then
        raise exception 'Archivo no válido' using errcode = '42501';
      end if;
    end if;
    if tg_op = 'INSERT' and new.cv_path is not null and split_part(new.cv_path, '/', 1) <> new.user_id::text then
      raise exception 'Archivo no válido' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- 3. Una sola regla de lectura en support_requests (antes eran dos; el asesor de
--    rendimiento de Supabase lo marcaba). Mismo resultado: el cliente ve las suyas,
--    el técnico las asignadas y el administrador todas.
drop policy "Clientes ven sus propias solicitudes" on public.support_requests;
drop policy "Administradores ven todo; técnicos, lo asignado" on public.support_requests;
create policy "Ver solicitudes: propias, asignadas o todas si es administrador"
on public.support_requests for select to authenticated
using (
  user_id = (select auth.uid())
  or assigned_to = (select auth.uid())
  or (select private.is_admin())
);
