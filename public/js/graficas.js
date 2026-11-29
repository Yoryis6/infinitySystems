/* Infinity Systems: piezas de gráfica para los indicadores (pedido del usuario,
   28/11/2026: «todas las métricas en barras o círculos, como los tableros de las
   aplicaciones de monitoreo»). Las usan el Panel Técnico (panel.js) y «Mis
   solicitudes» (cliente.js); los estilos están en panel.css (sección «indicadores»).

   - ringTile: un porcentaje (efectividad, cumplimiento, a tiempo) como un círculo de
     avance con el número en el centro.
   - meterTile: una cantidad o un tiempo con una barra de medidor: la parte de un
     total (por ejemplo, solucionados de los asignados) o qué tan cerca está de un
     tiempo objetivo.
   - meter: solo la barra, para filas de tablas.

   Color: azul tecnología para cantidades neutras; verde, amarillo y rojo solo para
   estados (bien, atención, mal), y siempre con su ícono y su palabra, para no
   depender solo del color. Cada pieza tiene una descripción para lectores de
   pantalla y un texto al pasar el mouse con las cifras exactas. */
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var LEVEL_TEXT = { ok: "● Bien", risk: "▲ Atención", late: "✕ Bajo" };
  var LEVEL_ICON = { ok: "● ", risk: "▲ ", late: "✕ " };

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

  // Barra de medidor. level: "ok" | "risk" | "late" | null (azul).
  function meter(ratio, level, label) {
    var bar = node("span", "meter" + (level ? " is-" + level : ""));
    bar.setAttribute("role", "img");
    if (label) bar.setAttribute("aria-label", label);
    var fill = node("span", "meter-fill");
    fill.style.width = clamp(ratio) * 100 + "%";
    bar.appendChild(fill);
    return bar;
  }

  /* Indicador con barra.
     o = { label, value, detail, ratio, level, scale: [inicio, fin] (texto bajo la barra),
           title (texto al pasar el mouse), aria (descripción de la barra) } */
  function meterTile(o) {
    var tile = node("div", "kpi metric" + (o.level ? " is-" + o.level : ""));
    tile.appendChild(node("p", "kpi-label", (o.level ? LEVEL_ICON[o.level] : "") + o.label));
    tile.appendChild(node("p", "kpi-value", o.value));
    tile.appendChild(meter(o.ratio, o.level, o.aria || o.label + ": " + o.value + (o.detail ? ", " + o.detail : "")));
    if (o.scale) {
      var scale = node("p", "meter-scale");
      scale.appendChild(node("span", null, o.scale[0]));
      scale.appendChild(node("span", null, o.scale[1]));
      tile.appendChild(scale);
    }
    if (o.detail) tile.appendChild(node("p", "kpi-detail", o.detail));
    tile.title = o.title || o.label + ": " + o.value + (o.detail ? " · " + o.detail : "");
    return tile;
  }

  /* Indicador con círculo de avance para un porcentaje.
     o = { label, percent (0–100 o null), detail, level (si falta, se calcula), good, warn, title } */
  function ringTile(o) {
    var level = o.percent == null ? null : o.level || levelForPercent(o.percent, o.good, o.warn);
    var tile = node("div", "kpi metric ring-tile" + (level ? " is-" + level : ""));
    var ring = node("span", "gauge");
    ring.setAttribute("role", "img");
    ring.setAttribute("aria-label", o.label + ": " + (o.percent == null ? "sin datos" : o.percent + " %") + (level ? ", " + LEVEL_TEXT[level].slice(2) : ""));
    var box = svg("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
    var g = svg("g", { transform: "rotate(-90 50 50)" });
    g.appendChild(svg("circle", { class: "gauge-track", cx: 50, cy: 50, r: 42, pathLength: 100 }));
    var p = o.percent == null ? 0 : Math.max(0, Math.min(100, o.percent));
    var arc = svg("circle", { class: "gauge-arc", cx: 50, cy: 50, r: 42, pathLength: 100, "stroke-dasharray": p + " " + (100 - p) });
    if (p === 0) arc.style.visibility = "hidden"; // sin punto suelto cuando es 0 %
    g.appendChild(arc);
    box.appendChild(g);
    ring.appendChild(box);
    ring.appendChild(node("span", "gauge-value", o.percent == null ? "—" : o.percent + " %"));
    // Título arriba (como las demás tarjetas); debajo, el círculo y su explicación.
    var text = node("div", "ring-text");
    if (level) text.appendChild(node("p", "gauge-level", LEVEL_TEXT[level]));
    if (o.detail) text.appendChild(node("p", "kpi-detail", o.detail));
    var row = node("div", "ring-row");
    row.appendChild(ring);
    row.appendChild(text);
    tile.appendChild(node("p", "kpi-label", o.label));
    tile.appendChild(row);
    tile.title = o.title || o.label + ": " + (o.percent == null ? "sin datos" : o.percent + " %") + (o.detail ? " · " + o.detail : "");
    return tile;
  }

  window.InfinityGraficas = {
    meter: meter,
    meterTile: meterTile,
    ringTile: ringTile,
    levelForPercent: levelForPercent,
    levelForTime: levelForTime
  };
})();
