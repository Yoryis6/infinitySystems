/* Infinity Systems: Panel Técnico (panel.html → www.infinitysystems.tech/panel).
   Página completa para el equipo de soporte en sitio:
   - Técnicos: «Mis servicios» (indicadores, tabla con relojes y botones rápidos).
   - Administradores: además «Supervisión», «Resultados del mes», «Candidatos» y «Equipo».
   Seguridad: esta página solo muestra lo que la base de datos entrega. Las reglas RLS
   de Supabase hacen que un técnico solo reciba sus servicios y que alguien fuera del
   equipo no reciba nada. Los cambios de estado pasan por la función support_action,
   que valida el flujo: asignado → aceptada → en camino → en sitio → en proceso → solucionado. */
(function () {
  "use strict";

  var SUPABASE_URL = "https://uxznpobdqueqeturrrmg.supabase.co";
  var SUPABASE_PUBLISHABLE_KEY = "sb_publishable_KPDPdPve0FSTFOkhrhn1Ug_li2Ip57m";
  var REFRESH_MS = 60000; // los datos se recargan cada minuto; los relojes, cada segundo
  var RISK_RATIO = 0.75; // desde el 75 % del tiempo objetivo: «En riesgo»
  var CV_BUCKET = "hojas-de-vida";

  var STATUS_LABELS = {
    pendiente: "Pendiente",
    asignado: "Asignado",
    aceptada: "Aceptada",
    en_camino: "En camino",
    en_sitio: "En sitio",
    en_proceso: "En proceso",
    solucionado: "Solucionado",
    cerrado: "Cerrado"
  };
  var STATUS_ORDER = Object.keys(STATUS_LABELS);
  var WAITING = ["pendiente", "asignado"]; // corre el tiempo para atender (aceptar)
  var WORKING = ["aceptada", "en_camino", "en_sitio", "en_proceso"]; // corre el tiempo para resolver
  var OPEN = WAITING.concat(WORKING);
  var DONE = ["solucionado", "cerrado"];
  var ALERT_LABELS = {
    asignado: "📩 Servicio asignado",
    espera: "⏳ Sigue en espera",
    por_vencer_aceptar: "▲ Próximo a vencer (aceptar)",
    por_vencer_resolver: "▲ Próximo a vencer (solucionar)",
    vencido_aceptar: "✕ Vencido sin aceptar",
    vencido_resolver: "✕ Vencido sin solucionar"
  };
  var PRIORITY_LABELS = { critica: "Crítica", alta: "Alta", media: "Media", baja: "Baja" };
  var PRIORITY_ORDER = ["critica", "alta", "media", "baja"];
  var FAULT_LABELS = {
    red: "Red / internet",
    hardware: "Computador / hardware",
    impresora: "Impresora",
    camaras: "Cámaras / seguridad",
    software: "Programas / software",
    mantenimiento: "Mantenimiento preventivo",
    otro: "Otro"
  };
  var FAULT_ORDER = Object.keys(FAULT_LABELS);
  var SLA_LEVELS = {
    ok: { icon: "●", label: "A tiempo" },
    risk: { icon: "▲", label: "En riesgo" },
    late: { icon: "✕", label: "Vencido" },
    paused: { icon: "⏸", label: "En pausa" }
  };
  var PAUSE_REASONS = ["Esperando al cliente", "Esperando un repuesto", "El cliente pidió continuar otro día"];
  var APPLICATION_LABELS = { nuevo: "Nueva", revision: "En revisión", entrevista: "Entrevista", contratado: "Contratado", descartado: "Descartado" };
  var EXPERIENCE_LABELS = { menos_1: "Menos de 1 año", "1_3": "1 a 3 años", "3_5": "3 a 5 años", mas_5: "Más de 5 años" };
  var TRANSPORT_LABELS = { moto: "Moto", carro: "Carro", bicicleta: "Bicicleta", publico: "Transporte público", ninguno: "No tiene" };

  // Botones rápidos según el estado (los ve quien tiene el servicio asignado).
  var QUICK_ACTIONS = {
    asignado: [["aceptar", "Aceptar", "primary"], ["rechazar", "Rechazar", "ghost"]],
    aceptada: [["en_camino", "Voy en camino", "primary"], ["rechazar", "Ya no puedo", "ghost"]],
    en_camino: [["llegue", "Llegué al sitio", "primary"]],
    en_sitio: [["iniciar", "Iniciar trabajo", "primary"], ["solucionar", "Solucionado", "ghost"]],
    en_proceso: [["solucionar", "Solucionado", "primary"]]
  };

  var client = null;
  var state = {
    user: null,
    me: null, // fila de staff de la cuenta
    view: null,
    rows: [],
    staff: [],
    policies: {},
    rejections: [],
    myFilter: "activos",
    monitor: { tech: "", status: "abiertos", priority: "", city: "", search: "" },
    month: null,
    openId: null,
    zoom: null, // indicador abierto en detalle («#detalle/<clave>»)
    candidates: { filter: "abiertas", search: "" }
  };
  var app = document.getElementById("app");
  var viewsNav = document.getElementById("views");
  var userBox = document.getElementById("topbar-user");
  var clockTimer = null;
  var refreshTimer = null;
  var drawer = null;
  var modal = null;

  /* ============================================================ utilidades */
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      var value = attrs[key];
      if (value === null || value === undefined || value === false) return;
      if (key === "text") node.textContent = value;
      else if (key.indexOf("on") === 0) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : value);
    });
    (children || []).forEach(function (child) {
      if (child === null || child === undefined || child === false) return;
      node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    });
    return node;
  }

  function isAdmin() {
    return !!(state.me && state.me.role === "admin");
  }

  function ms(value) {
    return value ? new Date(value).getTime() : null;
  }

  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function ticketCode(row) {
    var n = String(row.ticket_number || 0);
    while (n.length < 4) n = "0" + n;
    return "#INF-" + n;
  }

  function clockText(milliseconds) {
    var total = Math.floor(Math.abs(milliseconds) / 1000);
    var days = Math.floor(total / 86400);
    return (days ? days + " d " : "") + pad(Math.floor((total % 86400) / 3600)) + ":" + pad(Math.floor((total % 3600) / 60)) + ":" + pad(total % 60);
  }

  function durationText(milliseconds) {
    if (milliseconds == null || isNaN(milliseconds)) return "—";
    var minutes = Math.round(milliseconds / 60000);
    if (minutes < 1) return "menos de 1 min";
    if (minutes < 60) return minutes + " min";
    var hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + " h" + (minutes % 60 ? " " + (minutes % 60) + " min" : "");
    var days = Math.floor(hours / 24);
    return days + " d" + (hours % 24 ? " " + (hours % 24) + " h" : "");
  }

  function formatDate(value) {
    return new Date(value).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function formatShort(value) {
    var d = new Date(value);
    var today = new Date();
    var sameDay = d.toDateString() === today.toDateString();
    return sameDay
      ? "Hoy " + d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" })
      : d.toLocaleDateString("es-CO", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" });
  }

  function errorText(error) {
    var message = (error && (error.message || error.error_description)) || "";
    // Los mensajes de nuestras funciones de la base de datos ya vienen en español.
    if (/^[A-ZÁÉÍÓÚÑ¿][^a-z]*[a-záéíóúñ]/.test(message) && !/fetch|network|JWT|violates|permission|syntax|column|relation/i.test(message)) return message + ".";
    if (/network|fetch/i.test(message)) return "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.";
    if (/JWT|session/i.test(message)) return "Tu sesión expiró. Recarga la página e inicia sesión de nuevo.";
    return "Ocurrió un error inesperado. Inténtalo de nuevo en unos minutos.";
  }

  function staffName(userId) {
    var member = state.staff.filter(function (m) { return m.user_id === userId; })[0];
    return member ? member.display_name : userId ? "Técnico retirado" : "Sin técnico";
  }

  function optionsSelect(labels, order, current, attrs) {
    var select = el("select", Object.assign({ class: "select" }, attrs || {}));
    order.forEach(function (key) {
      var option = el("option", { value: key, text: labels[key] });
      if (key === current) option.selected = true;
      select.appendChild(option);
    });
    return select;
  }

  function digitsOf(phone) {
    return (phone || "").replace(/\D/g, "");
  }

  function statusPill(status) {
    return el("span", { class: "pill status-" + status, text: STATUS_LABELS[status] || status });
  }

  function priorityTag(priority) {
    return el("span", { class: "tag priority-" + priority, text: PRIORITY_LABELS[priority] || priority });
  }

  function toast(message, kind) {
    var box = el("div", { class: "toast" + (kind ? " is-" + kind : ""), role: "status", text: message });
    document.body.appendChild(box);
    setTimeout(function () { box.classList.add("is-out"); }, 3500);
    setTimeout(function () { box.remove(); }, 4000);
  }

  /* ============================================================ tiempos */
  // Milisegundos en pausa dentro del intervalo [from, to].
  // Cálculo del tiempo objetivo: compartido con el panel del cliente (public/js/reloj.js).
  var Reloj = window.InfinityReloj;

  function pausedWithin(pauses, from, to) {
    return Reloj.pausedWithin(pauses, from, to);
  }

  function ticketTimes(row) {
    return Reloj.times(row, state.policies);
  }

  // Reloj que manda: esperando → tiempo para aceptar; en curso → para resolver.
  function activeTarget(row, times) {
    return Reloj.target(row, times);
  }

  function clockState(row, times, now) {
    return Reloj.state(row, times, now);
  }

  /* Reloj redondo del tiempo objetivo (pedido del usuario, 28/11/2026). El anillo se
     llena en el sentido de las agujas del reloj a medida que pasa el tiempo y su color
     cambia poco a poco: verde al comenzar, amarillo al llegar al 75 % («En riesgo») y
     rojo al 100 % («Vencido»). Por fuera, una línea delgada marca las zonas (verde
     hasta el 75 %, amarilla hasta el 100 %). Si se vence, el anillo queda rojo tenue y
     empieza una segunda vuelta roja con el tiempo de retraso. En pausa se pone celeste
     y punteado. En la tabla el reloj es pequeño (muestra el %); en el detalle, grande
     (muestra el tiempo que falta). */
  // El anillo lo dibuja public/js/reloj.js (el mismo del panel del cliente).
  function clockRing(center) {
    return Reloj.ring(center);
  }

  function clockNode(row, compact) {
    var times = ticketTimes(row);
    var kind = compact ? " is-compact" : "";
    if (DONE.indexOf(row.status) !== -1) {
      var met = times.resolutionMet;
      var doneNode = el("div", { class: "clock is-done" + kind + (met ? " is-ok" : " is-late") }, [
        clockRing(el("span", { class: "clock-mark", text: met ? "✓" : "✕" })),
        el("span", { class: "clock-info" }, [
          el("span", { class: "clock-badge", text: met ? "✓ A tiempo" : "✕ Fuera de tiempo" }),
          el("span", { class: "clock-label", text: "Resuelto en" }),
          el("span", { class: "clock-time small", text: durationText(times.workMs) })
        ])
      ]);
      Reloj.paintDone(doneNode, met);
      return doneNode;
    }
    var center = el("span", { class: "clock-center-text" });
    var node = el("div", { class: "clock" + kind, "data-clock": row.id }, [
      clockRing(center),
      el("span", { class: "clock-info" }, [
        el("span", { class: "clock-badge" }),
        el("span", { class: "clock-label" }),
        el("span", { class: "clock-time" })
      ])
    ]);
    paintClock(node, row, Date.now());
    return node;
  }

  function paintClock(node, row, now) {
    var c = clockState(row, ticketTimes(row), now);
    if (!c) return;
    var compact = /\bis-compact\b/.test(node.className);
    node.className = node.className.replace(/\bis-(ok|risk|late|paused)\b/g, "").replace(/\s+/g, " ").trim() + " is-" + c.level;
    Reloj.paintRing(node, c);
    var label = c.level === "paused" ? (row.pause_reason || "Reloj detenido") : c.left >= 0 ? c.kind + " en" : "Vencido hace";
    var time = clockText(c.left);
    var percent = Math.max(0, Math.round(c.ratio * 100));
    node.querySelector(".clock-badge").textContent = SLA_LEVELS[c.level].icon + " " + SLA_LEVELS[c.level].label;
    node.querySelector(".clock-label").textContent = label;
    node.querySelector(".clock-time").textContent = time;
    node.querySelector(".clock-center-text").textContent = compact ? (c.level === "paused" ? "⏸" : percent + "%") : time;
    node.setAttribute("title", SLA_LEVELS[c.level].label + " · " + label + " " + time + " · " + percent + " % del tiempo objetivo");
  }

  function tick() {
    var now = Date.now();
    var byId = {};
    state.rows.forEach(function (r) { byId[r.id] = r; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-clock]"), function (node) {
      var row = byId[node.getAttribute("data-clock")];
      if (row) paintClock(node, row, now);
    });
  }

  function urgency(row) {
    var c = clockState(row, ticketTimes(row), Date.now());
    if (!c) return Infinity;
    return c.level === "paused" ? 1e15 + c.left : c.left;
  }

  function byUrgency(a, b) {
    var ua = urgency(a);
    var ub = urgency(b);
    if (ua !== ub) return ua - ub;
    return ms(b.created_at) - ms(a.created_at);
  }

  function isOverdueNow(row) {
    var c = clockState(row, ticketTimes(row), Date.now());
    return !!(c && c.overdue);
  }

  /* ============================================================ datos */
  function loadData() {
    var queries = [
      client
        .from("support_requests")
        .select("id, ticket_number, first_name, last_name, email, phone, city, neighborhood, address, message, status, priority, fault_type, assigned_to, paused_at, pause_reason, created_at, updated_at, support_replies (id, author_id, message, created_at, email_sent), support_status_history (to_status, changed_at, changed_by), support_pauses (reason, started_at, ended_at), support_client_notes (id, message, created_at)")
        .order("created_at", { ascending: false })
        .order("created_at", { referencedTable: "support_replies", ascending: true })
        .limit(2000),
      client.from("support_sla_policies").select("priority, response_minutes, resolution_minutes"),
      client.from("staff").select("user_id, role, display_name, email, cities, available, created_at").order("display_name")
    ];
    queries.push(client.from("support_ratings").select("request_id, technician_id, tech_score, service_score, comment, created_at, updated_at"));
    if (isAdmin()) queries.push(client.from("support_rejections").select("request_id, user_id, reason, created_at"));
    // Avisos por correo enviados al técnico (función notify-tech); siempre va de último.
    queries.push(client.from("tech_alerts").select("request_id, user_id, kind, sent, sent_at").order("sent_at"));
    return Promise.all(queries).then(function (results) {
      var alerts = results[results.length - 1];
      state.alerts = {};
      (alerts && !alerts.error ? alerts.data : []).forEach(function (a) {
        (state.alerts[a.request_id] = state.alerts[a.request_id] || []).push(a);
      });
      if (!isAdmin()) results = results.slice(0, -1);
      var error = results[0].error || results[1].error || results[2].error;
      if (error) throw error;
      state.rows = results[0].data;
      state.policies = {};
      results[1].data.forEach(function (p) { state.policies[p.priority] = p; });
      state.staff = results[2].data;
      state.me = state.staff.filter(function (m) { return m.user_id === state.user.id; })[0] || state.me;
      state.ratings = {};
      (results[3] && !results[3].error ? results[3].data : []).forEach(function (r) { state.ratings[r.request_id] = r; });
      state.rejections = results[4] && !results[4].error ? results[4].data : [];
    });
  }

  function refresh(message) {
    return loadData()
      .then(function () {
        render();
        if (message) toast(message, "ok");
      })
      .catch(function (error) { toast(errorText(error), "error"); });
  }

  /* En vivo (Supabase Realtime): cuando llega o cambia un servicio, el cliente agrega
     una observación o alguien responde, el panel se actualiza en segundos. Cada
     cuenta solo recibe avisos de lo que sus reglas RLS le dejan ver. Si en ese
     momento se está escribiendo o hay una ventana abierta, espera y lo intenta de
     nuevo, para no perder lo escrito. */
  var liveTimer = null;

  function liveRefresh() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () {
      var active = document.activeElement;
      var typing = (active && /^(TEXTAREA|INPUT|SELECT)$/.test(active.tagName)) ||
        Array.prototype.some.call(document.querySelectorAll("textarea"), function (t) { return t.value.trim(); });
      if (typing || (modal && modal.open) || busy) {
        liveTimer = setTimeout(liveRefresh, 4000);
        return;
      }
      refresh();
    }, 700);
  }

  function subscribeLive() {
    var channel = client.channel("panel-" + state.user.id);
    ["support_requests", "support_status_history", "support_replies", "support_pauses", "support_client_notes", "support_ratings"].forEach(function (table) {
      channel.on("postgres_changes", { event: "*", schema: "public", table: table }, liveRefresh);
    });
    channel.subscribe();
  }

  var busy = false; // evita doble clic: una acción a la vez

  function runAction(row, action, reason, userId) {
    if (busy) return Promise.resolve();
    busy = true;
    document.body.classList.add("is-busy");
    return client
      .rpc("support_action", { p_request_id: row.id, p_action: action, p_reason: reason || null, p_user: userId || null })
      .then(function (result) {
        if (result.error) throw result.error;
        var labels = {
          aceptar: "Servicio aceptado.",
          rechazar: "Servicio rechazado. Se ofreció a otro técnico.",
          en_camino: "Marcado «En camino».",
          llegue: "Marcado «En sitio».",
          iniciar: "Trabajo iniciado.",
          pausar: "Servicio en pausa: el reloj se detuvo.",
          reanudar: "Servicio reanudado.",
          solucionar: "¡Servicio solucionado! Se cerrará solo en 24 horas.",
          reabrir: "Servicio reabierto.",
          cerrar: "Servicio cerrado.",
          asignar: "Técnico asignado.",
          desasignar: "Servicio sin técnico."
        };
        return refresh(labels[action]);
      })
      .catch(function (error) { toast(errorText(error), "error"); })
      .then(function () {
        busy = false;
        document.body.classList.remove("is-busy");
      });
  }

  /* ============================================================ ventana pequeña (motivos) */
  function askReason(title, help, options, onConfirm) {
    if (!modal) {
      modal = el("dialog", { class: "modal" });
      modal.addEventListener("click", function (event) { if (event.target === modal) modal.close(); });
      document.body.appendChild(modal);
    }
    modal.innerHTML = "";
    var choice = options && options.length ? optionsSelect(
      options.concat(["Otro motivo"]).reduce(function (acc, o) { acc[o] = o; return acc; }, {}),
      options.concat(["Otro motivo"]),
      options[0],
      { "aria-label": "Motivo" }
    ) : null;
    var text = el("textarea", { class: "input", rows: "2", placeholder: options ? "Detalle (opcional)" : "Escribe el motivo", "aria-label": "Detalle del motivo" });
    var form = el("form", { class: "modal-box", method: "dialog" }, [
      el("h2", { text: title }),
      help ? el("p", { class: "muted", text: help }) : null,
      choice,
      text,
      el("div", { class: "row-actions" }, [
        el("button", { type: "button", class: "btn ghost", text: "Cancelar", onclick: function () { modal.close(); } }),
        el("button", { type: "submit", class: "btn primary", text: "Confirmar" })
      ])
    ]);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var reason = choice && choice.value !== "Otro motivo" ? choice.value + (text.value.trim() ? ": " + text.value.trim() : "") : text.value.trim();
      if (!reason) {
        text.focus();
        return;
      }
      modal.close();
      onConfirm(reason);
    });
    modal.appendChild(form);
    modal.showModal();
  }

  function actionButtons(row, compact) {
    var mine = row.assigned_to === state.user.id;
    var buttons = [];
    if (mine && QUICK_ACTIONS[row.status] && !row.paused_at) {
      QUICK_ACTIONS[row.status].forEach(function (a) {
        buttons.push(el("button", {
          type: "button",
          class: "btn " + a[2] + (compact ? " small" : ""),
          text: a[1],
          onclick: function (event) {
            event.stopPropagation();
            if (a[0] === "rechazar") {
              askReason("¿Rechazar este servicio?", "Se le ofrecerá a otro técnico de la ciudad. Rechazar no tiene penalidad: eres independiente.", ["No tengo disponibilidad", "Queda muy lejos", "No es mi especialidad"], function (reason) { runAction(row, "rechazar", reason); });
            } else {
              runAction(row, a[0]);
            }
          }
        }));
      });
    }
    if (mine && ["en_sitio", "en_proceso"].indexOf(row.status) !== -1) {
      buttons.push(row.paused_at
        ? el("button", { type: "button", class: "btn primary" + (compact ? " small" : ""), text: "Reanudar", onclick: function (event) { event.stopPropagation(); runAction(row, "reanudar"); } })
        : el("button", {
            type: "button",
            class: "btn ghost" + (compact ? " small" : ""),
            text: "Pausar",
            onclick: function (event) {
              event.stopPropagation();
              askReason("Pausar el servicio", "Mientras esté en pausa, el reloj del tiempo objetivo se detiene.", PAUSE_REASONS, function (reason) { runAction(row, "pausar", reason); });
            }
          }));
    }
    return buttons;
  }

  /* ============================================================ tabla de servicios */
  function ticketTable(rows, options) {
    options = options || {};
    if (!rows.length) return el("p", { class: "empty", text: options.empty || "No hay servicios para mostrar." });
    var head = ["Ticket", "Cliente y ubicación", "Falla", "Prioridad"];
    if (options.showTech) head.push("Técnico");
    head = head.concat(["Estado", "Tiempo objetivo", options.actions ? "Acciones" : null]).filter(Boolean);
    return el("div", { class: "table-wrap" }, [
      el("table", { class: "tickets" }, [
        el("thead", {}, [el("tr", {}, head.map(function (h) { return el("th", { scope: "col", text: h }); }))]),
        el("tbody", {}, rows.map(function (row) {
          var cells = [
            el("td", { "data-label": "Ticket" }, [
              el("strong", { class: "code", text: ticketCode(row) }),
              el("span", { class: "muted small", text: formatShort(row.created_at) }),
              // Aviso de observaciones del cliente (se leen en el detalle).
              state.ratings && state.ratings[row.id] ? el("span", { class: "small rating-flag", title: "Calificación del cliente: técnico " + state.ratings[row.id].tech_score + " y servicio " + state.ratings[row.id].service_score + " de 5", text: "★ " + state.ratings[row.id].tech_score + "/5" }) : null,
              (row.support_client_notes || []).length ? el("span", { class: "small note-flag", text: "💬 " + row.support_client_notes.length + ((row.support_client_notes.length === 1) ? " observación" : " observaciones") }) : null
            ]),
            el("td", { "data-label": "Cliente" }, [
              el("span", { text: (row.first_name + " " + row.last_name).trim() }),
              el("span", { class: "muted small", text: "📍 " + [row.city, row.neighborhood].filter(Boolean).join(" · ") })
            ]),
            el("td", { "data-label": "Falla", text: FAULT_LABELS[row.fault_type] || row.fault_type }),
            el("td", { "data-label": "Prioridad" }, [priorityTag(row.priority)])
          ];
          if (options.showTech) {
            cells.push(el("td", { "data-label": "Técnico" }, [
              row.assigned_to ? el("span", { text: staffName(row.assigned_to) }) : el("span", { class: "tag warn", text: "Sin técnico" })
            ]));
          }
          cells.push(el("td", { "data-label": "Estado" }, [
            statusPill(row.status),
            el("span", { class: "muted small", text: "hace " + durationText(Date.now() - ticketTimes(row).statusSince) })
          ]));
          cells.push(el("td", { "data-label": "Tiempo" }, [clockNode(row, true)]));
          if (options.actions) cells.push(el("td", { "data-label": "Acciones", class: "actions-cell" }, actionButtons(row, true)));
          return el("tr", {
            class: "ticket-row" + (isOverdueNow(row) ? " is-overdue" : ""),
            tabindex: "0",
            onclick: function () { openDrawer(row.id); },
            onkeydown: function (event) { if (event.key === "Enter") openDrawer(row.id); }
          }, cells);
        }))
      ])
    ]);
  }

  /* ============================================================ indicadores */

  // Indicadores con gráficas (barras y círculos): public/js/graficas.js.
  var G = window.InfinityGraficas;

  // Tiempos objetivo de la prioridad media (con la que llegan las solicitudes).
  function targetMs(kind) {
    var p = state.policies.media || { response_minutes: 480, resolution_minutes: 4320 };
    return (kind === "aceptar" ? p.response_minutes : p.resolution_minutes) * 60000;
  }

  function share(part, total) {
    return total ? part / total : 0;
  }

  // Indicador de un tiempo promedio en círculo, como porcentaje del tiempo objetivo
  // (pedido del usuario): «36 %» = el promedio usa el 36 % del tiempo permitido.
  var TIME_WORDS = { ok: "● Dentro del objetivo", risk: "▲ Cerca del objetivo", late: "✕ Sobre el objetivo" };

  function timeTile(label, value, kind, detail, key) {
    var target = targetMs(kind);
    var level = G.levelForTime(value, target);
    var pct = value == null ? null : Math.round((value / target) * 100);
    return G.ringTile({
      key: key,
      label: label,
      ratio: value == null ? 0 : value / target,
      value: pct == null ? "—" : pct + " %",
      level: level,
      levelText: level ? TIME_WORDS[level] : null,
      note: value == null ? "sin datos aún" : durationText(value) + " de " + durationText(target),
      detail: detail,
      title: label + ": " + durationText(value) + " · " + (pct == null ? "—" : pct + " %") + " del objetivo de " + durationText(target) + " (prioridad media)"
    });
  }

  /* ============================================================ calificaciones */
  // Calificaciones del cliente (support_ratings, 1 a 5 estrellas para el técnico y
  // para el servicio). El administrador ve el ranking; cada técnico, las suyas.
  function starsText(score) {
    var n = Math.round(score || 0);
    return "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n);
  }

  function scoreText(value) {
    return value == null ? "—" : (Math.round(value * 10) / 10).toString().replace(".", ",");
  }

  // Resumen de calificaciones de un técnico (o de todos si no se indica).
  function ratingSummary(techId) {
    var list = Object.keys(state.ratings || {}).map(function (k) { return state.ratings[k]; })
      .filter(function (r) { return !techId || r.technician_id === techId; });
    return {
      count: list.length,
      tech: average(list.map(function (r) { return r.tech_score; })),
      service: average(list.map(function (r) { return r.service_score; })),
      list: list
    };
  }

  // Tarjeta con círculo: promedio de estrellas sobre 5.
  function ratingTile(key, label, summary, field) {
    var value = summary[field];
    var pct = value == null ? null : Math.round((value / 5) * 100);
    return G.ringTile({
      key: key,
      label: label,
      ratio: value == null ? 0 : value / 5,
      value: value == null ? "—" : scoreText(value) + " ★",
      level: pct == null ? null : G.levelForPercent(pct, 84, 64),
      levelText: value == null ? null : starsText(value),
      note: summary.count ? summary.count + (summary.count === 1 ? " calificación" : " calificaciones") : "aún sin calificaciones",
      detail: "promedio sobre 5 estrellas"
    });
  }

  // Círculo pequeño con su cifra, para celdas de tablas.
  function cellMeter(text, ratio, level, aria, key) {
    return G.miniRing(ratio, level, String(text), aria, key);
  }

  function startOfToday() {
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function startOfMonth(key) {
    var parts = (key || monthKey(new Date())).split("-");
    return new Date(+parts[0], +parts[1] - 1, 1).getTime();
  }

  function monthKey(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1);
  }

  function monthName(key) {
    var parts = key.split("-");
    return new Date(+parts[0], +parts[1] - 1, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
  }

  function percent(part, total) {
    return total ? Math.round((part / total) * 100) : null;
  }

  function average(values) {
    return values.length ? values.reduce(function (a, b) { return a + b; }, 0) / values.length : null;
  }

  // Indicadores de un grupo de servicios (de un técnico o de todo el equipo).
  function summarize(rows) {
    var solved = rows.filter(function (r) { return DONE.indexOf(r.status) !== -1; });
    var times = solved.map(ticketTimes);
    var lateSolved = times.filter(function (t) { return t.resolutionMet === false; }).length;
    var lateOpen = rows.filter(function (r) { return OPEN.indexOf(r.status) !== -1 && isOverdueNow(r); }).length;
    var onSite = rows.map(function (r) { return ticketTimes(r).onSiteMs; }).filter(function (v) { return v != null; });
    return {
      total: rows.length,
      solved: solved.length,
      effectiveness: percent(solved.length, rows.length),
      late: lateSolved + lateOpen,
      compliance: percent(times.filter(function (t) { return t.resolutionMet; }).length, solved.length + lateOpen),
      avgResolution: average(times.map(function (t) { return t.workMs; }).filter(function (v) { return v != null; })),
      onSiteTotal: onSite.reduce(function (a, b) { return a + b; }, 0),
      workTotal: times.map(function (t) { return t.workMs || 0; }).reduce(function (a, b) { return a + b; }, 0),
      open: rows.filter(function (r) { return OPEN.indexOf(r.status) !== -1; }).length
    };
  }

  /* ============================================================ detalle de un indicador */
  // Al tocar un indicador se abre un apartado con los servicios que cuenta
  // (pedido del usuario, 29/11/2026). Va en la dirección «#detalle/<clave>», así la
  // flecha «atrás» del navegador vuelve al tablero.
  function zoomTile(tile, key) {
    tile.classList.add("is-link");
    tile.setAttribute("role", "link");
    tile.setAttribute("tabindex", "0");
    tile.setAttribute("aria-label", tile.title + ". Ver el detalle");
    tile.appendChild(el("p", { class: "kpi-more", text: "Ver detalle →" }));
    function go() { location.hash = "#detalle/" + key; }
    tile.addEventListener("click", go);
    tile.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); go(); }
    });
    return tile;
  }

  function isLateRow(r) {
    return (DONE.indexOf(r.status) !== -1 && ticketTimes(r).resolutionMet === false) ||
      (OPEN.indexOf(r.status) !== -1 && isOverdueNow(r));
  }

  function newestFirst(a, b) { return ms(b.created_at) - ms(a.created_at); }

  // Qué muestra cada indicador: título, explicación y grupos de servicios.
  function zoomConfig(key) {
    var monthStart = startOfMonth();
    var all = state.rows;
    var mine = all.filter(function (r) { return r.assigned_to === state.user.id; });
    var isOpen = function (r) { return OPEN.indexOf(r.status) !== -1; };
    var isDone = function (r) { return DONE.indexOf(r.status) !== -1; };
    var inMonth = function (r) { return ms(r.created_at) >= monthStart; };
    var risky = function (r) { var c = clockState(r, ticketTimes(r), Date.now()); return !!(c && c.level === "risk"); };
    var rated = function (rows) { return rows.filter(function (r) { return state.ratings && state.ratings[r.id]; }).sort(newestFirst); };
    var myRated = function () { return rated(all).filter(function (r) { return state.ratings[r.id].technician_id === state.user.id; }); };
    var sup = { parent: "supervision", admin: true };
    var mis = { parent: "mis-servicios", admin: false };
    function cfg(base, title, text, groups, extra) {
      return { parent: base.parent, admin: base.admin, title: title, text: text, groups: groups, extra: extra };
    }
    switch (key) {
      case "sup-sin":
        return cfg(sup, "Sin técnico", "Servicios que no tienen técnico: no había uno disponible en su ciudad o todos lo rechazaron. Ábrelos para asignar uno.", [
          { rows: all.filter(function (r) { return r.status === "pendiente"; }).sort(byUrgency), empty: "Todos los servicios tienen técnico." }]);
      case "sup-abiertos":
        return cfg(sup, "Abiertos", "Servicios que aún no se solucionan, del más urgente al menos urgente.", [
          { title: "Esperando que el técnico acepte", rows: all.filter(function (r) { return WAITING.indexOf(r.status) !== -1; }).sort(byUrgency), empty: "Ninguno está esperando aceptación." },
          { title: "En progreso", rows: all.filter(function (r) { return WORKING.indexOf(r.status) !== -1; }).sort(byUrgency), empty: "Ninguno está en progreso." }]);
      case "sup-progreso":
        return cfg(sup, "En progreso", "Servicios aceptados: el técnico va en camino, está en el sitio o trabajando.", [
          { rows: all.filter(function (r) { return WORKING.indexOf(r.status) !== -1; }).sort(byUrgency), empty: "Ningún servicio está en progreso." }]);
      case "sup-solucionados":
        return cfg(sup, "Solucionados del mes", "Servicios de este mes que ya se solucionaron o se cerraron, del más reciente al más antiguo.", [
          { rows: all.filter(function (r) { return inMonth(r) && isDone(r); }).sort(newestFirst), empty: "Aún no hay servicios solucionados este mes." }]);
      case "sup-vencidos":
        return cfg(sup, "Vencidos y en riesgo", "Servicios abiertos que ya pasaron su tiempo objetivo o están cerca (desde el 75 %), y los del mes que se solucionaron fuera de tiempo.", [
          { title: "Vencidos ahora", rows: all.filter(function (r) { return isOpen(r) && isOverdueNow(r); }).sort(byUrgency), empty: "Ningún servicio abierto está vencido." },
          { title: "En riesgo", rows: all.filter(function (r) { return isOpen(r) && risky(r); }).sort(byUrgency), empty: "Ninguno está en riesgo." },
          { title: "Solucionados fuera de tiempo este mes", rows: all.filter(function (r) { return inMonth(r) && isDone(r) && ticketTimes(r).resolutionMet === false; }).sort(newestFirst), empty: "Ninguno se solucionó fuera de tiempo." }]);
      case "sup-satisfaccion":
        return cfg(sup, "Satisfacción de clientes", "Lo que respondieron los clientes al calificar cada servicio, del más reciente al más antiguo.", [
          { title: "Servicios calificados", rows: rated(all), empty: "Aún no hay calificaciones." }], function () { return ratingsList(rated(all)); });
      case "sup-cumplimiento":
        return cfg(sup, "Cumplimiento del mes", "Servicios del mes solucionados dentro del tiempo objetivo y los que no (incluye los abiertos que ya vencieron).", [
          { title: "Dentro del tiempo", rows: all.filter(function (r) { return inMonth(r) && isDone(r) && ticketTimes(r).resolutionMet; }).sort(newestFirst), empty: "Aún no hay servicios solucionados a tiempo este mes." },
          { title: "Fuera del tiempo", rows: all.filter(function (r) { return inMonth(r) && isLateRow(r); }).sort(newestFirst), empty: "Ninguno fuera de tiempo." }]);
      case "mis-asignados":
        return cfg(mis, "Asignados hoy", "Servicios que te asignaron hoy.", [
          { rows: mine.filter(function (r) { return ms(r.created_at) >= startOfToday(); }).sort(byUrgency), empty: "Hoy no te han asignado servicios." }]);
      case "mis-efectividad":
        return cfg(mis, "Mis servicios del mes", "Todos los servicios que te asignaron este mes.", [
          { title: "Solucionados", rows: mine.filter(function (r) { return inMonth(r) && isDone(r); }).sort(newestFirst), empty: "Aún no hay solucionados." },
          { title: "Sin solucionar", rows: mine.filter(function (r) { return inMonth(r) && isOpen(r); }).sort(byUrgency), empty: "No tienes servicios pendientes." }]);
      case "mis-solucionados":
      case "mis-solucion":
      case "mis-sitio":
        return cfg(mis, "Mis solucionados del mes", "Servicios que solucionaste este mes. Abre cada uno para ver sus tiempos y su historial.", [
          { rows: mine.filter(function (r) { return inMonth(r) && isDone(r); }).sort(newestFirst), empty: "Aún no has solucionado servicios este mes." }]);
      case "mis-vencidos":
        return cfg(mis, "Mis vencidos del mes", "Servicios del mes que pasaron su tiempo objetivo: abiertos vencidos y solucionados fuera de tiempo.", [
          { rows: mine.filter(function (r) { return inMonth(r) && isLateRow(r); }).sort(byUrgency), empty: "Ninguno fuera de tiempo. ¡Bien!" }]);
      case "mis-calificacion":
        return cfg(mis, "Mi calificación", "Lo que respondieron los clientes sobre tus servicios.", [
          { title: "Servicios calificados", rows: myRated(), empty: "Aún no tienes calificaciones." }], function () { return ratingsList(myRated()); });
    }
    return null;
  }

  // Tarjetas con cada calificación: estrellas, comentario, cliente y técnico.
  function ratingsList(rows) {
    if (!rows.length) return null;
    return el("div", { class: "rating-cards" }, rows.map(function (row) {
      var r = state.ratings[row.id];
      return el("button", { type: "button", class: "rating-card", onclick: function () { openDrawer(row.id); } }, [
        el("span", { class: "rating-card-head" }, [
          el("strong", { class: "code", text: ticketCode(row) }),
          el("span", { class: "muted small", text: formatShort(r.updated_at || r.created_at) })
        ]),
        el("span", { class: "rating-line" }, [el("span", { class: "muted small", text: "Técnico " }), el("span", { class: "rating-stars", text: starsText(r.tech_score) }), el("span", { class: "small", text: " " + r.tech_score + "/5" })]),
        el("span", { class: "rating-line" }, [el("span", { class: "muted small", text: "Servicio " }), el("span", { class: "rating-stars", text: starsText(r.service_score) }), el("span", { class: "small", text: " " + r.service_score + "/5" })]),
        el("span", { class: "rating-comment", text: r.comment ? "«" + r.comment + "»" : "Sin comentario" }),
        el("span", { class: "muted small", text: (row.first_name + " " + row.last_name).trim() + " · " + (r.technician_id ? staffName(r.technician_id) : "sin técnico") })
      ]);
    }));
  }

  function renderZoom(conf) {
    var parentName = conf.parent === "supervision" ? "Supervisión" : "Mis servicios";
    var total = conf.groups.reduce(function (n, g) { return n + g.rows.length; }, 0);
    app.appendChild(el("a", { class: "back-link", href: "#" + conf.parent, text: "← Volver a " + parentName }));
    app.appendChild(el("section", { class: "page-head" }, [
      el("div", {}, [
        el("h1", { text: conf.title + " (" + total + ")" }),
        el("p", { class: "muted", text: conf.text + " Toca un servicio para ver su detalle; la lista se actualiza en vivo." })
      ])
    ]));
    var extra = conf.extra && conf.extra();
    if (extra) app.appendChild(el("section", { class: "card" }, [el("h2", { text: "Comentarios de los clientes" }), extra]));
    conf.groups.forEach(function (g) {
      var body = [];
      if (g.title) body.push(el("h2", { text: g.title + " (" + g.rows.length + ")" }));
      body.push(ticketTable(g.rows, { showTech: isAdmin(), actions: conf.parent === "mis-servicios", empty: g.empty }));
      app.appendChild(el("section", { class: "card zoom-group" }, body));
    });
  }

  /* ============================================================ vista: Mis servicios */
  function renderMine() {
    var mine = state.rows.filter(function (r) { return r.assigned_to === state.user.id; });
    var monthStart = startOfMonth();
    var thisMonth = mine.filter(function (r) { return ms(r.created_at) >= monthStart; });
    var today = mine.filter(function (r) { return ms(r.created_at) >= startOfToday(); });
    var s = summarize(thisMonth);

    var available = el("input", { type: "checkbox", id: "available", checked: state.me && state.me.available });
    available.addEventListener("change", function () {
      client.rpc("staff_set_available", { p_available: available.checked }).then(function (result) {
        if (result.error) {
          available.checked = !available.checked;
          toast(errorText(result.error), "error");
          return;
        }
        state.me.available = available.checked;
        toast(available.checked ? "Recibirás servicios nuevos de tu ciudad." : "No recibirás servicios nuevos hasta que vuelvas a activarte.", "ok");
      });
    });

    var cities = state.me && state.me.cities && state.me.cities.length ? state.me.cities.join(", ") : "sin ciudad asignada (pídele al administrador que la configure)";
    app.appendChild(el("section", { class: "page-head" }, [
      el("div", {}, [
        el("h1", { text: "Mis servicios" }),
        el("p", { class: "muted", text: "Ciudades que atiendes: " + cities })
      ]),
      el("label", { class: "switch", for: "available" }, [
        available,
        el("span", { class: "switch-track", "aria-hidden": "true" }),
        el("span", { text: "Disponible para recibir servicios" })
      ])
    ]));

    app.appendChild(el("div", { class: "kpis" }, [
      zoomTile(G.ringTile({ key: "mis/asignados", label: "Asignados hoy", ratio: share(today.length, thisMonth.length), value: String(today.length), note: today.length + " de " + thisMonth.length + " en el mes" }), "mis-asignados"),
      zoomTile(G.ringTile({ key: "mis/efectividad", label: "Efectividad del mes", percent: s.effectiveness, detail: s.solved + " de " + s.total + " solucionados" }), "mis-efectividad"),
      zoomTile(G.ringTile({ key: "mis/solucionados", label: "Solucionados", ratio: share(s.solved, s.total), value: String(s.solved), level: "ok", note: s.solved + " de " + s.total + " asignados", detail: "en el mes" }), "mis-solucionados"),
      zoomTile(G.ringTile({ key: "mis/vencidos", label: "Vencidos", ratio: share(s.late, s.total), value: String(s.late), level: s.late ? "late" : "ok", note: s.late + " de " + s.total + " asignados", detail: s.late ? "fuera de tiempo en el mes" : "ninguno fuera de tiempo" }), "mis-vencidos"),
      zoomTile(timeTile("Promedio de solución", s.avgResolution, "resolver", "sin contar pausas", "mis/solucion"), "mis-solucion"),
      zoomTile(ratingTile("mis/calificacion", "Mi calificación", ratingSummary(state.user.id), "tech"), "mis-calificacion"),
      zoomTile(G.ringTile({ key: "mis/sitio", label: "Tiempo en sitio", ratio: share(s.onSiteTotal, Math.max(s.workTotal, s.onSiteTotal)), value: s.onSiteTotal ? G.hoursText(s.onSiteTotal) : "0 h", note: s.workTotal ? Math.round(share(s.onSiteTotal, Math.max(s.workTotal, s.onSiteTotal)) * 100) + " % del tiempo de solución" : "en el mes", detail: "horas reales en el sitio este mes" }), "mis-sitio")
    ]));

    var filters = [["activos", "Activos"], ["solucionados", "Solucionados"], ["todos", "Todos"]];
    var rows = mine.filter(function (r) {
      if (state.myFilter === "activos") return OPEN.indexOf(r.status) !== -1;
      if (state.myFilter === "solucionados") return DONE.indexOf(r.status) !== -1;
      return true;
    }).sort(byUrgency);
    app.appendChild(el("div", { class: "toolbar" }, filters.map(function (f) {
      var count = mine.filter(function (r) {
        return f[0] === "activos" ? OPEN.indexOf(r.status) !== -1 : f[0] === "solucionados" ? DONE.indexOf(r.status) !== -1 : true;
      }).length;
      return el("button", {
        type: "button",
        class: "chip" + (state.myFilter === f[0] ? " is-active" : ""),
        "aria-pressed": state.myFilter === f[0] ? "true" : "false",
        text: f[1] + " (" + count + ")",
        onclick: function () { state.myFilter = f[0]; render(); }
      });
    })));
    app.appendChild(ticketTable(rows, {
      actions: true,
      empty: state.myFilter === "activos" ? "No tienes servicios activos. Cuando te asignen uno, aparecerá aquí." : "No hay servicios con este filtro."
    }));
  }

  /* ============================================================ vista: Supervisión */
  function renderSupervision() {
    var now = Date.now();
    var open = state.rows.filter(function (r) { return OPEN.indexOf(r.status) !== -1; });
    var monthRows = state.rows.filter(function (r) { return ms(r.created_at) >= startOfMonth(); });
    var s = summarize(monthRows);
    var pending = state.rows.filter(function (r) { return r.status === "pendiente"; });
    var overdue = open.filter(isOverdueNow);
    var risk = open.filter(function (r) { var c = clockState(r, ticketTimes(r), now); return c && c.level === "risk"; });
    var waitingCount = open.filter(function (r) { return WAITING.indexOf(r.status) !== -1; }).length;
    var inProgress = open.filter(function (r) { return WORKING.indexOf(r.status) !== -1; }).length;

    app.appendChild(el("section", { class: "page-head" }, [
      el("div", {}, [el("h1", { text: "Supervisión" }), el("p", { class: "muted", text: "Toda la operación en tiempo real: los relojes avanzan cada segundo y los cambios llegan en vivo." })])
    ]));
    app.appendChild(el("div", { class: "kpis" }, [
      zoomTile(G.ringTile({ key: "sup/sin", label: "Sin técnico", ratio: share(pending.length, open.length), value: String(pending.length), level: pending.length ? "risk" : "ok", note: pending.length + " de " + open.length + " abiertos", detail: pending.length ? "pendientes de asignar" : "todos tienen técnico" }), "sup-sin"),
      // El círculo es la parte de los servicios del mes que siguen abiertos (antes era la
      // parte que espera aceptación y con 0 esperando quedaba vacío aunque hubiera abiertos).
      zoomTile(G.ringTile({ key: "sup/abiertos", label: "Abiertos", ratio: share(open.length, Math.max(s.total, open.length)), value: String(open.length), note: open.length + " de " + Math.max(s.total, open.length) + " del mes siguen abiertos", detail: waitingCount + " esperando aceptación" }), "sup-abiertos"),
      zoomTile(G.ringTile({ key: "sup/progreso", label: "En progreso", ratio: share(inProgress, open.length), value: String(inProgress), note: inProgress + " de " + open.length + " abiertos", detail: "aceptados, en camino o trabajando" }), "sup-progreso"),
      zoomTile(G.ringTile({ key: "sup/solucionados", label: "Solucionados", ratio: share(s.solved, s.total), value: String(s.solved), level: "ok", note: s.solved + " de " + s.total + " del mes", detail: "en el mes" }), "sup-solucionados"),
      zoomTile(G.ringTile({ key: "sup/vencidos", label: "Vencidos ahora", ratio: share(overdue.length, open.length), value: String(overdue.length), level: overdue.length ? "late" : risk.length ? "risk" : "ok", note: overdue.length + " de " + open.length + " abiertos", detail: risk.length + " en riesgo" }), "sup-vencidos"),
      zoomTile(ratingTile("sup/satisfaccion", "Satisfacción de clientes", ratingSummary(), "service"), "sup-satisfaccion"),
      zoomTile(G.ringTile({ key: "sup/cumplimiento", label: "Cumplimiento del mes", percent: s.compliance, detail: "tiempo en sitio del equipo: " + (s.onSiteTotal ? G.hoursText(s.onSiteTotal) : "0 h") }), "sup-cumplimiento")
    ]));

    // Rendimiento por técnico.
    var perTech = state.staff.map(function (m) {
      var all = state.rows.filter(function (r) { return r.assigned_to === m.user_id; });
      var month = all.filter(function (r) { return ms(r.created_at) >= startOfMonth(); });
      var t = summarize(month);
      var rejected = state.rejections.filter(function (x) { return x.user_id === m.user_id && ms(x.created_at) >= startOfMonth(); }).length;
      return { m: m, load: all.filter(function (r) { return OPEN.indexOf(r.status) !== -1; }).length, t: t, rejected: rejected };
    });
    // Ranking de técnicos según la calificación de los clientes (pedido del usuario).
    var ranking = state.staff.map(function (m) { return { m: m, r: ratingSummary(m.user_id) }; })
      .filter(function (x) { return x.m.role !== "admin" || x.r.count; })
      .sort(function (a, b) {
        if (!a.r.count !== !b.r.count) return a.r.count ? -1 : 1;
        return (b.r.tech || 0) - (a.r.tech || 0) || (b.r.service || 0) - (a.r.service || 0) || b.r.count - a.r.count;
      });
    var medals = ["🥇", "🥈", "🥉"];
    app.appendChild(el("section", { class: "card" }, [
      el("h2", { text: "Ranking de técnicos (calificación de los clientes)" }),
      ranking.length ? el("div", { class: "table-wrap" }, [
        el("table", { class: "simple ranking" }, [
          el("thead", {}, [el("tr", {}, ["Puesto", "Técnico", "Técnico (★)", "Servicio (★)", "Calificaciones", "Último comentario"].map(function (h) { return el("th", { scope: "col", text: h }); }))]),
          el("tbody", {}, ranking.map(function (x, i) {
            var lastComment = x.r.list.filter(function (r) { return r.comment; }).sort(function (a, b) { return ms(b.updated_at) - ms(a.updated_at); })[0];
            return el("tr", {}, [
              el("td", { "data-label": "Puesto", class: "rank-pos", text: x.r.count ? (medals[i] || String(i + 1)) : "—" }),
              el("td", { "data-label": "Técnico" }, [el("strong", { text: x.m.display_name })]),
              el("td", { "data-label": "Técnico (★)" }, [x.r.count ? cellMeter(scoreText(x.r.tech) + " " + starsText(x.r.tech), x.r.tech / 5, G.levelForPercent(Math.round(x.r.tech / 5 * 100), 84, 64), x.m.display_name + ": " + scoreText(x.r.tech) + " de 5 estrellas", "rank-t/" + x.m.user_id) : el("span", { class: "muted", text: "Sin calificaciones" })]),
              el("td", { "data-label": "Servicio (★)" }, [x.r.count ? cellMeter(scoreText(x.r.service) + " " + starsText(x.r.service), x.r.service / 5, G.levelForPercent(Math.round(x.r.service / 5 * 100), 84, 64), "Servicio de " + x.m.display_name + ": " + scoreText(x.r.service) + " de 5 estrellas", "rank-s/" + x.m.user_id) : el("span", { class: "muted", text: "—" })]),
              el("td", { "data-label": "Calificaciones", text: String(x.r.count) }),
              el("td", { "data-label": "Último comentario", class: "muted small", text: lastComment ? "«" + lastComment.comment + "»" : "—" })
            ]);
          }))
        ])
      ]) : el("p", { class: "muted", text: "Aún no hay técnicos en el equipo." })
    ]));

    var maxLoad = Math.max.apply(null, perTech.map(function (p) { return p.load; }).concat([1]));
    app.appendChild(el("section", { class: "card" }, [
      el("h2", { text: "Rendimiento por técnico (mes actual)" }),
      el("div", { class: "table-wrap" }, [
        el("table", { class: "simple" }, [
          el("thead", {}, [el("tr", {}, ["Técnico", "Ciudades", "Disponible", "Carga actual", "Asignados", "% cierre", "Vencidos", "Rechazos", "Tiempo en sitio"].map(function (h) { return el("th", { scope: "col", text: h }); }))]),
          el("tbody", {}, perTech.map(function (p) {
            return el("tr", {}, [
              el("td", { "data-label": "Técnico" }, [el("strong", { text: p.m.display_name }), p.m.role === "admin" ? el("span", { class: "muted small", text: " (admin)" }) : null]),
              el("td", { "data-label": "Ciudades", text: (p.m.cities || []).join(", ") || "—" }),
              el("td", { "data-label": "Disponible", text: p.m.available ? "● Sí" : "○ No" }),
              el("td", { "data-label": "Carga actual" }, [cellMeter(p.load, share(p.load, maxLoad), null, p.m.display_name + ": " + p.load + " servicios abiertos", "carga/" + p.m.user_id)]),
              el("td", { "data-label": "Asignados", text: String(p.t.total) }),
              el("td", { "data-label": "% cierre" }, [p.t.effectiveness == null ? el("span", { text: "—" }) : cellMeter(p.t.effectiveness + " %", p.t.effectiveness / 100, G.levelForPercent(p.t.effectiveness), p.m.display_name + ": " + p.t.effectiveness + " % de cierre", "cierre/" + p.m.user_id)]),
              el("td", { "data-label": "Vencidos", class: p.t.late ? "is-late-text" : "", text: (p.t.late ? "✕ " : "") + p.t.late }),
              el("td", { "data-label": "Rechazos", text: String(p.rejected) }),
              el("td", { "data-label": "Tiempo en sitio", text: p.t.onSiteTotal ? durationText(p.t.onSiteTotal) : "—" })
            ]);
          }))
        ])
      ])
    ]));

    // Monitor general con filtros.
    var f = state.monitor;
    var cities = Array.from(new Set(state.rows.map(function (r) { return r.city; }))).sort();
    var techLabels = { "": "Todos los técnicos", sin: "Sin técnico" };
    var techOrder = ["", "sin"];
    state.staff.forEach(function (m) { techLabels[m.user_id] = m.display_name; techOrder.push(m.user_id); });
    var statusLabels = Object.assign({ abiertos: "Abiertos", "": "Todos los estados" }, STATUS_LABELS);
    var prioLabels = Object.assign({ "": "Todas las prioridades" }, PRIORITY_LABELS);
    var cityLabels = { "": "Todas las ciudades" };
    cities.forEach(function (c) { cityLabels[c] = c; });

    var controls = [
      optionsSelect(techLabels, techOrder, f.tech, { "aria-label": "Técnico", "data-key": "tech" }),
      optionsSelect(statusLabels, ["abiertos", ""].concat(STATUS_ORDER), f.status, { "aria-label": "Estado", "data-key": "status" }),
      optionsSelect(prioLabels, [""].concat(PRIORITY_ORDER), f.priority, { "aria-label": "Prioridad", "data-key": "priority" }),
      optionsSelect(cityLabels, [""].concat(cities), f.city, { "aria-label": "Ciudad", "data-key": "city" })
    ];
    controls.forEach(function (c) {
      c.addEventListener("change", function () { f[c.getAttribute("data-key")] = c.value; paintMonitor(); });
    });
    var search = el("input", { type: "search", class: "input", placeholder: "Buscar ticket, cliente, correo o mensaje…", value: f.search, "aria-label": "Buscar" });
    search.addEventListener("input", function () { f.search = search.value; paintMonitor(); });
    var holder = el("div");

    // Cuellos de botella: cuántos servicios hay en cada estado y cuánto llevan.
    var stages = el("div", { class: "stages" }, OPEN.map(function (k) {
      var inStage = open.filter(function (r) { return r.status === k; });
      var waits = inStage.map(function (r) { return now - ticketTimes(r).statusSince; });
      return el("button", {
        type: "button",
        class: "stage" + (f.status === k ? " is-active" : ""),
        onclick: function () { f.status = f.status === k ? "abiertos" : k; render(); }
      }, [
        el("span", { class: "stage-name", text: STATUS_LABELS[k] }),
        el("span", { class: "stage-count", text: String(inStage.length) }),
        el("span", { class: "muted small", text: inStage.length ? "máx. " + durationText(Math.max.apply(null, waits)) : "—" }),
        G.ring(share(inStage.length, open.length), null, "", STATUS_LABELS[k] + ": " + inStage.length + " de " + open.length + " abiertos", "etapa/" + k, true)
      ]);
    }));

    function paintMonitor() {
      holder.innerHTML = "";
      var term = f.search.toLowerCase();
      var rows = state.rows.filter(function (r) {
        if (f.tech === "sin" ? r.assigned_to : f.tech && r.assigned_to !== f.tech) return false;
        if (f.status === "abiertos" ? OPEN.indexOf(r.status) === -1 : f.status && r.status !== f.status) return false;
        if (f.priority && r.priority !== f.priority) return false;
        if (f.city && r.city !== f.city) return false;
        if (term && [ticketCode(r), r.first_name, r.last_name, r.email, r.phone, r.city, r.message].join(" ").toLowerCase().indexOf(term) === -1) return false;
        return true;
      }).sort(byUrgency);
      holder.appendChild(el("p", { class: "muted small", text: rows.length + (rows.length === 1 ? " servicio" : " servicios") }));
      holder.appendChild(ticketTable(rows, { showTech: true, actions: true }));
    }

    app.appendChild(el("section", { class: "card" }, [
      el("h2", { text: "Monitor de servicios" }),
      el("p", { class: "muted small", text: "Toca una etapa para ver solo esos servicios. «máx.» es lo que lleva el más demorado en esa etapa: ahí se ven los cuellos de botella." }),
      stages,
      el("div", { class: "filters" }, controls.concat([search])),
      holder
    ]));
    paintMonitor();
  }

  /* ============================================================ detalle del servicio */
  function openDrawer(id) {
    state.openId = id;
    paintDrawer();
  }

  function closeDrawer() {
    state.openId = null;
    if (drawer) drawer.close();
  }

  function paintDrawer() {
    var row = state.rows.filter(function (r) { return r.id === state.openId; })[0];
    if (!row) {
      closeDrawer();
      return;
    }
    if (!drawer) {
      drawer = el("dialog", { class: "drawer", "aria-labelledby": "drawer-title" });
      drawer.addEventListener("click", function (event) { if (event.target === drawer) closeDrawer(); });
      drawer.addEventListener("close", function () { state.openId = null; });
      document.body.appendChild(drawer);
    }
    drawer.innerHTML = "";
    var times = ticketTimes(row);
    var digits = digitsOf(row.phone);
    var place = [row.address, row.neighborhood, row.city].filter(Boolean).join(", ");
    var mine = row.assigned_to === state.user.id;

    // El tipo de falla lo indica el cliente y solo él lo cambia (desde «Mis solicitudes»);
    // aquí solo se muestra (decisión del usuario, 28/11/2026).
    // Mismo recuadro de antes, pero bloqueado: el técnico ve la falla y no la cambia.
    var fault = optionsSelect(FAULT_LABELS, FAULT_ORDER, row.fault_type, { "aria-label": "Tipo de falla (lo indica el cliente)", disabled: true, title: "Lo indica el cliente; solo él lo puede cambiar" });

    // Observaciones que el cliente agregó después de enviar la solicitud.
    var notes = (row.support_client_notes || []).slice().sort(function (a, b) { return ms(a.created_at) - ms(b.created_at); });

    // Línea de tiempo: estados + pausas.
    var events = (row.support_status_history || []).map(function (h) {
      return { at: ms(h.changed_at), text: STATUS_LABELS[h.to_status] || h.to_status, who: h.changed_by ? staffName(h.changed_by) : h.to_status === "cerrado" ? "Sistema (24 h)" : "" };
    }).concat((row.support_pauses || []).map(function (p) {
      return { at: ms(p.started_at), text: "⏸ Pausa: " + p.reason + (p.ended_at ? " (" + durationText(ms(p.ended_at) - ms(p.started_at)) + ")" : " (en curso)"), who: "" };
    })).sort(function (a, b) { return a.at - b.at; });

    var replyBox = el("textarea", { class: "input", rows: "3", placeholder: "Escribe una respuesta para el cliente. Le llega por correo y la ve en «Mis solicitudes».", "aria-label": "Respuesta para el cliente" });
    var replyButton = el("button", { type: "button", class: "btn primary", text: "Enviar respuesta" });
    replyButton.addEventListener("click", function () {
      var text = replyBox.value.trim();
      if (!text) { replyBox.focus(); return; }
      replyButton.disabled = true;
      client.from("support_replies").insert({ request_id: row.id, message: text }).select("id").single().then(function (result) {
        if (result.error) throw result.error;
        return client.functions.invoke("notify-client", { body: { reply_id: result.data.id } }).then(function (sent) {
          refresh(sent.data && sent.data.sent ? "Respuesta enviada al cliente por correo." : "Respuesta guardada. El correo de aviso no se pudo enviar.");
        });
      }).catch(function (error) {
        replyButton.disabled = false;
        toast(errorText(error), "error");
      });
    });

    var adminTools = null;
    if (isAdmin()) {
      var techLabels = { "": "Sin técnico" };
      var techOrder = [""];
      state.staff.forEach(function (m) {
        techLabels[m.user_id] = m.display_name + ((m.cities || []).length ? " · " + m.cities.join(", ") : "") + (m.available ? "" : " (no disponible)");
        techOrder.push(m.user_id);
      });
      var assign = optionsSelect(techLabels, techOrder, row.assigned_to || "", { "aria-label": "Técnico asignado" });
      assign.addEventListener("change", function () {
        if (assign.value) runAction(row, "asignar", null, assign.value);
        else runAction(row, "desasignar");
      });
      var prio = optionsSelect(PRIORITY_LABELS, PRIORITY_ORDER, row.priority, { "aria-label": "Prioridad" });
      prio.addEventListener("change", function () {
        client.from("support_requests").update({ priority: prio.value }).eq("id", row.id).then(function (result) {
          if (result.error) toast(errorText(result.error), "error");
          else refresh("Prioridad actualizada: el tiempo objetivo se recalculó.");
        });
      });
      var rejected = state.rejections.filter(function (x) { return x.request_id === row.id; });
      adminTools = el("section", { class: "drawer-block admin-tools" }, [
        el("h3", { text: "Administrador" }),
        el("div", { class: "field-grid" }, [
          el("label", { text: "Técnico" }), assign,
          el("label", { text: "Prioridad" }), prio
        ]),
        rejected.length ? el("p", { class: "muted small", text: "Rechazado por: " + rejected.map(function (x) { return staffName(x.user_id) + (x.reason ? " (" + x.reason + ")" : ""); }).join("; ") }) : null,
        el("div", { class: "row-actions" }, [
          row.status === "solucionado" ? el("button", { type: "button", class: "btn ghost", text: "Cerrar ya", onclick: function () { runAction(row, "cerrar"); } }) : null,
          DONE.indexOf(row.status) !== -1 ? el("button", { type: "button", class: "btn ghost", text: "Reabrir", onclick: function () { runAction(row, "reabrir"); } }) : null
        ])
      ]);
    }

    var box = el("div", { class: "drawer-box" }, [
      el("div", { class: "drawer-head" }, [
        el("div", {}, [
          el("p", { class: "muted small", text: "Creado " + formatDate(row.created_at) }),
          el("h2", { id: "drawer-title", text: ticketCode(row) + " · " + (row.first_name + " " + row.last_name).trim() })
        ]),
        el("button", { type: "button", class: "icon-btn", "aria-label": "Cerrar detalle", text: "×", onclick: closeDrawer })
      ]),
      el("div", { class: "drawer-tags" }, [statusPill(row.status), priorityTag(row.priority), el("span", { class: "tag", text: row.assigned_to ? "👤 " + staffName(row.assigned_to) : "Sin técnico" })]),
      clockNode(row, false),
      mine ? el("div", { class: "row-actions big" }, actionButtons(row, false)) : null,
      row.status === "solucionado" ? el("p", { class: "muted small", text: "Se cerrará automáticamente 24 horas después de solucionado." }) : null,
      el("section", { class: "drawer-block" }, [
        el("h3", { text: "Cliente" }),
        el("p", {}, [el("a", { href: "mailto:" + row.email, text: row.email })]),
        row.phone ? el("p", {}, [
          el("a", { href: "tel:+" + digits, text: row.phone }), " · ",
          el("a", { href: "https://wa.me/" + digits, target: "_blank", rel: "noopener", text: "WhatsApp" })
        ]) : null,
        el("p", {}, [
          el("span", { text: "📍 " + place + " " }),
          el("a", { href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(place + ", Colombia"), target: "_blank", rel: "noopener", text: "Ver en el mapa" })
        ])
      ]),
      el("section", { class: "drawer-block" }, [
        el("h3", { text: "Solicitud" }),
        el("p", { class: "message", text: row.message }),
        el("div", { class: "field-grid" }, [el("label", { text: "Tipo de falla" }), fault]),
        el("p", { class: "muted small", text: "🔒 El tipo de falla lo indica el cliente; solo él lo puede cambiar." })
      ]),
      notes.length ? el("section", { class: "drawer-block" }, [
        el("h3", { text: "Observaciones del cliente (" + notes.length + ")" }),
        el("div", { class: "replies" }, notes.map(function (note) {
          return el("div", { class: "reply is-client" }, [
            el("p", { class: "muted small", text: formatDate(note.created_at) }),
            el("p", { class: "message", text: note.message })
          ]);
        }))
      ]) : null,
      (function () {
        var rating = state.ratings && state.ratings[row.id];
        if (!rating) return DONE.indexOf(row.status) !== -1 ? el("section", { class: "drawer-block" }, [el("h3", { text: "Calificación del cliente" }), el("p", { class: "muted small", text: "El cliente aún no ha calificado este servicio." })]) : null;
        return el("section", { class: "drawer-block" }, [
          el("h3", { text: "Calificación del cliente" }),
          el("p", { class: "rating-line" }, [el("span", { class: "muted", text: "Técnico: " }), el("span", { class: "rating-stars", text: starsText(rating.tech_score) }), el("span", { text: " " + rating.tech_score + " de 5" })]),
          el("p", { class: "rating-line" }, [el("span", { class: "muted", text: "Servicio: " }), el("span", { class: "rating-stars", text: starsText(rating.service_score) }), el("span", { text: " " + rating.service_score + " de 5" })]),
          rating.comment ? el("p", { class: "message", text: "«" + rating.comment + "»" }) : null
        ]);
      })(),
      el("section", { class: "drawer-block" }, [
        el("h3", { text: "Tiempos" }),
        el("p", { class: "small", text: "Aceptado: " + (times.accepted ? durationText(times.accepted - times.created) + " después de llegar" + (times.responseMet ? " ✓" : " ✕") : "pendiente") }),
        el("p", { class: "small", text: "Tiempo en sitio: " + durationText(times.onSiteMs) }),
        times.resolved ? el("p", { class: "small", text: "Solucionado en " + durationText(times.workMs) + " (sin pausas) " + (times.resolutionMet ? "✓ a tiempo" : "✕ fuera de tiempo") }) : null
      ]),
      (function () {
        // Avisos por correo que recibió el técnico (asignado, en espera, por vencer, vencido).
        var list = (state.alerts && state.alerts[row.id]) || [];
        if (!list.length) return null;
        return el("section", { class: "drawer-block" }, [
          el("h3", { text: "Avisos al técnico" }),
          el("ol", { class: "timeline" }, list.map(function (a) {
            return el("li", {}, [
              el("span", { class: "muted small", text: formatShort(a.sent_at) }),
              el("span", { text: (ALERT_LABELS[a.kind] || a.kind) + " · " + staffName(a.user_id) + (a.sent === true ? " · correo enviado" : a.sent === false ? " · no se pudo enviar" : " · incluido en otro aviso") })
            ]);
          }))
        ]);
      })(),
      el("section", { class: "drawer-block" }, [
        el("h3", { text: "Historial" }),
        el("ol", { class: "timeline" }, events.map(function (e) {
          return el("li", {}, [el("span", { class: "muted small", text: formatShort(e.at) }), el("span", { text: e.text + (e.who ? " · " + e.who : "") })]);
        }))
      ]),
      el("section", { class: "drawer-block" }, [
        el("h3", { text: "Respuestas al cliente" }),
        (row.support_replies || []).length ? el("div", { class: "replies" }, row.support_replies.map(function (r) {
          return el("div", { class: "reply" }, [
            el("p", { class: "muted small", text: staffName(r.author_id) + " · " + formatShort(r.created_at) + (r.email_sent ? " · correo enviado" : " · correo no enviado") }),
            el("p", { class: "message", text: r.message })
          ]);
        })) : el("p", { class: "muted small", text: "Aún no hay respuestas." }),
        replyBox,
        el("div", { class: "row-actions" }, [replyButton])
      ]),
      adminTools
    ]);
    drawer.appendChild(box);
    if (!drawer.open) drawer.showModal();
  }

  /* ============================================================ vista: Resultados del mes */
  function monthStats(key) {
    var start = startOfMonth(key);
    var parts = key.split("-");
    var end = new Date(+parts[0], +parts[1], 1).getTime();
    var rows = state.rows.filter(function (r) { var t = ms(r.created_at); return t >= start && t < end; });
    var days = Math.round((end - start) / 86400000);
    var byDay = [];
    for (var d = 0; d < days; d++) byDay.push(0);
    rows.forEach(function (r) { byDay[new Date(ms(r.created_at)).getDate() - 1]++; });
    var s = summarize(rows);
    var accepted = rows.map(ticketTimes).filter(function (t) { return t.accepted !== null; });
    s.rows = rows;
    s.byDay = byDay;
    s.avgAccept = average(accepted.map(function (t) { return t.accepted - t.created; }));
    s.acceptPct = percent(accepted.filter(function (t) { return t.responseMet; }).length, accepted.length);
    s.count = function (field, key2) { return rows.filter(function (r) { return r[field] === key2; }).length; };
    return s;
  }

  function barList(title, items, format) {
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    return el("section", { class: "card chart" }, [
      el("h2", { text: title }),
      el("div", { class: "bars" }, items.map(function (item) {
        var shown = format ? format(item) : String(item.value);
        return el("div", { class: "bar-row", title: item.label + ": " + shown }, [
          el("span", { class: "bar-name", text: item.label }),
          el("span", { class: "bar-track" }, [el("span", { class: "bar-fill", style: "width:" + (item.value / max) * 100 + "%;background:" + (item.color || "#1E9BFF") })]),
          el("span", { class: "bar-value", text: shown })
        ]);
      }))
    ]);
  }

  function dayColumns(counts, key) {
    var max = Math.max.apply(null, counts.concat([1]));
    var parts = key.split("-");
    return el("section", { class: "card chart wide" }, [
      el("h2", { text: "Servicios por día" }),
      el("div", { class: "columns", role: "img", "aria-label": "Servicios por día: " + counts.reduce(function (a, b) { return a + b; }, 0) + " en total" }, counts.map(function (count, i) {
        var label = new Date(+parts[0], +parts[1] - 1, i + 1).toLocaleDateString("es-CO", { weekday: "short", day: "numeric" });
        return el("span", { class: "col", title: label + ": " + count + (count === 1 ? " servicio" : " servicios") }, [
          el("span", { class: "col-fill", style: "height:" + (count ? Math.max(4, (count / max) * 100) : 0) + "%" })
        ]);
      })),
      el("div", { class: "axis" }, [el("span", { text: "1" }), el("span", { text: String(Math.ceil(counts.length / 2)) }), el("span", { text: String(counts.length) })])
    ]);
  }

  function downloadCsv(key, stats) {
    var header = ["Ticket", "Fecha", "Cliente", "Correo", "Ciudad", "Tipo de falla", "Prioridad", "Técnico", "Estado", "Tiempo para aceptar", "Aceptado a tiempo", "Tiempo en sitio", "Tiempo de solución (sin pausas)", "Solucionado a tiempo"];
    var lines = [header].concat(stats.rows.map(function (r) {
      var t = ticketTimes(r);
      return [
        ticketCode(r), formatDate(r.created_at), (r.first_name + " " + r.last_name).trim(), r.email, r.city,
        FAULT_LABELS[r.fault_type], PRIORITY_LABELS[r.priority], r.assigned_to ? staffName(r.assigned_to) : "Sin técnico", STATUS_LABELS[r.status],
        t.accepted ? durationText(t.accepted - t.created) : "Pendiente", t.responseMet == null ? "—" : t.responseMet ? "Sí" : "No",
        durationText(t.onSiteMs), t.workMs == null ? "Pendiente" : durationText(t.workMs), t.resolutionMet == null ? "—" : t.resolutionMet ? "Sí" : "No"
      ];
    }));
    var csv = "﻿" + lines.map(function (line) {
      return line.map(function (cell) { return '"' + String(cell == null ? "" : cell).replace(/"/g, '""') + '"'; }).join(";");
    }).join("\r\n");
    var link = el("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })), download: "informe-servicios-" + key + ".csv" });
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function deltaText(current, previous, prevKey, suffix, neutral) {
    if (current == null || previous == null) return "Sin datos del mes anterior";
    var diff = current - previous;
    var name = monthName(prevKey).split(" ")[0];
    if (Math.abs(diff) < 0.5) return "Igual que " + name;
    return (diff > 0 ? "▲ " : "▼ ") + Math.abs(Math.round(diff)) + (suffix || "") + " vs. " + name + (neutral ? "" : diff > 0 ? " (mejor)" : " (peor)");
  }

  function renderResults() {
    if (!state.month) state.month = monthKey(new Date());
    var key = state.month;
    var parts = key.split("-");
    var prevKey = monthKey(new Date(+parts[0], +parts[1] - 2, 1));
    var s = monthStats(key);
    var p = monthStats(prevKey);

    var monthInput = el("input", { type: "month", class: "input month", value: key, max: monthKey(new Date()), "aria-label": "Mes" });
    monthInput.addEventListener("change", function () { if (monthInput.value) { state.month = monthInput.value; render(); } });
    app.appendChild(el("section", { class: "page-head" }, [
      el("div", {}, [el("h1", { text: "Resultados de " + monthName(key) }), el("p", { class: "muted", text: "Servicios que llegaron en el mes elegido, comparados con el mes anterior." })]),
      el("div", { class: "row-actions" }, [monthInput, el("button", { type: "button", class: "btn ghost", text: "Descargar informe (Excel)", onclick: function () { downloadCsv(key, s); } })])
    ]));
    app.appendChild(el("div", { class: "kpis" }, [
      G.ringTile({ key: "res/servicios", label: "Servicios", ratio: share(s.total, Math.max(s.total, p.total)), value: String(s.total), note: "mes anterior: " + p.total, detail: deltaText(s.total, p.total, prevKey, "", true) }),
      G.ringTile({ key: "res/solucionados", label: "Solucionados", percent: s.effectiveness, detail: s.solved + " de " + s.total + " servicios" }),
      G.ringTile({ key: "res/aceptados", label: "Aceptados a tiempo", percent: s.acceptPct, detail: deltaText(s.acceptPct, p.acceptPct, prevKey, " pts") }),
      G.ringTile({ key: "res/atiempo", label: "Solucionados a tiempo", percent: s.compliance, detail: deltaText(s.compliance, p.compliance, prevKey, " pts") }),
      timeTile("Promedio para aceptar", s.avgAccept, "aceptar", p.avgAccept == null ? "Sin datos del mes anterior" : "Mes anterior: " + durationText(p.avgAccept), "res/aceptar"),
      timeTile("Promedio de solución", s.avgResolution, "resolver", p.avgResolution == null ? "Sin datos del mes anterior" : "Mes anterior: " + durationText(p.avgResolution), "res/solucion")
    ]));
    var statusColors = { pendiente: "#C5E8FF", asignado: "#C5E8FF", aceptada: "#58AFDB", en_camino: "#58AFDB", en_sitio: "#1E9BFF", en_proceso: "#1E9BFF", solucionado: "#8BDB8B", cerrado: "#9BA699" };
    app.appendChild(el("div", { class: "charts" }, [
      dayColumns(s.byDay, key),
      barList("Por estado", STATUS_ORDER.map(function (k) { return { label: STATUS_LABELS[k], value: s.count("status", k), color: statusColors[k] }; })),
      barList("Por tipo de falla", FAULT_ORDER.map(function (k) { return { label: FAULT_LABELS[k], value: s.count("fault_type", k), color: "#58AFDB" }; })),
      barList("Por prioridad", PRIORITY_ORDER.map(function (k) { return { label: PRIORITY_LABELS[k], value: s.count("priority", k), color: "#FF6044" }; })),
      barList("Por técnico (solucionados / asignados)", (isAdmin() ? state.staff : [state.me]).map(function (m) {
        var mine = s.rows.filter(function (r) { return r.assigned_to === m.user_id; });
        return { label: m.display_name, value: mine.length, done: mine.filter(function (r) { return DONE.indexOf(r.status) !== -1; }).length };
      }).concat([{ label: "Sin técnico", value: s.rows.filter(function (r) { return !r.assigned_to; }).length, color: "#535D5E" }]), function (i) { return i.done == null ? String(i.value) : i.done + " / " + i.value; })
    ]));
    app.appendChild(slaSettings());
  }

  function slaSettings() {
    var rows = PRIORITY_ORDER.map(function (key) {
      var policy = state.policies[key] || { response_minutes: 60, resolution_minutes: 240 };
      return {
        key: key,
        response: el("input", { type: "number", min: "0.25", step: "0.25", class: "input narrow", value: String(policy.response_minutes / 60), "aria-label": "Horas para aceptar, prioridad " + PRIORITY_LABELS[key], disabled: !isAdmin() }),
        resolution: el("input", { type: "number", min: "0.25", step: "0.25", class: "input narrow", value: String(policy.resolution_minutes / 60), "aria-label": "Horas para resolver, prioridad " + PRIORITY_LABELS[key], disabled: !isAdmin() })
      };
    });
    var form = el("form", { class: "card wide" }, [
      el("h2", { text: "Tiempos objetivo por prioridad (en horas)" }),
      el("p", { class: "muted small", text: "Se cuentan desde que llega la solicitud. «Aceptar» termina cuando el técnico acepta; «Resolver», cuando marca Solucionado. Las pausas no cuentan." }),
      el("table", { class: "simple" }, [
        el("thead", {}, [el("tr", {}, [el("th", { text: "Prioridad" }), el("th", { text: "Aceptar en" }), el("th", { text: "Resolver en" })])]),
        el("tbody", {}, rows.map(function (r) {
          return el("tr", {}, [el("td", {}, [priorityTag(r.key)]), el("td", {}, [r.response]), el("td", {}, [r.resolution])]);
        }))
      ]),
      isAdmin() ? el("button", { type: "submit", class: "btn primary", text: "Guardar tiempos" }) : el("p", { class: "muted small", text: "Solo un administrador puede cambiar estos tiempos." })
    ]);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (rows.some(function (r) { return !(+r.response.value > 0) || !(+r.resolution.value > 0) || +r.resolution.value < +r.response.value; })) {
        toast("Revisa los valores: deben ser mayores que cero y «Resolver» no puede ser menor que «Aceptar».", "error");
        return;
      }
      Promise.all(rows.map(function (r) {
        return client.from("support_sla_policies").update({
          response_minutes: Math.round(+r.response.value * 60),
          resolution_minutes: Math.round(+r.resolution.value * 60)
        }).eq("priority", r.key).then(function (result) { if (result.error) throw result.error; });
      })).then(function () { refresh("Tiempos objetivo actualizados."); }).catch(function (error) { toast(errorText(error), "error"); });
    });
    return form;
  }

  /* ============================================================ vista: Candidatos */
  function renderCandidates() {
    var f = state.candidates;
    app.appendChild(el("section", { class: "page-head" }, [
      el("div", {}, [el("h1", { text: "Candidatos" }), el("p", { class: "muted", text: "Postulaciones de «Trabaja con nosotros». Revisa la hoja de vida, escríbeles y, si te convencen, agrégalos como técnicos de su ciudad." })])
    ]));
    var filters = el("div", { class: "toolbar" });
    var search = el("input", { type: "search", class: "input", placeholder: "Buscar por nombre, ciudad, especialidad o correo…", value: f.search, "aria-label": "Buscar candidatos" });
    var list = el("div", { class: "cards" }, [el("p", { class: "muted", text: "Cargando…" })]);
    app.appendChild(filters);
    app.appendChild(search);
    app.appendChild(list);
    var rows = [];

    function matches(r, k) {
      if (k === "todas") return true;
      if (k === "abiertas") return ["nuevo", "revision", "entrevista"].indexOf(r.status) !== -1;
      return r.status === k;
    }

    function paint() {
      filters.innerHTML = "";
      [["abiertas", "Por revisar"], ["todas", "Todos"]].concat(Object.keys(APPLICATION_LABELS).map(function (k) { return [k, APPLICATION_LABELS[k]]; })).forEach(function (pair) {
        filters.appendChild(el("button", {
          type: "button",
          class: "chip" + (f.filter === pair[0] ? " is-active" : ""),
          "aria-pressed": f.filter === pair[0] ? "true" : "false",
          text: pair[1] + " (" + rows.filter(function (r) { return matches(r, pair[0]); }).length + ")",
          onclick: function () { f.filter = pair[0]; paint(); }
        }));
      });
      list.innerHTML = "";
      var term = f.search.toLowerCase();
      var shown = rows.filter(function (r) {
        return matches(r, f.filter) && (!term || [r.first_name, r.last_name, r.email, r.city, r.zones, (r.specialties || []).join(" ")].join(" ").toLowerCase().indexOf(term) !== -1);
      });
      if (!shown.length) list.appendChild(el("p", { class: "empty", text: "No hay candidatos con este filtro." }));
      shown.forEach(function (r) { list.appendChild(candidateCard(r)); });
    }

    function candidateCard(r) {
      var digits = digitsOf(r.phone);
      var isStaff = state.staff.some(function (m) { return m.user_id === r.user_id; });
      var statusSel = optionsSelect(APPLICATION_LABELS, Object.keys(APPLICATION_LABELS), r.status, { "aria-label": "Estado de la postulación" });
      var notes = el("textarea", { class: "input", rows: "2", placeholder: "Notas internas (solo las ve el administrador)…", "aria-label": "Notas internas" });
      notes.value = r.admin_notes || "";
      function save(changes, message) {
        return client.from("job_applications").update(changes).eq("id", r.id).then(function (result) {
          if (result.error) toast(errorText(result.error), "error");
          else load(message);
        });
      }
      return el("article", { class: "card candidate" }, [
        el("div", { class: "card-head" }, [
          el("span", { class: "pill app-" + r.status, text: APPLICATION_LABELS[r.status] }),
          el("span", { class: "muted small", text: formatDate(r.created_at) })
        ]),
        el("h3", { text: r.first_name + " " + r.last_name }),
        el("p", { class: "small" }, [
          el("a", { href: "mailto:" + r.email, text: r.email }), " · ",
          el("a", { href: "tel:+" + digits, text: r.phone }), " · ",
          el("a", { href: "https://wa.me/" + digits, target: "_blank", rel: "noopener", text: "WhatsApp" })
        ]),
        el("p", { class: "small", text: "📍 " + r.city + (r.zones ? " · " + r.zones : "") }),
        el("div", { class: "tags" }, (r.specialties || []).map(function (s) { return el("span", { class: "tag", text: s }); })),
        el("p", { class: "muted small", text: "Experiencia: " + (EXPERIENCE_LABELS[r.experience] || r.experience) + " · Transporte: " + (TRANSPORT_LABELS[r.transport] || r.transport) + " · Herramientas propias: " + (r.own_tools ? "sí" : "no") }),
        el("p", { class: "muted small", text: "Disponibilidad: " + (r.availability || []).join(", ") }),
        r.about ? el("p", { class: "message", text: r.about }) : null,
        notes,
        el("div", { class: "row-actions" }, [
          statusSel,
          el("button", { type: "button", class: "btn ghost small", text: "Guardar", onclick: function () { save({ status: statusSel.value, admin_notes: notes.value.trim() || null }, "Candidato actualizado."); } }),
          el("button", {
            type: "button",
            class: "btn ghost small",
            text: "📄 Hoja de vida",
            disabled: !r.cv_path,
            onclick: function () {
              var win = window.open("", "_blank"); // se abre antes para que el navegador no la bloquee
              client.storage.from(CV_BUCKET).createSignedUrl(r.cv_path, 300).then(function (result) {
                if (result.error || !result.data) {
                  if (win) win.close();
                  toast("No se pudo abrir la hoja de vida.", "error");
                  return;
                }
                if (win) win.location = result.data.signedUrl;
                else location.href = result.data.signedUrl;
              });
            }
          }),
          isStaff ? el("span", { class: "muted small", text: "✓ Ya es del equipo" }) : el("button", {
            type: "button",
            class: "btn primary small",
            text: "Contratar como técnico en " + r.city,
            onclick: function () {
              if (!window.confirm("¿Agregar a " + r.first_name + " " + r.last_name + " como técnico en " + r.city + "? Empezará a recibir servicios de esa ciudad.")) return;
              client.rpc("staff_upsert", { p_email: r.email, p_role: "tecnico" }).then(function (result) {
                if (result.error) throw result.error;
                return client.rpc("staff_update", { p_user_id: r.user_id, p_cities: [r.city], p_available: true });
              }).then(function (result) {
                if (result && result.error) throw result.error;
                return save({ status: "contratado" }, r.first_name + " ya es técnico del equipo en " + r.city + ".");
              }).catch(function (error) { toast(errorText(error), "error"); });
            }
          })
        ])
      ]);
    }

    function load(message) {
      return client.from("job_applications").select("*").order("created_at", { ascending: false }).then(function (result) {
        if (result.error) {
          list.innerHTML = "";
          list.appendChild(el("p", { class: "empty", text: errorText(result.error) }));
          return;
        }
        rows = result.data;
        if (message) {
          loadData().then(function () { paint(); toast(message, "ok"); });
          return;
        }
        paint();
      });
    }

    search.addEventListener("input", function () { f.search = search.value; paint(); });
    load();
  }

  /* ============================================================ vista: Equipo */
  function renderTeam() {
    app.appendChild(el("section", { class: "page-head" }, [
      el("div", {}, [el("h1", { text: "Equipo" }), el("p", { class: "muted", text: "Técnicos aliados y administradores. Cada técnico recibe automáticamente los servicios de sus ciudades (al que tenga menos servicios abiertos). Para agregar a alguien, debe tener cuenta verificada en el sitio." })])
    ]));
    var datalist = el("datalist", { id: "panel-cities" }, (window.InfinityCities || CITY_SUGGESTIONS).map(function (c) { return el("option", { value: c }); }));
    var email = el("input", { type: "email", class: "input", placeholder: "Correo de la cuenta", "aria-label": "Correo de la persona", required: true });
    var role = optionsSelect({ tecnico: "Técnico", admin: "Administrador" }, ["tecnico", "admin"], "tecnico", { "aria-label": "Rol" });
    var city = el("input", { type: "text", class: "input", placeholder: "Ciudad (ej. Medellín)", list: "panel-cities", "aria-label": "Ciudad que atiende" });
    var add = el("form", { class: "card wide" }, [
      el("h2", { text: "Agregar a una persona" }),
      datalist,
      el("div", { class: "filters" }, [email, role, city, el("button", { type: "submit", class: "btn primary", text: "Agregar" })])
    ]);
    add.addEventListener("submit", function (event) {
      event.preventDefault();
      client.rpc("staff_upsert", { p_email: email.value, p_role: role.value }).then(function (result) {
        if (result.error) throw result.error;
        return city.value.trim()
          ? client.rpc("staff_update", { p_user_id: result.data.user_id, p_cities: [city.value.trim()], p_available: true }).then(function (r2) { if (r2.error) throw r2.error; return result.data; })
          : result.data;
      }).then(function (member) {
        refresh(member.display_name + " ahora es " + (member.role === "admin" ? "administrador." : "técnico."));
      }).catch(function (error) { toast(errorText(error), "error"); });
    });
    app.appendChild(add);

    app.appendChild(el("section", { class: "card wide" }, [
      el("h2", { text: "Equipo actual (" + state.staff.length + ")" }),
      el("div", { class: "team" }, state.staff.map(function (m) {
        var me = m.user_id === state.user.id;
        var cities = el("input", { type: "text", class: "input", value: (m.cities || []).join(", "), list: "panel-cities", placeholder: "Ciudades separadas por coma", "aria-label": "Ciudades de " + m.display_name });
        var avail = el("input", { type: "checkbox", checked: m.available, "aria-label": "Disponible" });
        var open = state.rows.filter(function (r) { return r.assigned_to === m.user_id && OPEN.indexOf(r.status) !== -1; }).length;
        return el("div", { class: "member" }, [
          el("div", { class: "member-main" }, [
            el("span", { class: "tag " + (m.role === "admin" ? "priority-alta" : "priority-media"), text: m.role === "admin" ? "Administrador" : "Técnico" }),
            el("strong", { text: m.display_name + (me ? " (tú)" : "") }),
            el("span", { class: "muted small", text: m.email + " · " + open + (open === 1 ? " servicio abierto" : " servicios abiertos") })
          ]),
          el("div", { class: "member-edit" }, [
            cities,
            el("label", { class: "check" }, [avail, el("span", { text: "Disponible" })]),
            el("button", {
              type: "button",
              class: "btn ghost small",
              text: "Guardar",
              onclick: function () {
                client.rpc("staff_update", { p_user_id: m.user_id, p_cities: cities.value.split(",").map(function (c) { return c.trim(); }).filter(Boolean), p_available: avail.checked }).then(function (result) {
                  if (result.error) toast(errorText(result.error), "error");
                  else refresh("Datos de " + m.display_name + " guardados.");
                });
              }
            }),
            me ? null : el("button", {
              type: "button",
              class: "btn ghost small",
              text: m.role === "admin" ? "Cambiar a técnico" : "Hacer administrador",
              onclick: function () {
                client.rpc("staff_upsert", { p_email: m.email, p_role: m.role === "admin" ? "tecnico" : "admin" }).then(function (result) {
                  if (result.error) toast(errorText(result.error), "error");
                  else refresh("Rol actualizado.");
                });
              }
            }),
            me ? null : el("button", {
              type: "button",
              class: "btn danger small",
              text: "Quitar",
              onclick: function () {
                if (!window.confirm("¿Quitar a " + m.display_name + " del equipo? Ya no podrá entrar al Panel Técnico. Sus servicios abiertos quedarán asignados hasta que los reasignes.")) return;
                client.rpc("staff_remove", { p_user_id: m.user_id }).then(function (result) {
                  if (result.error) toast(errorText(result.error), "error");
                  else refresh(m.display_name + " ya no es parte del equipo.");
                });
              }
            })
          ])
        ]);
      }))
    ]));
  }

  var CITY_SUGGESTIONS = [
    "Bogotá D.C.", "Medellín", "Cali", "Barranquilla", "Cartagena", "Cúcuta", "Bucaramanga", "Pereira", "Santa Marta",
    "Ibagué", "Manizales", "Villavicencio", "Pasto", "Montería", "Neiva", "Armenia", "Valledupar", "Sincelejo", "Popayán",
    "Tunja", "Soacha", "Bello", "Itagüí", "Envigado", "Soledad", "Palmira", "Floridablanca", "Dosquebradas", "Chía"
  ];

  /* ============================================================ navegación */
  function viewList() {
    var list = [["mis-servicios", "Mis servicios"]];
    if (isAdmin()) list.push(["supervision", "Supervisión"], ["resultados", "Resultados del mes"], ["candidatos", "Candidatos"], ["equipo", "Equipo"]);
    else list.push(["resultados", "Mis resultados"]);
    return list;
  }

  function paintNav() {
    viewsNav.innerHTML = "";
    viewsNav.hidden = false;
    viewList().forEach(function (v) {
      var mineCount = v[0] === "mis-servicios"
        ? state.rows.filter(function (r) { return r.assigned_to === state.user.id && OPEN.indexOf(r.status) !== -1; }).length
        : v[0] === "supervision" ? state.rows.filter(function (r) { return r.status === "pendiente"; }).length : 0;
      viewsNav.appendChild(el("a", {
        href: "#" + v[0],
        class: "view-link" + (state.view === v[0] ? " is-active" : ""),
        "aria-current": state.view === v[0] ? "page" : null
      }, [v[1], mineCount ? el("span", { class: "badge", text: String(mineCount) }) : null]));
    });
  }

  function render() {
    var allowed = viewList().map(function (v) { return v[0]; });
    if (allowed.indexOf(state.view) === -1) state.view = isAdmin() ? "supervision" : "mis-servicios";
    paintNav();
    var scroll = window.scrollY;
    app.innerHTML = "";
    var zoom = state.zoom ? zoomConfig(state.zoom) : null;
    if (zoom && (zoom.admin && !isAdmin())) zoom = null;
    if (zoom && allowed.indexOf(zoom.parent) !== -1) renderZoom(zoom);
    else if (state.view === "mis-servicios") renderMine();
    else if (state.view === "supervision") renderSupervision();
    else if (state.view === "resultados") renderResults();
    else if (state.view === "candidatos") renderCandidates();
    else if (state.view === "equipo") renderTeam();
    window.scrollTo(0, scroll);
    if (state.openId) paintDrawer();
  }

  // Lee la dirección: «#supervision» abre una pestaña y «#detalle/sup-abiertos», el
  // detalle de un indicador (su pestaña queda marcada).
  function readHash() {
    var hash = location.hash.replace("#", "");
    if (hash.indexOf("detalle/") === 0) {
      state.zoom = hash.slice(8);
      var conf = zoomConfig(state.zoom);
      if (conf) state.view = conf.parent;
    } else {
      state.zoom = null;
      if (hash) state.view = hash;
    }
  }

  window.addEventListener("hashchange", function () {
    readHash();
    window.scrollTo(0, 0);
    if (state.me) render();
  });

  /* ============================================================ acceso */
  function gate(title, text, actions) {
    viewsNav.hidden = true;
    app.innerHTML = "";
    app.appendChild(el("section", { class: "gate" }, [el("h1", { text: title }), el("p", { class: "muted", text: text }), el("div", { class: "row-actions" }, actions)]));
  }

  function paintUser() {
    userBox.hidden = false;
    userBox.innerHTML = "";
    userBox.appendChild(el("span", { class: "user-name" }, [
      el("strong", { text: state.me.display_name }),
      el("span", { class: "muted small", text: state.me.role === "admin" ? "Administrador" : "Técnico" })
    ]));
    userBox.appendChild(el("a", { class: "btn ghost small", href: "index.html", text: "Volver al sitio" }));
    userBox.appendChild(el("button", {
      type: "button",
      class: "btn ghost small",
      text: "Cerrar sesión",
      onclick: function () { client.auth.signOut().then(function () { location.href = "index.html"; }); }
    }));
  }

  function start() {
    if (!window.supabase || !window.supabase.createClient) {
      gate("No se pudo cargar el panel", "Revisa tu conexión a internet y recarga la página.", []);
      return;
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: "implicit" }
    });
    client.auth.getSession().then(function (result) {
      var session = result.data.session;
      if (!session) {
        gate("Panel Técnico", "Inicia sesión con tu cuenta del equipo para entrar.", [
          el("a", { class: "btn primary", href: "index.html?entrar=panel", text: "Iniciar sesión" }),
          el("a", { class: "btn ghost", href: "index.html", text: "Volver al sitio" })
        ]);
        return;
      }
      state.user = session.user;
      return client.from("staff").select("user_id, role, display_name, email, cities, available, created_at").eq("user_id", state.user.id).maybeSingle().then(function (me) {
        if (!me.data) {
          gate("Acceso solo para el equipo", "Tu cuenta no tiene acceso al Panel Técnico. Si eres técnico de Infinity Systems, pídele al administrador que te agregue al equipo.", [
            el("a", { class: "btn primary", href: "index.html", text: "Volver al sitio" })
          ]);
          return;
        }
        state.me = me.data;
        state.view = isAdmin() ? "supervision" : "mis-servicios";
        paintUser();
        return loadData().then(function () {
          readHash();
          render();
          subscribeLive();
          // Al volver a esta pestaña se actualiza enseguida.
          document.addEventListener("visibilitychange", function () {
            if (document.visibilityState === "visible") liveRefresh();
          });
          clockTimer = setInterval(tick, 1000);
          refreshTimer = setInterval(function () {
            // No se recarga mientras escriben (para no perder el texto).
            var active = document.activeElement;
            if (active && /^(TEXTAREA|INPUT|SELECT)$/.test(active.tagName)) return;
            if (modal && modal.open) return;
            refresh();
          }, REFRESH_MS);
        });
      });
    }).catch(function (error) {
      gate("No se pudo cargar el panel", errorText(error), [el("a", { class: "btn primary", href: "panel.html", text: "Reintentar" })]);
    });

    client.auth.onAuthStateChange(function (event) {
      if (event === "SIGNED_OUT") location.href = "index.html";
    });
  }

  // Si el navegador muestra la página desde su memoria (flecha «atrás» después de cerrar
  // sesión), se recarga para volver a comprobar la sesión y no dejar datos a la vista.
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) location.reload();
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
