-- Pruebas de permisos (ataques simulados) del proyecto Infinity Systems.
-- Se ejecuta completo en el editor SQL de Supabase (o con la herramienta del asistente).
-- Todo ocurre dentro de una transacción que se DESHACE al final: no deja datos de prueba.
-- Resultado: una tabla con cada prueba y «OK» o «FALLA». Todas deben decir OK.
-- «Simula» a cada tipo de usuario igual que lo hace la API de Supabase:
-- rol anon (visitante sin sesión) o authenticated (con sesión) + su identificador.
begin;

create temp table r (n serial, prueba text, resultado text, detalle text) on commit drop;
grant all on r to anon, authenticated;
grant usage on sequence r_n_seq to anon, authenticated;

-- Usuarios de prueba: dos clientes, dos técnicos en Cali y un administrador.
insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000c0a1', 'cliente.a@prueba.co', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-00000000c0b2', 'cliente.b@prueba.co', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-00000000e0c1', 'tecnico.1@prueba.co', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-00000000e0c2', 'tecnico.2@prueba.co', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-00000000ad01', 'admin@prueba.co', 'authenticated', 'authenticated', now());
insert into public.staff (user_id, role, display_name, email, cities, created_at) values
  ('00000000-0000-0000-0000-00000000e0c1', 'tecnico', 'Técnico Uno', 'tecnico.1@prueba.co', '{"Cali"}', now() - interval '2 days'),
  ('00000000-0000-0000-0000-00000000e0c2', 'tecnico', 'Técnico Dos', 'tecnico.2@prueba.co', '{"Cali"}', now() - interval '1 day'),
  ('00000000-0000-0000-0000-00000000ad01', 'admin', 'Admin Prueba', 'admin@prueba.co', '{}', now());

-- ===================================================== CLIENTE A crea su solicitud (intenta hacer trampa)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c0a1","role":"authenticated"}', true);
insert into public.support_requests (first_name, last_name, email, city, message, status, priority, assigned_to, created_at)
values ('Ana', 'A', 'cliente.a@prueba.co', 'Cali', 'PRUEBA-A <script>alert(1)</script>', 'solucionado', 'critica',
        '00000000-0000-0000-0000-00000000e0c2', now() - interval '30 days');
insert into public.job_applications (first_name, last_name, email, phone, city, experience, transport, data_consent_at, terms_consent_at, status, admin_notes)
values ('Ana', 'A', 'cliente.a@prueba.co', '+573001112233', 'Cali', '1_3', 'moto', now() - interval '1 year', now() - interval '1 year', 'contratado', 'nota falsa');
do $$ begin
  update public.job_applications set cv_path = '00000000-0000-0000-0000-00000000c0b2/hoja-de-vida.pdf' where email = 'cliente.a@prueba.co';
  insert into r (prueba, resultado) values ('Postulante no apunta a la hoja de vida de otro', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Postulante no apunta a la hoja de vida de otro', 'OK', sqlerrm); end $$;
reset role;
insert into r (prueba, resultado, detalle)
select 'Postulante no falsifica la fecha de su autorización',
  case when data_consent_at > now() - interval '1 minute' then 'OK' else 'FALLA' end, data_consent_at::text
from public.job_applications where email = 'cliente.a@prueba.co';
insert into r (prueba, resultado, detalle)
select 'Cliente no elige estado, técnico ni prioridad al crear',
  case when status = 'asignado' and priority = 'media' and assigned_to = '00000000-0000-0000-0000-00000000e0c1' then 'OK' else 'FALLA' end,
  status || ' / ' || priority || ' / ' || coalesce(assigned_to::text, 'sin técnico')
from public.support_requests where message like 'PRUEBA-A%';
insert into r (prueba, resultado, detalle)
select 'Cliente no puede poner una fecha de llegada falsa',
  case when created_at > now() - interval '1 minute' then 'OK' else 'FALLA' end, created_at::text
from public.support_requests where message like 'PRUEBA-A%';
insert into r (prueba, resultado, detalle)
select 'Postulante no puede marcarse «contratado» ni escribir notas',
  case when status = 'nuevo' and admin_notes is null then 'OK' else 'FALLA' end, status
from public.job_applications where email = 'cliente.a@prueba.co';

-- ===================================================== CLIENTE B crea su solicitud
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c0b2","role":"authenticated"}', true);
insert into public.support_requests (first_name, last_name, email, city, message)
values ('Beto', 'B', 'cliente.b@prueba.co', 'Cali', 'PRUEBA-B');
reset role;
insert into r (prueba, resultado, detalle)
select 'Reparto parejo: la 2.ª solicitud va al otro técnico',
  case when assigned_to = '00000000-0000-0000-0000-00000000e0c2' then 'OK' else 'FALLA' end, coalesce(assigned_to::text, 'sin técnico')
from public.support_requests where message = 'PRUEBA-B';

-- ===================================================== VISITANTE SIN SESIÓN (anon)
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n int;
begin
  select (select count(*) from public.support_requests) + (select count(*) from public.support_replies)
       + (select count(*) from public.staff) + (select count(*) from public.job_applications)
       + (select count(*) from public.support_sla_policies) + (select count(*) from public.support_status_history)
       + (select count(*) from public.support_pauses) + (select count(*) from public.support_rejections)
    into n;
  insert into r (prueba, resultado, detalle) values ('Visitante sin sesión no lee ninguna tabla', case when n = 0 then 'OK' else 'FALLA' end, n || ' filas');
exception when others then
  insert into r (prueba, resultado, detalle) values ('Visitante sin sesión no lee ninguna tabla', 'OK', 'bloqueado: ' || sqlerrm);
end $$;
do $$ begin
  insert into public.support_requests (first_name, last_name, email, city, message) values ('x', 'x', 'x@x.co', 'Cali', 'x');
  insert into r (prueba, resultado) values ('Visitante sin sesión no crea solicitudes', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Visitante sin sesión no crea solicitudes', 'OK', sqlerrm); end $$;
do $$ begin
  perform public.support_action((select id from public.support_requests limit 1), 'aceptar');
  insert into r (prueba, resultado) values ('Visitante sin sesión no usa support_action', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Visitante sin sesión no usa support_action', 'OK', sqlerrm); end $$;
do $$ begin
  perform public.staff_upsert('cliente.a@prueba.co', 'admin');
  insert into r (prueba, resultado) values ('Visitante sin sesión no se agrega al equipo', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Visitante sin sesión no se agrega al equipo', 'OK', sqlerrm); end $$;
do $$
declare n int;
begin
  select count(*) into n from storage.objects where bucket_id = 'hojas-de-vida';
  insert into r (prueba, resultado, detalle) values ('Visitante sin sesión no ve hojas de vida', case when n = 0 then 'OK' else 'FALLA' end, n || ' archivos');
exception when others then insert into r (prueba, resultado, detalle) values ('Visitante sin sesión no ve hojas de vida', 'OK', 'bloqueado'); end $$;
reset role;

-- ===================================================== CLIENTE A intenta ver o tocar lo ajeno
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c0a1","role":"authenticated"}', true);
do $$
declare n int; m int;
begin
  select count(*) into n from public.support_requests;
  select count(*) into m from public.support_requests where message = 'PRUEBA-B';
  insert into r (prueba, resultado, detalle) values ('Cliente solo ve sus solicitudes', case when n = 1 and m = 0 then 'OK' else 'FALLA' end, n || ' visibles');
  select count(*) into n from public.staff;
  insert into r (prueba, resultado, detalle) values ('Cliente no ve el equipo', case when n = 0 then 'OK' else 'FALLA' end, n || ' filas');
  select count(*) into n from public.job_applications where email <> 'cliente.a@prueba.co';
  insert into r (prueba, resultado, detalle) values ('Cliente no ve postulaciones ajenas', case when n = 0 then 'OK' else 'FALLA' end, n || ' filas');
  select count(*) into n from public.support_sla_policies;
  -- Desde el 28/11/2026 (migración 20261128_client_panel.sql) el cliente SÍ lee los tiempos objetivo,
  -- porque su reloj los necesita. Cambiarlos sigue prohibido (prueba «Cliente no cambia los tiempos objetivo»).
  insert into r (prueba, resultado, detalle) values ('Cliente lee los tiempos objetivo (para su reloj)', case when n > 0 then 'OK' else 'FALLA' end, n || ' filas');
end $$;
do $$
declare n int;
begin
  update public.support_requests set status = 'cerrado', priority = 'critica' where message like 'PRUEBA-A%';
  get diagnostics n = row_count;
  insert into r (prueba, resultado, detalle) values ('Cliente no cambia el estado de su solicitud', case when n = 0 then 'OK' else 'FALLA' end, n || ' filas cambiadas');
exception when others then insert into r (prueba, resultado, detalle) values ('Cliente no cambia el estado de su solicitud', 'OK', sqlerrm); end $$;
do $$ begin
  perform public.support_action((select id from public.support_requests where message like 'PRUEBA-A%'), 'solucionar');
  insert into r (prueba, resultado) values ('Cliente no usa los botones del técnico', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Cliente no usa los botones del técnico', 'OK', sqlerrm); end $$;
do $$ begin
  perform public.staff_upsert('cliente.a@prueba.co', 'admin');
  insert into r (prueba, resultado) values ('Cliente no se vuelve administrador', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Cliente no se vuelve administrador', 'OK', sqlerrm); end $$;
do $$ begin
  insert into public.support_replies (request_id, message) values ((select id from public.support_requests where message like 'PRUEBA-A%'), 'respuesta falsa');
  insert into r (prueba, resultado) values ('Cliente no escribe respuestas «del equipo»', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Cliente no escribe respuestas «del equipo»', 'OK', sqlerrm); end $$;
do $$ begin
  update public.job_applications set status = 'contratado' where email = 'cliente.a@prueba.co';
  insert into r (prueba, resultado) values ('Postulante no cambia su estado después', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Postulante no cambia su estado después', 'OK', sqlerrm); end $$;
do $$
declare n int;
begin
  update public.support_sla_policies set response_minutes = 1;
  get diagnostics n = row_count;
  insert into r (prueba, resultado, detalle) values ('Cliente no cambia los tiempos objetivo', case when n = 0 then 'OK' else 'FALLA' end, n || ' filas');
exception when others then insert into r (prueba, resultado, detalle) values ('Cliente no cambia los tiempos objetivo', 'OK', sqlerrm); end $$;
reset role;

-- ===================================================== TÉCNICO 1 intenta pasarse de sus permisos
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000e0c1","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.support_requests;
  insert into r (prueba, resultado, detalle) values ('Técnico solo ve sus servicios asignados', case when n = 1 then 'OK' else 'FALLA' end, n || ' visibles');
  select count(*) into n from public.job_applications;
  insert into r (prueba, resultado, detalle) values ('Técnico no ve postulaciones', case when n = 0 then 'OK' else 'FALLA' end, n || ' filas');
  select count(*) into n from public.support_rejections;
  insert into r (prueba, resultado, detalle) values ('Técnico no ve rechazos de otros', case when n = 0 then 'OK' else 'FALLA' end, n || ' filas');
end $$;
do $$ begin
  perform public.support_action((select id from public.support_requests where message like 'PRUEBA-A%'), 'solucionar');
  insert into r (prueba, resultado) values ('Técnico no se salta pasos del flujo', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Técnico no se salta pasos del flujo', 'OK', sqlerrm); end $$;
do $$ begin
  update public.support_requests set status = 'solucionado' where message like 'PRUEBA-A%';
  insert into r (prueba, resultado) values ('Técnico no cambia el estado a mano', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Técnico no cambia el estado a mano', 'OK', sqlerrm); end $$;
do $$ begin
  update public.support_requests set priority = 'baja' where message like 'PRUEBA-A%';
  insert into r (prueba, resultado) values ('Técnico no cambia la prioridad', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Técnico no cambia la prioridad', 'OK', sqlerrm); end $$;
do $$ begin
  perform public.support_action((select id from public.support_requests where message like 'PRUEBA-A%'), 'asignar', null, '00000000-0000-0000-0000-00000000e0c1');
  insert into r (prueba, resultado) values ('Técnico no reasigna servicios', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Técnico no reasigna servicios', 'OK', sqlerrm); end $$;
do $$ begin
  perform public.staff_upsert('tecnico.1@prueba.co', 'admin');
  insert into r (prueba, resultado) values ('Técnico no se vuelve administrador', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Técnico no se vuelve administrador', 'OK', sqlerrm); end $$;
do $$ begin
  perform public.staff_update('00000000-0000-0000-0000-00000000e0c1', array['Bogotá D.C.', 'Medellín'], true);
  insert into r (prueba, resultado) values ('Técnico no se cambia sus ciudades', 'FALLA');
exception when others then insert into r (prueba, resultado, detalle) values ('Técnico no se cambia sus ciudades', 'OK', sqlerrm); end $$;
do $$
declare n int;
begin
  update public.support_sla_policies set resolution_minutes = 99999;
  get diagnostics n = row_count;
  insert into r (prueba, resultado, detalle) values ('Técnico no cambia los tiempos objetivo', case when n = 0 then 'OK' else 'FALLA' end, n || ' filas');
exception when others then insert into r (prueba, resultado, detalle) values ('Técnico no cambia los tiempos objetivo', 'OK', sqlerrm); end $$;
do $$ begin
  -- Responder en un servicio de otro técnico: no lo ve, así que el id llega nulo o no pasa la regla.
  insert into public.support_replies (request_id, message)
  select id, 'intruso' from public.support_requests where message = 'PRUEBA-B';
  if exists (select 1 from public.support_replies where message = 'intruso') then
    insert into r (prueba, resultado) values ('Técnico no responde servicios ajenos', 'FALLA');
  else
    insert into r (prueba, resultado, detalle) values ('Técnico no responde servicios ajenos', 'OK', 'no lo ve');
  end if;
exception when others then insert into r (prueba, resultado, detalle) values ('Técnico no responde servicios ajenos', 'OK', sqlerrm); end $$;
do $$
declare n int;
begin
  select count(*) into n from storage.objects where bucket_id = 'hojas-de-vida';
  insert into r (prueba, resultado, detalle) values ('Técnico no ve hojas de vida', case when n = 0 then 'OK' else 'FALLA' end, n || ' archivos');
end $$;
-- Flujo correcto del técnico (debe funcionar).
do $$
declare id uuid := (select id from public.support_requests where message like 'PRUEBA-A%');
begin
  perform public.support_action(id, 'aceptar');
  perform public.support_action(id, 'en_camino');
  perform public.support_action(id, 'llegue');
  perform public.support_action(id, 'iniciar');
  perform public.support_action(id, 'pausar', 'Esperando un repuesto');
  perform public.support_action(id, 'reanudar');
  perform public.support_action(id, 'solucionar');
  insert into r (prueba, resultado) values ('El flujo normal del técnico funciona', 'OK');
exception when others then insert into r (prueba, resultado, detalle) values ('El flujo normal del técnico funciona', 'FALLA', sqlerrm); end $$;
reset role;

-- ===================================================== ADMINISTRADOR (debe poder todo lo suyo)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000ad01","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.support_requests where message like 'PRUEBA-%';
  insert into r (prueba, resultado, detalle) values ('Administrador ve todas las solicitudes', case when n = 2 then 'OK' else 'FALLA' end, n || ' visibles');
  perform public.support_action((select id from public.support_requests where message = 'PRUEBA-B'), 'asignar', null, '00000000-0000-0000-0000-00000000e0c1');
  insert into r (prueba, resultado) values ('Administrador reasigna servicios', 'OK');
exception when others then insert into r (prueba, resultado, detalle) values ('Administrador reasigna servicios', 'FALLA', sqlerrm); end $$;
reset role;

-- ===================================================== Permisos de más (defensa en profundidad)
insert into r (prueba, resultado, detalle)
select 'Sin permisos de borrar o vaciar tablas para visitantes y usuarios',
  case when count(*) = 0 then 'OK' else 'FALLA' end,
  coalesce(string_agg(distinct table_name || ':' || grantee || ':' || privilege_type, ', '), '')
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'DELETE');
insert into r (prueba, resultado, detalle)
select 'Visitante sin sesión no tiene permisos sobre las tablas',
  case when count(*) = 0 then 'OK' else 'FALLA' end,
  coalesce(string_agg(distinct table_name, ', '), '')
from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'anon' and privilege_type in ('SELECT', 'INSERT', 'UPDATE');
insert into r (prueba, resultado, detalle)
select 'Todas las tablas tienen RLS activado',
  case when count(*) = 0 then 'OK' else 'FALLA' end, coalesce(string_agg(relname, ', '), '')
from pg_class c join pg_namespace s on s.oid = c.relnamespace
where s.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

select n, resultado, prueba, detalle from r order by n;
rollback;
