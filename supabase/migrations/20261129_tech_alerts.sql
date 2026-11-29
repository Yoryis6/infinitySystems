-- Avisos por correo al técnico según el tiempo de cada servicio (pedido del usuario, 29/11/2026).
-- Cada minuto, pg_cron llama a la función «notify-tech» (supabase/functions/notify-tech), que
-- revisa los servicios abiertos y le escribe al técnico asignado cuando:
--   1. le asignan un servicio (asignado),
--   2. el servicio sigue esperando que lo acepte (espera, desde la mitad del tiempo para aceptar),
--   3. está próximo a vencer (por_vencer_aceptar / por_vencer_resolver, desde el 75 %),
--   4. se venció (vencido_aceptar / vencido_resolver).
-- La tabla tech_alerts guarda cada aviso enviado para no repetirlo.

-- pg_net va en el esquema «extensions» (el asesor de Supabase pide no dejarlo en «public»).
create extension if not exists pg_net schema extensions;

create table if not exists public.tech_alerts (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.support_requests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('asignado', 'espera', 'por_vencer_aceptar', 'por_vencer_resolver', 'vencido_aceptar', 'vencido_resolver')),
  channel text not null default 'correo',
  sent boolean,
  sent_at timestamptz not null default now(),
  unique (request_id, user_id, kind)
);
create index if not exists tech_alerts_user_idx on public.tech_alerts (user_id);

alter table public.tech_alerts enable row level security;

-- Solo lectura: el administrador ve todos y cada técnico los suyos. Escribe solo el servidor.
drop policy if exists "tech_alerts_read" on public.tech_alerts;
create policy "tech_alerts_read" on public.tech_alerts
  for select to authenticated
  using (private.is_admin() or user_id = (select auth.uid()));

revoke all on public.tech_alerts from anon, authenticated;
grant select on public.tech_alerts to authenticated;

-- Clave que solo conocen pg_cron (en la bóveda) y la función: así nadie más puede dispararla.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'alertas_tecnicos') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'alertas_tecnicos', 'Clave para la función notify-tech');
  end if;
end $$;

create or replace function public.check_alert_secret(p_secret text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'alertas_tecnicos' and decrypted_secret = p_secret
  );
$$;
revoke all on function public.check_alert_secret(text) from public, anon, authenticated;
grant execute on function public.check_alert_secret(text) to service_role;

-- Cada minuto.
select cron.unschedule('avisos-tecnicos') where exists (select 1 from cron.job where jobname = 'avisos-tecnicos');
select cron.schedule(
  'avisos-tecnicos',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://uxznpobdqueqeturrrmg.supabase.co/functions/v1/notify-tech',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-alert-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'alertas_tecnicos')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);
