// Función «notify-client»: envía al cliente un correo con la respuesta del equipo.
// La llama el Panel Técnico (panel.html) justo después de guardar una respuesta.
// - Comprueba que quien la llama sea del equipo (tabla public.staff: admin o técnico).
// - Envía el correo con la API de Brevo. La clave va en el secreto BREVO_API_KEY
//   (Supabase → Edge Functions → Secrets), nunca en el código.
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE_URL = "https://www.infinitysystems.tech";
const SENDER = { name: "Infinity Systems", email: "no-responder@infinitysystems.tech" };
const REPLY_TO = { name: "Infinity Systems", email: "diomedesjpp@hotmail.com" };
const ALLOWED_ORIGINS = [
  "https://www.infinitysystems.tech",
  "https://infinitysystems.pages.dev",
  "http://localhost:8765",
];
const STATUS_LABELS: Record<string, string> = {
  pendiente: "Recibida",
  asignado: "Técnico asignado",
  aceptada: "Técnico confirmado",
  en_camino: "Técnico en camino",
  en_sitio: "Técnico en sitio",
  en_proceso: "En proceso",
  solucionado: "Solucionada",
  cerrado: "Cerrada",
};

function corsHeaders(origin: string | null) {
  const allowed = origin && (ALLOWED_ORIGINS.includes(origin) || origin.endsWith(".infinitysystems.pages.dev"));
  return {
    "Access-Control-Allow-Origin": allowed ? origin! : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildEmail(firstName: string, original: string, reply: string, status: string) {
  const br = (t: string) => escapeHtml(t).replace(/\n/g, "<br>");
  return `<!doctype html><html lang="es"><body style="margin:0;background:#000;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#EFFFEB">
  <div style="max-width:560px;margin:0 auto;background:#181A18;border:1px solid #1E9BFF;border-radius:12px;padding:28px">
    <h1 style="font-family:'Courier New',monospace;font-size:22px;margin:0 0 16px;color:#EFFFEB">Infinity Systems</h1>
    <p style="margin:0 0 16px">Hola ${escapeHtml(firstName)}, respondimos tu solicitud de soporte.</p>
    <div style="background:#000;border-left:3px solid #FF6044;padding:14px 16px;margin:0 0 16px;line-height:1.5">${br(reply)}</div>
    <p style="margin:0 0 6px;color:#9BA699;font-size:13px">Estado actual: <strong style="color:#EFFFEB">${escapeHtml(STATUS_LABELS[status] ?? status)}</strong></p>
    <p style="margin:0 0 20px;color:#9BA699;font-size:13px">Tu solicitud: «${br(original.length > 300 ? original.slice(0, 300) + "…" : original)}»</p>
    <a href="${SITE_URL}/soporte" style="display:inline-block;background:#FF6044;color:#000;text-decoration:none;padding:12px 20px;border-radius:8px;font-family:'Courier New',monospace">Ver mis solicitudes</a>
    <p style="margin:20px 0 0;color:#9BA699;font-size:12px">Puedes responder a este correo o ver el historial en «Mis solicitudes» iniciando sesión en ${SITE_URL}.</p>
  </div></body></html>`;
}

Deno.serve(async (req) => {
  const headers = { ...corsHeaders(req.headers.get("Origin")), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method" }), { status: 405, headers });

  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return reply({ error: "no_session" }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });

    // 1. ¿Quién llama? ¿Es del equipo?
    const { data: userData, error: userError } = await service.auth.getUser(token);
    if (userError || !userData.user) return reply({ error: "no_session" }, 401);
    const { data: admin } = await service.from("staff").select("user_id").eq("user_id", userData.user.id).maybeSingle();
    if (!admin) return reply({ error: "forbidden" }, 403);

    // 2. La respuesta y su solicitud.
    const { reply_id } = await req.json();
    if (typeof reply_id !== "string") return reply({ error: "bad_request" }, 400);
    const { data: row, error: rowError } = await service
      .from("support_replies")
      .select("id, message, email_sent, support_requests (first_name, email, message, status)")
      .eq("id", reply_id)
      .maybeSingle();
    if (rowError || !row) return reply({ error: "not_found" }, 404);
    if (row.email_sent) return reply({ sent: true, already: true });
    const request = row.support_requests as unknown as { first_name: string; email: string; message: string; status: string };

    // 3. Enviar con Brevo.
    const apiKey = Deno.env.get("BREVO_API_KEY");
    if (!apiKey) return reply({ sent: false, reason: "missing_key" });
    const brevo = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        sender: SENDER,
        replyTo: REPLY_TO,
        to: [{ email: request.email, name: request.first_name }],
        subject: "Respuesta a tu solicitud de soporte — Infinity Systems",
        htmlContent: buildEmail(request.first_name, request.message, row.message, request.status),
      }),
    });
    if (!brevo.ok) {
      console.error("Brevo", brevo.status, await brevo.text());
      return reply({ sent: false, reason: "brevo_error" });
    }

    await service.from("support_replies").update({ email_sent: true }).eq("id", reply_id);
    return reply({ sent: true });
  } catch (error) {
    console.error(error);
    return reply({ error: "unexpected" }, 500);
  }
});
