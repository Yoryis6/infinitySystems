// Función «notify-tech»: avisa por correo al técnico según el tiempo de cada servicio.
// La llama pg_cron cada minuto (migración 20261129_tech_alerts.sql) con la clave
// «x-alert-secret», que se compara con la guardada en la bóveda de Supabase.
// Avisos (uno por servicio, técnico y tipo; la tabla tech_alerts evita repetirlos):
//   asignado            → le asignaron un servicio y debe aceptarlo.
//   espera              → el servicio sigue esperando su aceptación (desde el 50 % del tiempo para aceptar).
//   por_vencer_aceptar  → quedan pocos minutos para aceptar (desde el 75 %).
//   por_vencer_resolver → quedan pocas horas para solucionar (desde el 75 %).
//   vencido_aceptar / vencido_resolver → se pasó el tiempo objetivo.
// El cálculo del tiempo es el mismo de public/js/reloj.js: cuenta desde que llega la
// solicitud y las pausas no cuentan. En pausa no se envían avisos de tiempo.
// Los correos salen por la API de Brevo (secreto BREVO_API_KEY, nunca en el código).
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE_URL = "https://www.infinitysystems.tech";
const SENDER = { name: "Infinity Systems", email: "no-responder@infinitysystems.tech" };
const WAITING = ["pendiente", "asignado"];
const WORKING = ["aceptada", "en_camino", "en_sitio", "en_proceso"];
const WAIT_RATIO = 0.5;
const RISK_RATIO = 0.75;
const DEFAULT_POLICY = { response_minutes: 480, resolution_minutes: 4320 };
const FAULT_LABELS: Record<string, string> = {
  red: "Red / internet",
  hardware: "Computador / hardware",
  impresora: "Impresora",
  camaras: "Cámaras / seguridad",
  software: "Programas / software",
  mantenimiento: "Mantenimiento preventivo",
  otro: "Otro",
};
const PRIORITY_LABELS: Record<string, string> = { critica: "Crítica", alta: "Alta", media: "Media", baja: "Baja" };
const STATUS_LABELS: Record<string, string> = {
  asignado: "Asignado (esperando que lo aceptes)",
  aceptada: "Aceptado",
  en_camino: "En camino",
  en_sitio: "En sitio",
  en_proceso: "En reparación",
};
// Orden de importancia: si hay varios avisos pendientes, se envía el más importante.
const ORDER = ["vencido_resolver", "vencido_aceptar", "por_vencer_resolver", "por_vencer_aceptar", "espera", "asignado"];

type Row = {
  id: string;
  ticket_number: number;
  first_name: string;
  city: string | null;
  neighborhood: string | null;
  message: string;
  status: string;
  priority: string;
  fault_type: string | null;
  assigned_to: string;
  paused_at: string | null;
  created_at: string;
  support_pauses: { started_at: string; ended_at: string | null }[];
};

const ms = (v: string | null) => (v ? new Date(v).getTime() : 0);

function pausedWithin(pauses: Row["support_pauses"], from: number, to: number) {
  return pauses.reduce((sum, p) => {
    const a = Math.max(ms(p.started_at), from);
    const b = Math.min(p.ended_at ? ms(p.ended_at) : Date.now(), to);
    return sum + Math.max(0, b - a);
  }, 0);
}

// «7 h 40 min», «2 d 3 h», «12 min».
function duration(milliseconds: number) {
  const minutes = Math.max(0, Math.round(milliseconds / 60000));
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (d) return d + " d" + (h ? " " + h + " h" : "");
  if (h) return h + " h" + (m ? " " + m + " min" : "");
  return m + " min";
}

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function ticket(row: Row) {
  return "#INF-" + String(row.ticket_number).padStart(4, "0");
}

// Asunto, título y color de cada aviso.
function texts(kind: string, row: Row, left: number) {
  const code = ticket(row);
  switch (kind) {
    case "asignado":
      return { color: "#1E9BFF", subject: `Nuevo servicio asignado ${code}`, title: "Tienes un servicio asignado", line: `Acéptalo o recházalo en el Panel Técnico. Tienes ${duration(left)} para aceptarlo.` };
    case "espera":
      return { color: "#F5C451", subject: `${code} sigue esperando que lo aceptes`, title: "Servicio en espera", line: `El cliente está esperando tu confirmación. Te quedan ${duration(left)} para aceptarlo; si no puedes atenderlo, recházalo para ofrecerlo a otro técnico.` };
    case "por_vencer_aceptar":
      return { color: "#F5C451", subject: `${code} vence en ${duration(left)}: acéptalo`, title: "Próximo a vencer", line: `Quedan ${duration(left)} para aceptar este servicio.` };
    case "por_vencer_resolver":
      return { color: "#F5C451", subject: `${code} vence en ${duration(left)}`, title: "Próximo a vencer", line: `Quedan ${duration(left)} para dejarlo solucionado. Si estás esperando un repuesto o al cliente, ponlo en pausa con el motivo: el reloj se detiene.` };
    case "vencido_aceptar":
      return { color: "#FF4D6A", subject: `${code} venció sin ser aceptado`, title: "Servicio vencido", line: `Se pasó el tiempo para aceptarlo hace ${duration(-left)}. Acéptalo ya o recházalo para que lo atienda otro técnico.` };
    default:
      return { color: "#FF4D6A", subject: `${code} pasó su tiempo objetivo`, title: "Servicio vencido", line: `Se pasó el tiempo para solucionarlo hace ${duration(-left)}. Actualiza el estado en el Panel Técnico.` };
  }
}

function buildEmail(name: string, kind: string, row: Row, left: number) {
  const t = texts(kind, row, left);
  const place = [row.city, row.neighborhood].filter(Boolean).join(" · ") || "Sin ciudad";
  const message = row.message.length > 300 ? row.message.slice(0, 300) + "…" : row.message;
  return {
    subject: t.subject + " — Infinity Systems",
    html: `<!doctype html><html lang="es"><body style="margin:0;background:#000;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#EFFFEB">
  <div style="max-width:560px;margin:0 auto;background:#181A18;border:1px solid ${t.color};border-radius:12px;padding:28px">
    <p style="margin:0 0 6px;color:${t.color};font-family:'Courier New',monospace;font-size:14px">● ${escapeHtml(t.title)}</p>
    <h1 style="font-family:'Courier New',monospace;font-size:22px;margin:0 0 16px;color:#EFFFEB">${ticket(row)}</h1>
    <p style="margin:0 0 16px">Hola ${escapeHtml(name)}, ${escapeHtml(t.line)}</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;margin:0 0 16px">
      <tr><td style="color:#9BA699;padding:4px 0;width:110px">Cliente</td><td>${escapeHtml(row.first_name)}</td></tr>
      <tr><td style="color:#9BA699;padding:4px 0">Ubicación</td><td>${escapeHtml(place)}</td></tr>
      <tr><td style="color:#9BA699;padding:4px 0">Falla</td><td>${escapeHtml(FAULT_LABELS[row.fault_type ?? ""] ?? row.fault_type ?? "Otro")}</td></tr>
      <tr><td style="color:#9BA699;padding:4px 0">Estado</td><td>${escapeHtml(STATUS_LABELS[row.status] ?? row.status)}</td></tr>
      <tr><td style="color:#9BA699;padding:4px 0">Prioridad</td><td>${escapeHtml(PRIORITY_LABELS[row.priority] ?? row.priority)}</td></tr>
    </table>
    <div style="background:#000;border-left:3px solid #FF6044;padding:12px 14px;margin:0 0 20px;line-height:1.5;font-size:14px">${escapeHtml(message).replace(/\n/g, "<br>")}</div>
    <a href="${SITE_URL}/panel#mis-servicios" style="display:inline-block;background:#FF6044;color:#000;text-decoration:none;padding:12px 20px;border-radius:8px;font-family:'Courier New',monospace">Abrir el Panel Técnico</a>
    <p style="margin:20px 0 0;color:#9BA699;font-size:12px">Recibes este aviso porque eres aliado técnico de Infinity Systems. Los datos de contacto del cliente están en el panel.</p>
  </div></body></html>`,
  };
}

// Avisos que tocan ahora para un servicio.
function dueKinds(row: Row, policy: { response_minutes: number; resolution_minutes: number }, now: number) {
  const kinds: string[] = [];
  const waiting = WAITING.includes(row.status);
  if (row.status === "asignado") kinds.push("asignado");
  const total = (waiting ? policy.response_minutes : policy.resolution_minutes) * 60000;
  const created = ms(row.created_at);
  const closed = row.support_pauses.filter((p) => p.ended_at);
  const elapsed = now - created - pausedWithin(closed, created, now);
  const left = total - elapsed;
  const ratio = elapsed / total;
  if (!row.paused_at) {
    const phase = waiting ? "aceptar" : "resolver";
    if (row.status === "asignado" && ratio >= WAIT_RATIO) kinds.push("espera");
    if (ratio >= RISK_RATIO) kinds.push("por_vencer_" + phase);
    if (ratio >= 1) kinds.push("vencido_" + phase);
  }
  return { kinds, left };
}

Deno.serve(async (req) => {
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  if (req.method !== "POST") return reply({ error: "method" }, 405);

  try {
    const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });

    // 1. Solo pg_cron conoce la clave.
    const secret = req.headers.get("x-alert-secret") ?? "";
    const { data: ok } = await service.rpc("check_alert_secret", { p_secret: secret });
    if (!secret || ok !== true) return reply({ error: "forbidden" }, 403);

    // 2. Servicios abiertos con técnico, tiempos objetivo, equipo y avisos ya enviados.
    const [requests, policies, staff] = await Promise.all([
      service
        .from("support_requests")
        .select("id, ticket_number, first_name, city, neighborhood, message, status, priority, fault_type, assigned_to, paused_at, created_at, support_pauses (started_at, ended_at)")
        .in("status", ["asignado", ...WORKING])
        .not("assigned_to", "is", null),
      service.from("support_sla_policies").select("priority, response_minutes, resolution_minutes"),
      service.from("staff").select("user_id, display_name, email"),
    ]);
    if (requests.error) throw requests.error;
    const rows = (requests.data ?? []) as unknown as Row[];
    if (!rows.length) return reply({ checked: 0, sent: 0 });

    const policyBy: Record<string, { response_minutes: number; resolution_minutes: number }> = {};
    (policies.data ?? []).forEach((p) => (policyBy[p.priority] = p));
    const staffBy: Record<string, { display_name: string; email: string }> = {};
    (staff.data ?? []).forEach((s) => (staffBy[s.user_id] = s));

    const { data: already } = await service
      .from("tech_alerts")
      .select("request_id, user_id, kind")
      .in("request_id", rows.map((r) => r.id));
    const done = new Set((already ?? []).map((a) => a.request_id + "|" + a.user_id + "|" + a.kind));

    const apiKey = Deno.env.get("BREVO_API_KEY");
    const now = Date.now();
    let sent = 0;

    for (const row of rows) {
      const member = staffBy[row.assigned_to];
      if (!member || !member.email) continue;
      const { kinds, left } = dueKinds(row, policyBy[row.priority] ?? policyBy.media ?? DEFAULT_POLICY, now);
      const fresh = kinds.filter((k) => !done.has(row.id + "|" + row.assigned_to + "|" + k));
      if (!fresh.length) continue;

      // Se registran todos los que tocan (para no repetirlos) y se envía solo el más importante.
      const top = ORDER.find((k) => fresh.includes(k))!;
      const { data: inserted, error: insertError } = await service
        .from("tech_alerts")
        .upsert(fresh.map((kind) => ({ request_id: row.id, user_id: row.assigned_to, kind })), {
          onConflict: "request_id,user_id,kind",
          ignoreDuplicates: true,
        })
        .select("id, kind");
      if (insertError) throw insertError;
      const mine = (inserted ?? []).find((a) => a.kind === top);
      if (!mine) continue; // otra ejecución ya lo envió

      let delivered = false;
      if (apiKey) {
        const email = buildEmail(member.display_name || "técnico", top, row, left);
        const brevo = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "api-key": apiKey, "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({
            sender: SENDER,
            to: [{ email: member.email, name: member.display_name }],
            subject: email.subject,
            htmlContent: email.html,
          }),
        });
        delivered = brevo.ok;
        if (!brevo.ok) console.error("Brevo", brevo.status, await brevo.text());
      }
      await service.from("tech_alerts").update({ sent: delivered }).eq("id", mine.id);
      if (delivered) sent++;
    }
    return reply({ checked: rows.length, sent });
  } catch (error) {
    console.error(error);
    return reply({ error: "unexpected" }, 500);
  }
});
