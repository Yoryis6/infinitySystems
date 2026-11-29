-- El tipo de falla solo lo cambia el cliente (decisión del usuario, 28/11/2026).
-- Antes el técnico podía corregirlo desde el detalle del Panel Técnico.
-- Ahora:
--   * Nadie del equipo (técnico ni administrador) puede cambiar fault_type.
--   * El cliente lo cambia desde «Mis solicitudes» con la función
--     client_set_fault_type, que comprueba que la solicitud sea suya y no esté cerrada.
-- Las tareas del servidor (sin sesión, auth.uid() nulo) no se ven afectadas.

create or replace function private.guard_request_update()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if auth.uid() is null then
    return new;
  end if;
  -- Cambio del tipo de falla hecho por el cliente con client_set_fault_type:
  -- solo puede tocar ese campo.
  if current_setting('infinity.cambio_falla', true) = '1' then
    if (to_jsonb(new) - 'fault_type' - 'updated_at') is distinct from (to_jsonb(old) - 'fault_type' - 'updated_at') then
      raise exception 'Solo se puede cambiar el tipo de falla' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.fault_type is distinct from old.fault_type then
    raise exception 'El tipo de falla solo lo cambia el cliente desde «Mis solicitudes»' using errcode = '42501';
  end if;
  if current_setting('infinity.action', true) = '1' then
    return new;
  end if;
  if private.is_admin() then
    if new.assigned_to is distinct from old.assigned_to then
      if new.assigned_to is null and new.status in ('asignado', 'aceptada') then new.status := 'pendiente'; end if;
      if new.assigned_to is not null and new.status in ('pendiente', 'aceptada') then new.status := 'asignado'; end if;
    end if;
    return new;
  end if;
  if (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
    raise exception 'Usa los botones del panel para cambiar el estado' using errcode = '42501';
  end if;
  return new;
end;
$function$;

-- «security definer» a propósito: el cliente no tiene permiso de UPDATE sobre
-- support_requests; esta función valida dentro que la solicitud sea suya.
create or replace function public.client_set_fault_type(p_request_id uuid, p_fault_type text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para cambiar tu solicitud' using errcode = '42501';
  end if;
  if p_fault_type not in ('red', 'hardware', 'impresora', 'camaras', 'software', 'mantenimiento', 'otro') then
    raise exception 'Tipo de falla no válido' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.support_requests r
    where r.id = p_request_id and r.user_id = auth.uid() and r.status <> 'cerrado'
  ) then
    raise exception 'No puedes cambiar esta solicitud' using errcode = '42501';
  end if;
  perform set_config('infinity.cambio_falla', '1', true);
  update public.support_requests set fault_type = p_fault_type where id = p_request_id;
  perform set_config('infinity.cambio_falla', '', true);
end;
$function$;

revoke all on function public.client_set_fault_type(uuid, text) from public, anon;
grant execute on function public.client_set_fault_type(uuid, text) to authenticated;
