/* Infinity Systems: reloj del tiempo objetivo, compartido por dos páginas:
   - panel.html (Panel Técnico, public/js/panel.js), para técnicos y administradores;
   - mis-solicitudes.html (panel del cliente, public/js/cliente.js).
   Así las dos calculan el tiempo de la misma forma y dibujan el mismo reloj redondo.

   Cálculo: el tiempo cuenta desde que llega la solicitud. Mientras espera técnico
   (pendiente / asignado) corre el tiempo para «aceptar»; desde que el técnico acepta y
   hasta que la marca solucionada, el tiempo para «resolver». Las pausas no cuentan.
   Los minutos de cada prioridad vienen de la tabla support_sla_policies.

   Dibujo: un anillo que se llena en el sentido de las agujas del reloj y cambia de
   color poco a poco: verde al comenzar, amarillo al 75 % («En riesgo») y rojo al 100 %
   («Vencido»). Por fuera, una línea delgada marca las zonas. Si se vence, el anillo
   queda rojo tenue y empieza una segunda vuelta roja con el retraso. En pausa se pone
   celeste y punteado. Los estilos están en panel.css (sección «reloj»). */
(function () {
  "use strict";

  var RISK_RATIO = 0.75; // desde el 75 % del tiempo objetivo: «En riesgo»
  var WAITING = ["pendiente", "asignado"]; // corre el tiempo para aceptar
  var WORKING = ["aceptada", "en_camino", "en_sitio", "en_proceso"]; // corre el tiempo para resolver
  var DONE = ["solucionado", "cerrado"];
  var DEFAULT_POLICY = { response_minutes: 480, resolution_minutes: 4320 }; // media: 8 h / 72 h
  var SVG_NS = "http://www.w3.org/2000/svg";
  var COLORS = { ok: [139, 219, 139], risk: [245, 196, 81], late: [255, 77, 106], paused: [197, 232, 255] };

  function ms(value) {
    return value ? new Date(value).getTime() : null;
  }

  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }

  // Milisegundos en pausa entre «from» y «to».
  function pausedWithin(pauses, from, to) {
    return (pauses || []).reduce(function (sum, p) {
      var a = Math.max(ms(p.started_at), from);
      var b = Math.min(p.ended_at ? ms(p.ended_at) : Date.now(), to);
      return sum + Math.max(0, b - a);
    }, 0);
  }

  // Tiempos de una solicitud. «policies» = { media: {response_minutes, resolution_minutes}, … }.
  function times(row, policies) {
    policies = policies || {};
    var policy = policies[row.priority] || policies.media || DEFAULT_POLICY;
    var created = ms(row.created_at);
    var history = (row.support_status_history || []).slice().sort(function (a, b) { return ms(a.changed_at) - ms(b.changed_at); });
    var pauses = row.support_pauses || [];
    var accepted = null;
    var onSite = null;
    history.forEach(function (h) {
      if (accepted === null && WAITING.indexOf(h.to_status) === -1) accepted = ms(h.changed_at);
      if (onSite === null && h.to_status === "en_sitio") onSite = ms(h.changed_at);
    });
    var resolved = null;
    if (DONE.indexOf(row.status) !== -1) {
      for (var i = history.length - 1; i >= 0; i--) {
        if (DONE.indexOf(history[i].to_status) === -1) break;
        resolved = ms(history[i].changed_at);
      }
      if (resolved === null) resolved = ms(row.updated_at);
    }
    var responseTotal = policy.response_minutes * 60000;
    var resolutionTotal = policy.resolution_minutes * 60000;
    var last = history[history.length - 1];
    var end = resolved || Date.now();
    return {
      created: created,
      accepted: accepted,
      resolved: resolved,
      statusSince: last ? ms(last.changed_at) : created,
      pauses: pauses,
      responseTotal: responseTotal,
      resolutionTotal: resolutionTotal,
      responseMet: accepted === null ? null : accepted - created <= responseTotal,
      resolutionMet: resolved === null ? null : resolved - created - pausedWithin(pauses, created, resolved) <= resolutionTotal,
      onSiteMs: onSite === null ? null : end - onSite - pausedWithin(pauses, onSite, end),
      workMs: resolved === null ? null : resolved - created - pausedWithin(pauses, created, resolved)
    };
  }

  // Reloj que manda: esperando → tiempo para aceptar; en curso → para resolver.
  function target(row, t) {
    if (WAITING.indexOf(row.status) !== -1) return { kind: "Aceptar", total: t.responseTotal };
    if (WORKING.indexOf(row.status) !== -1) return { kind: "Resolver", total: t.resolutionTotal };
    return null;
  }

  // Estado del reloj ahora: nivel (ok, risk, late, paused), proporción usada y tiempo que falta.
  function state(row, t, now) {
    var goal = target(row, t);
    if (!goal) return null;
    var pausedSince = row.paused_at ? ms(row.paused_at) : null;
    var closedPauses = t.pauses.filter(function (p) { return p.ended_at; });
    var effectiveNow = pausedSince || now;
    var elapsed = effectiveNow - t.created - pausedWithin(closedPauses, t.created, effectiveNow);
    var ratio = elapsed / goal.total;
    var level = pausedSince ? "paused" : ratio >= 1 ? "late" : ratio >= RISK_RATIO ? "risk" : "ok";
    return { kind: goal.kind, left: goal.total - elapsed, ratio: ratio, level: level, overdue: ratio >= 1 };
  }

  // «06:24:00» o «1 d 02:10:05».
  function text(milliseconds) {
    var total = Math.floor(Math.abs(milliseconds) / 1000);
    var days = Math.floor(total / 86400);
    return (days ? days + " d " : "") + pad(Math.floor((total % 86400) / 3600)) + ":" + pad(Math.floor((total % 3600) / 60)) + ":" + pad(total % 60);
  }

  function rgb(list) {
    return "rgb(" + list.join(",") + ")";
  }

  function mix(a, b, f) {
    return a.map(function (value, i) { return Math.round(value + (b[i] - value) * f); });
  }

  // Color según el tiempo transcurrido: verde → amarillo (0–75 %) → rojo (75–100 %).
  function color(ratio, level) {
    if (level === "paused") return rgb(COLORS.paused);
    if (ratio >= 1) return rgb(COLORS.late);
    if (ratio <= RISK_RATIO) return rgb(mix(COLORS.ok, COLORS.risk, Math.max(0, ratio) / RISK_RATIO));
    return rgb(mix(COLORS.risk, COLORS.late, (ratio - RISK_RATIO) / (1 - RISK_RATIO)));
  }

  function svg(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    return node;
  }

  // Anillo vacío con «center» (un nodo) en el medio.
  function ring(center) {
    var box = svg("svg", { class: "clock-svg", viewBox: "0 0 100 100", "aria-hidden": "true" });
    var group = svg("g", { transform: "rotate(-90 50 50)" });
    var zone = RISK_RATIO * 100;
    // Zonas por fuera: verde hasta el 75 %, amarilla hasta el 100 %.
    group.appendChild(svg("circle", { class: "clock-zone", cx: 50, cy: 50, r: 47, pathLength: 100, stroke: rgb(COLORS.ok), "stroke-dasharray": zone + " " + (100 - zone) }));
    group.appendChild(svg("circle", { class: "clock-zone", cx: 50, cy: 50, r: 47, pathLength: 100, stroke: rgb(COLORS.risk), "stroke-dasharray": "0 " + zone + " " + (100 - zone) + " 0" }));
    group.appendChild(svg("circle", { class: "clock-track", cx: 50, cy: 50, r: 39, pathLength: 100 }));
    group.appendChild(svg("circle", { class: "clock-arc", cx: 50, cy: 50, r: 39, pathLength: 100, "stroke-dasharray": "0 100" }));
    group.appendChild(svg("circle", { class: "clock-extra", cx: 50, cy: 50, r: 39, pathLength: 100, "stroke-dasharray": "0 100", style: "visibility: hidden" }));
    box.appendChild(group);
    var wrap = document.createElement("span");
    wrap.className = "clock-ring";
    var middle = document.createElement("span");
    middle.className = "clock-center";
    if (center) middle.appendChild(center);
    wrap.appendChild(box);
    wrap.appendChild(middle);
    return wrap;
  }

  // Pinta el anillo de «node» (el .clock que lo contiene) según el estado «c».
  function paintRing(node, c) {
    var hue = color(c.ratio, c.level);
    node.style.setProperty("--c", hue);
    var progress = Math.min(1, Math.max(0, c.ratio)) * 100;
    var arc = node.querySelector(".clock-arc");
    arc.setAttribute("stroke-dasharray", progress + " " + (100 - progress));
    arc.style.stroke = hue;
    // Vencido: segunda vuelta con el retraso (una vuelta = otro tiempo objetivo completo).
    var extra = c.ratio > 1 ? ((c.ratio - 1) % 1) * 100 : 0;
    var extraArc = node.querySelector(".clock-extra");
    extraArc.setAttribute("stroke-dasharray", extra + " " + (100 - extra));
    // Sin retraso no se dibuja (la punta redonda dejaba un punto rojo arriba).
    extraArc.style.visibility = extra > 0 ? "visible" : "hidden";
  }

  // Anillo completo de una solicitud terminada: verde si fue a tiempo, rojo si no.
  function paintDone(node, met) {
    var arc = node.querySelector(".clock-arc");
    arc.setAttribute("stroke-dasharray", "100 0");
    arc.style.stroke = rgb(met ? COLORS.ok : COLORS.late);
  }

  window.InfinityReloj = {
    RISK_RATIO: RISK_RATIO,
    WAITING: WAITING,
    WORKING: WORKING,
    DONE: DONE,
    ms: ms,
    pausedWithin: pausedWithin,
    times: times,
    target: target,
    state: state,
    text: text,
    color: color,
    ring: ring,
    paintRing: paintRing,
    paintDone: paintDone
  };
})();
