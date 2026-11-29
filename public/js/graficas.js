/* Infinity Systems: indicadores con círculos (pedido del usuario, 28/11/2026:
   «que todo sea circular, se ve más profesional», como los tableros de las
   aplicaciones de monitoreo). Los usan el Panel Técnico (panel.js) y «Mis
   solicitudes» (cliente.js); los estilos están en panel.css (sección «indicadores»).

   - ringTile: tarjeta con un círculo de avance. El círculo se llena según «ratio»
     (0 a 1) o «percent» (0 a 100) y en el centro va la cifra («33 %», «16 h», «2»).
   - meterTile: el mismo círculo (se conserva el nombre para no cambiar las llamadas).
   - miniRing: círculo pequeño con su cifra al lado, para tablas y etapas.

   Animación: la primera vez el círculo se llena desde cero; después, cada vez que
   cambia el valor (por ejemplo, con la actualización en vivo), avanza o retrocede
   desde el valor anterior hasta el nuevo y la cifra del centro cuenta hasta la
   nueva. El valor anterior se recuerda por el nombre del indicador. Con «reducir
   movimiento» no se anima.

   Color: azul tecnología para cantidades neutras; verde, amarillo y rojo solo para
   estados (bien, atención, mal), siempre con su ícono y su palabra, para no depender
   solo del color. Cada círculo tiene descripción para lectores de pantalla y las
   cifras exactas al pasar el mouse. */
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var LEVEL_TEXT = { ok: "● Bien", risk: "▲ Atención", late: "✕ Bajo" };
  var LEVEL_ICON = { ok: "● ", risk: "▲ ", late: "✕ " };
  var REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var last = {}; // valor anterior de cada indicador (por nombre), para animar el cambio

  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function svg(tag, attrs) {
    var n = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }

  function clamp(ratio) {
    if (ratio == null || isNaN(ratio)) return 0;
    return Math.max(0, Math.min(1, ratio));
  }

  // Nivel de un porcentaje donde más es mejor: ≥ 85 bien, ≥ 60 atención, menos: bajo.
  function levelForPercent(percent, good, warn) {
    if (percent == null) return null;
    if (percent >= (good || 85)) return "ok";
    if (percent >= (warn || 60)) return "risk";
    return "late";
  }

  // Nivel de un tiempo frente a su objetivo: hasta 75 % bien, hasta 100 % atención, más: mal.
  function levelForTime(value, target) {
    if (value == null || !target) return null;
    var r = value / target;
    return r <= 0.75 ? "ok" : r <= 1 ? "risk" : "late";
  }

  // «16 h», «2,5 h», «45 min»: tiempo real en horas.
  function hoursText(milliseconds) {
    if (milliseconds == null || isNaN(milliseconds)) return "—";
    var minutes = Math.round(milliseconds / 60000);
    if (minutes < 60) return minutes + " min";
    var hours = milliseconds / 3600000;
    return String(hours < 10 ? Math.round(hours * 10) / 10 : Math.round(hours)).replace(".", ",") + " h";
  }

  function numberOf(text) {
    var match = /^(\d+(?:,\d+)?)/.exec(text || "");
    return match ? parseFloat(match[1].replace(",", ".")) : null;
  }

  // Cuenta la cifra del centro desde «from» hasta la nueva («33 %», «12», «16 h»).
  function countUp(target, text, from) {
    var match = /^(\d+(?:,\d+)?)(.*)$/.exec(text || "");
    if (REDUCED || !match || from == null) {
      target.textContent = text;
      return;
    }
    var end = parseFloat(match[1].replace(",", "."));
    if (end === from) {
      target.textContent = text;
      return;
    }
    var decimals = match[1].indexOf(",") !== -1;
    var start = performance.now();
    var duration = 900;
    (function step(now) {
      var t = Math.min(1, Math.max(0, (now - start) / duration));
      var eased = 1 - Math.pow(1 - t, 3);
      var value = from + (end - from) * eased;
      target.textContent = (decimals ? value.toFixed(1).replace(".", ",") : String(Math.round(value))) + match[2];
      if (t < 1) requestAnimationFrame(step);
      else target.textContent = text;
    })(start);
  }

  /* Círculo. key: nombre para recordar el valor anterior; small: versión pequeña. */
  function ring(ratio, level, centerText, aria, key, small) {
    var wrap = node("span", "gauge" + (small ? " is-small" : "") + (level ? " is-" + level : ""));
    wrap.setAttribute("role", "img");
    if (aria) wrap.setAttribute("aria-label", aria);
    var box = svg("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
    var g = svg("g", { transform: "rotate(-90 50 50)" });
    g.appendChild(svg("circle", { class: "gauge-track", cx: 50, cy: 50, r: 42, pathLength: 100 }));
    var arc = svg("circle", { class: "gauge-arc", cx: 50, cy: 50, r: 42, pathLength: 100 });
    g.appendChild(arc);
    box.appendChild(g);
    wrap.appendChild(box);
    var center = node("span", "gauge-value");
    wrap.appendChild(center);

    var end = clamp(ratio) * 100;
    var previous = key ? last[key] : null;
    var from = REDUCED ? end : previous ? previous.fill : 0;
    function setFill(p) {
      arc.setAttribute("stroke-dasharray", p + " " + (100 - p));
      arc.style.visibility = p > 0 ? "visible" : "hidden"; // sin punto suelto en 0
    }
    setFill(from);
    if (from !== end) {
      // Dos cuadros después de dibujarse, para que la transición de CSS se vea.
      requestAnimationFrame(function () { requestAnimationFrame(function () { setFill(end); }); });
    }
    countUp(center, centerText, previous ? previous.number : REDUCED ? null : 0);
    if (key) last[key] = { fill: end, number: numberOf(centerText) };
    return wrap;
  }

  /* Tarjeta con círculo.
     o = { label, percent (0–100, o null si no hay datos) | ratio (0–1) + value (cifra del centro),
           level (si falta y hay percent, se calcula), levelText (palabra del estado),
           note y detail (líneas de explicación), title, key } */
  function ringTile(o) {
    var usePercent = o.percent !== undefined;
    var level = usePercent ? (o.percent == null ? null : o.level || levelForPercent(o.percent, o.good, o.warn)) : o.level || null;
    var ratio = usePercent ? (o.percent == null ? 0 : o.percent / 100) : o.ratio;
    var center = usePercent ? (o.percent == null ? "—" : o.percent + " %") : o.value;
    var word = o.levelText !== undefined ? o.levelText : usePercent && level ? LEVEL_TEXT[level] : null;
    var tile = node("div", "kpi metric ring-tile" + (level ? " is-" + level : ""));
    tile.appendChild(node("p", "kpi-label", (!usePercent && level ? LEVEL_ICON[level] : "") + o.label));
    var row = node("div", "ring-row");
    row.appendChild(ring(ratio, level, center, o.label + ": " + center + (o.detail ? ", " + o.detail : ""), o.key || o.label));
    var text = node("div", "ring-text");
    if (word) text.appendChild(node("p", "gauge-level", word));
    if (o.note) text.appendChild(node("p", "kpi-detail", o.note));
    if (o.detail) text.appendChild(node("p", "kpi-detail", o.detail));
    row.appendChild(text);
    tile.appendChild(row);
    tile.title = o.title || o.label + ": " + center + (o.detail ? " · " + o.detail : "");
    return tile;
  }

  // Las tarjetas que antes tenían barra ahora también son círculos.
  function meterTile(o) {
    return ringTile({
      label: o.label,
      ratio: o.ratio,
      value: o.value,
      level: o.level,
      levelText: o.levelText,
      note: o.scale ? o.scale[0] + " de " + o.scale[1] : o.note,
      detail: o.detail,
      title: o.title,
      key: o.key
    });
  }

  // Círculo pequeño con su cifra al lado (celdas de tablas, etapas).
  function miniRing(ratio, level, text, aria, key) {
    var box = node("span", "mini-ring");
    box.appendChild(ring(ratio, level, "", aria, key, true));
    box.appendChild(node("span", "mini-ring-text", text));
    return box;
  }

  window.InfinityGraficas = {
    ring: ring,
    ringTile: ringTile,
    meterTile: meterTile,
    miniRing: miniRing,
    hoursText: hoursText,
    levelForPercent: levelForPercent,
    levelForTime: levelForTime
  };
})();
