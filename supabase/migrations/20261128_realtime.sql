-- Actualización en vivo (pedido del usuario, 28/11/2026): cuando el técnico cambia el
-- estado («Llegué al sitio», «Solucionado»…), responde o el cliente agrega una
-- observación, las páginas abiertas («Mis solicitudes» y el Panel Técnico) se
-- actualizan en segundos, sin esperar la recarga de cada minuto.
-- Supabase Realtime solo envía a cada cuenta las filas que sus reglas RLS le dejan
-- ver: el cliente solo recibe avisos de sus solicitudes; el técnico, de las suyas.
alter publication supabase_realtime add table
  public.support_requests,
  public.support_replies,
  public.support_status_history,
  public.support_pauses,
  public.support_client_notes;
