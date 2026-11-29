/* Infinity Systems: «Mis solicitudes», el panel del cliente
   (mis-solicitudes.html → www.infinitysystems.tech/mis-solicitudes).

   Pedido del usuario (28/11/2026): una página como la del técnico donde el cliente ve,
   con relojes, el tiempo de cada solicitud y en qué etapa va, y donde puede agregar
   observaciones. Cada solicitud muestra:
   - el reloj redondo del tiempo objetivo (public/js/reloj.js, el mismo del Panel Técnico);
   - las etapas: Recibida → Técnico confirmado → En camino → En sitio → En reparación → Solucionada;
   - el tipo de falla (solo el cliente lo cambia, con la función client_set_fault_type);
   - la conversación: respuestas del equipo y observaciones del cliente;
   - un cuadro para agregar observaciones (tabla support_client_notes), que también
     avisa al equipo por correo (FormSubmit).
   Seguridad: la base de datos (RLS) solo entrega las solicitudes del propio cliente. */
(function () {
  "use strict";

  var SUPABASE_URL = "https://uxznpobdqueqeturrrmg.supabase.co";
  var SUPABASE_PUBLISHABLE_KEY = "sb_publishable_KPDPdPve0FSTFOkhrhn1Ug_li2Ip57m";
  var NOTIFY_ENDPOINT = "https://formsubmit.co/ajax/diomedesjpp@hotmail.com";
  var REFRESH_MS = 60000; // los datos se recargan cada minuto; los relojes, cada segundo
  var Reloj = window.InfinityReloj;

  // Cómo se le explica cada estado al cliente.
  var STATUS_TEXT = {
    pendiente: { label: "Recibida", text: "Recibimos tu solicitud y estamos buscando un técnico disponible en tu ciudad." },
    asignado: { label: "Recibida", text: "Le ofrecimos tu servicio a un técnico de tu ciudad; está por confirmarlo." },
    aceptada: { label: "Técnico confirmado", text: "Un técnico confirmó tu servicio y se pondrá en contacto contigo." },
    en_camino: { label: "En camino", text: "El técnico va en camino." },
    en_sitio: { label: "En sitio", text: "El técnico llegó al sitio." },
    en_proceso: { label: "En reparación", text: "El técnico está trabajando en tu caso." },
    solucionado: { label: "Solucionada", text: "El técnico marcó tu caso como solucionado. Si algo sigue fallando, escríbelo abajo: la solicitud se cierra sola 24 horas después." },
    cerrado: { label: "Cerrada", text: "Esta solicitud está cerrada. Si el problema volvió, crea una nueva solicitud." }
  };
  // Etapas que se muestran en la línea de avance.
  var STEPS = [
    { label: "Recibida", states: ["pendiente", "asignado"] },
    { label: "Técnico confirmado", states: ["aceptada"] },
    { label: "En camino", states: ["en_camino"] },
    { label: "En sitio", states: ["en_sitio"] },
    { label: "En reparación", states: ["en_proceso"] },
    { label: "Solucionada", states: ["solucionado", "cerrado"] }
  ];
  var FAULT_LABELS = {
    red: "Red / internet",
    hardware: "Computador / hardware",
    impresora: "Impresora",
    camaras: "Cámaras / seguridad",
    software: "Programas / software",
    mantenimiento: "Mantenimiento preventivo",
    otro: "Otro"
  };
  // Palabras del reloj para el cliente (más tranquilas que las del equipo).
  var LEVELS = {
    ok: "● A tiempo",
    risk: "▲ Cerca del tiempo objetivo",
    late: "✕ Fuera del tiempo objetivo",
    paused: "⏸ En pausa"
  };
  var KIND_TEXT = { Aceptar: "Un técnico confirmará en", Resolver: "Solución estimada en" };

  var client = null;
  var state = { user: null, rows: [], policies: {}, filter: "activas" };
  var app = document.getElementById("app");
  var userBox = document.getElementById("topbar-user");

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

  function ticketCode(row) {
    var n = String(row.ticket_number || 0);
    while (n.length < 4) n = "0" + n;
    return "#INF-" + n;
  }

  function formatDate(value) {
    return new Date(value).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  }

  // Fecha corta para las etapas: «26 nov · 2:09 p. m.».
  function shortDate(value) {
    var d = new Date(value);
    return d.toLocaleDateString("es-CO", { day: "numeric", month: "short" }).replace(".", "") + " · " + d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" });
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

  function errorText(error) {
    var text = (error && (error.message || error.error_description)) || "";
    if (/fetch|network/i.test(text)) return "No hay conexión. Revisa tu internet e inténtalo de nuevo.";
    if (/cerrad|No puedes/i.test(text)) return "Esta solicitud ya está cerrada y no se puede cambiar.";
    return "No se pudo completar. Inténtalo de nuevo en un momento.";
  }

  function toast(message, kind) {
    var box = el("div", { class: "toast" + (kind ? " is-" + kind : ""), role: "status", text: message });
    document.body.appendChild(box);
    setTimeout(function () { box.classList.add("is-out"); }, 3500);
    setTimeout(function () { box.remove(); }, 4000);
  }

  function isOpen(row) {
    return Reloj.DONE.indexOf(row.status) === -1;
  }

  /* ============================================================ reloj */
  function clockNode(row) {
    var t = Reloj.times(row, state.policies);
    if (!isOpen(row)) {
      var met = t.resolutionMet;
      var done = el("div", { class: "clock is-done " + (met ? "is-ok" : "is-late") }, [
        Reloj.ring(el("span", { class: "clock-mark", text: "✓" })),
        el("span", { class: "clock-info" }, [
          el("span", { class: "clock-badge", text: row.status === "cerrado" ? "✓ Cerrada" : "✓ Solucionada" }),
          el("span", { class: "clock-label", text: "Resuelta en" }),
          el("span", { class: "clock-time small", text: durationText(t.workMs) })
        ])
      ]);
      Reloj.paintDone(done, true);
      return done;
    }
    var node = el("div", { class: "clock", "data-clock": row.id }, [
      Reloj.ring(el("span", { class: "clock-center-text" })),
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
    var c = Reloj.state(row, Reloj.times(row, state.policies), now);
    if (!c) return;
    node.className = node.className.replace(/\bis-(ok|risk|late|paused)\b/g, "").replace(/\s+/g, " ").trim() + " is-" + c.level;
    Reloj.paintRing(node, c);
    var label = c.level === "paused" ? (row.pause_reason || "El reloj está detenido") : c.left >= 0 ? KIND_TEXT[c.kind] : "Retraso de";
    var time = Reloj.text(c.left);
    node.querySelector(".clock-badge").textContent = LEVELS[c.level];
    node.querySelector(".clock-label").textContent = label;
    node.querySelector(".clock-time").textContent = time;
    node.querySelector(".clock-center-text").textContent = time;
    node.setAttribute("title", LEVELS[c.level] + " · " + label + " " + time);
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

  /* ============================================================ etapas */
  function stepsNode(row) {
    var current = 0;
    STEPS.forEach(function (step, i) { if (step.states.indexOf(row.status) !== -1) current = i; });
    // Cuándo llegó a cada etapa (primera vez), según el historial.
    var reached = {};
    (row.support_status_history || []).forEach(function (h) {
      STEPS.forEach(function (step, i) {
        if (step.states.indexOf(h.to_status) !== -1 && !reached[i]) reached[i] = h.changed_at;
      });
    });
    reached[0] = reached[0] || row.created_at;
    return el("ol", { class: "steps", "aria-label": "Avance de la solicitud" }, STEPS.map(function (step, i) {
      var cls = i < current || (i === current && !isOpen(row)) ? "is-done" : i === current ? "is-current" : "";
      return el("li", { class: "step " + cls, "aria-current": i === current ? "step" : null }, [
        el("span", { class: "step-dot", "aria-hidden": "true", text: cls === "is-done" ? "✓" : String(i + 1) }),
        el("span", { class: "step-label", text: step.label }),
        reached[i] && i <= current ? el("span", { class: "step-time", text: shortDate(reached[i]) }) : null
      ]);
    }));
  }

  /* ============================================================ tarjeta */
  function conversation(row) {
    var items = (row.support_replies || []).map(function (r) {
      return { at: r.created_at, who: "Infinity Systems", text: r.message, mine: false };
    }).concat((row.support_client_notes || []).map(function (n) {
      return { at: n.created_at, who: "Tú", text: n.message, mine: true };
    })).sort(function (a, b) { return new Date(a.at) - new Date(b.at); });
    if (!items.length) return el("p", { class: "muted small", text: "Aún no hay mensajes. Las respuestas del equipo y tus observaciones aparecerán aquí." });
    return el("div", { class: "replies" }, items.map(function (item) {
      return el("div", { class: "reply" + (item.mine ? " is-client" : "") }, [
        el("p", { class: "muted small", text: item.who + " · " + formatDate(item.at) }),
        el("p", { class: "message", text: item.text })
      ]);
    }));
  }

  function faultControl(row) {
    if (!isOpen(row)) return el("span", { text: FAULT_LABELS[row.fault_type] || "—" });
    var select = el("select", { class: "select", "aria-label": "Tipo de falla" }, Object.keys(FAULT_LABELS).map(function (key) {
      var option = el("option", { value: key, text: FAULT_LABELS[key] });
      if (key === row.fault_type) option.selected = true;
      return option;
    }));
    select.addEventListener("change", function () {
      select.disabled = true;
      client.rpc("client_set_fault_type", { p_request_id: row.id, p_fault_type: select.value }).then(function (result) {
        select.disabled = false;
        if (result.error) {
          select.value = row.fault_type;
          toast(errorText(result.error), "error");
          return;
        }
        row.fault_type = select.value;
        toast("Tipo de falla actualizado.", "ok");
      });
    });
    return select;
  }

  function noteForm(row) {
    if (row.status === "cerrado") return el("p", { class: "muted small", text: STATUS_TEXT.cerrado.text });
    var box = el("textarea", {
      class: "input",
      "data-nota": row.id,
      rows: "3",
      maxlength: "4000",
      "aria-label": "Agregar una observación a " + ticketCode(row),
      placeholder: "¿Algo más que el técnico deba saber? Por ejemplo: un horario en que estás disponible, otro síntoma o un dato de acceso al sitio."
    });
    var button = el("button", { type: "submit", class: "btn primary", text: "Enviar observación" });
    var form = el("form", { class: "note-form" }, [
      el("label", { class: "small muted", text: "Agregar una observación" }),
      box,
      el("div", { class: "row-actions" }, [button])
    ]);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var text = box.value.trim();
      if (!text) {
        box.focus();
        toast("Escribe tu observación antes de enviarla.", "error");
        return;
      }
      if (button.disabled) return; // evita el doble clic
      button.disabled = true;
      button.textContent = "Enviando…";
      client.from("support_client_notes").insert({ request_id: row.id, message: text }).then(function (result) {
        button.disabled = false;
        button.textContent = "Enviar observación";
        if (result.error) {
          toast(errorText(result.error), "error");
          return;
        }
        box.value = "";
        toast("Observación enviada. El técnico la verá en su panel.", "ok");
        notifyTeam(row, text);
        refresh();
      });
    });
    return form;
  }

  // Aviso por correo al equipo (si falla, la observación igual quedó guardada).
  function notifyTeam(row, text) {
    fetch(NOTIFY_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        _subject: "Observación del cliente " + ticketCode(row) + " - www.infinitysystems.tech",
        _template: "table",
        _captcha: "false",
        Solicitud: ticketCode(row),
        Cliente: (row.first_name + " " + row.last_name).trim(),
        Correo: state.user.email,
        Estado: STATUS_TEXT[row.status] ? STATUS_TEXT[row.status].label : row.status,
        "Observación": text
      })
    }).catch(function () {});
  }

  /* ============================================================ calificación */
  /* Pedido del usuario (28/11/2026): cuando la solicitud está solucionada o cerrada,
     el cliente califica al técnico y al servicio (1 a 5 estrellas) y puede dejar un
     comentario; puede cambiarla después. Se guarda en support_ratings (el técnico
     calificado lo pone el servidor) y el administrador ve el ranking de técnicos. */
  var STAR_WORDS = ["", "Muy malo", "Malo", "Regular", "Bueno", "Excelente"];

  function starPicker(name, legend, value) {
    var current = value || 0;
    var labels = [];
    var word = el("span", { class: "stars-word", text: current ? STAR_WORDS[current] : "Elige de 1 a 5 estrellas" });
    function paint(n) {
      labels.forEach(function (label, i) { label.classList.toggle("is-on", i < n); });
    }
    var group = el("fieldset", { class: "stars" }, [el("legend", { text: legend })]);
    var row = el("div", { class: "stars-row" });
    for (var i = 1; i <= 5; i++) {
      (function (n) {
        var id = name + "-" + n;
        var input = el("input", { type: "radio", name: name, id: id, value: String(n), class: "stars-input", required: true });
        if (n === current) input.checked = true;
        input.addEventListener("change", function () { current = n; paint(n); word.textContent = STAR_WORDS[n]; });
        var label = el("label", { for: id, class: "star", title: n + (n === 1 ? " estrella" : " estrellas") + " · " + STAR_WORDS[n], text: "★" });
        label.setAttribute("aria-label", n + (n === 1 ? " estrella, " : " estrellas, ") + STAR_WORDS[n]);
        label.addEventListener("mouseenter", function () { paint(n); });
        label.addEventListener("mouseleave", function () { paint(current); });
        labels.push(label);
        row.appendChild(input);
        row.appendChild(label);
      })(i);
    }
    paint(current);
    group.appendChild(row);
    group.appendChild(word);
    return group;
  }

  // Solicitudes cuya calificación el cliente está cambiando (muestra el formulario).
  var editingRating = {};

  function ratingSummary(row, saved) {
    return el("section", { class: "request-block rating-block" }, [
      el("h3", { text: "Tu calificación" }),
      el("div", { class: "rating-summary" }, [
        el("p", {}, [el("span", { class: "muted", text: "El técnico: " }), el("span", { class: "rating-stars", text: "★★★★★".slice(0, saved.tech_score) + "☆☆☆☆☆".slice(0, 5 - saved.tech_score) }), el("span", { text: " " + STAR_WORDS[saved.tech_score] })]),
        el("p", {}, [el("span", { class: "muted", text: "El servicio: " }), el("span", { class: "rating-stars", text: "★★★★★".slice(0, saved.service_score) + "☆☆☆☆☆".slice(0, 5 - saved.service_score) }), el("span", { text: " " + STAR_WORDS[saved.service_score] })]),
        saved.comment ? el("p", { class: "message", text: "«" + saved.comment + "»" }) : null
      ]),
      el("p", { class: "muted small", text: "¡Gracias por calificarnos! Tu opinión nos ayuda a mejorar." }),
      el("div", { class: "row-actions" }, [
        el("button", { type: "button", class: "btn ghost small", text: "Cambiar mi calificación", onclick: function () {
          editingRating[row.id] = true;
          render();
        } })
      ])
    ]);
  }

  function ratingBlock(row) {
    var saved = state.ratings && state.ratings[row.id];
    // Ya calificada: se muestra el resumen (no el formulario con el texto adentro).
    if (saved && !editingRating[row.id]) return ratingSummary(row, saved);
    var comment = el("textarea", { class: "input", rows: "2", maxlength: "1000", "data-nota": "calificacion-" + row.id, placeholder: "¿Algo que quieras contarnos del servicio? (opcional)", "aria-label": "Comentario sobre el servicio" });
    if (saved && saved.comment) comment.value = saved.comment;
    var button = el("button", { type: "submit", class: "btn primary", text: saved ? "Guardar cambios" : "Enviar calificación" });
    var form = el("form", { class: "rating-form" }, [
      el("div", { class: "rating-grid" }, [
        starPicker("tec-" + row.id, "El técnico", saved && saved.tech_score),
        starPicker("srv-" + row.id, "El servicio", saved && saved.service_score)
      ]),
      comment,
      el("div", { class: "row-actions" }, [
        saved ? el("button", { type: "button", class: "btn ghost", text: "Cancelar", onclick: function () {
          comment.value = "";
          delete editingRating[row.id];
          render();
        } }) : null,
        button
      ])
    ]);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var tech = form.querySelector('input[name="tec-' + row.id + '"]:checked');
      var service = form.querySelector('input[name="srv-' + row.id + '"]:checked');
      if (!tech || !service) {
        toast("Elige las estrellas para el técnico y para el servicio.", "error");
        return;
      }
      if (button.disabled) return;
      button.disabled = true;
      var values = { tech_score: +tech.value, service_score: +service.value, comment: comment.value.trim() || null };
      var request = saved
        ? client.from("support_ratings").update(values).eq("request_id", row.id)
        : client.from("support_ratings").insert(Object.assign({ request_id: row.id }, values));
      request.then(function (result) {
        button.disabled = false;
        if (result.error) {
          toast(errorText(result.error), "error");
          return;
        }
        // Se cierra el formulario y se muestra el resumen con lo que se guardó.
        comment.value = "";
        delete editingRating[row.id];
        state.ratings = state.ratings || {};
        state.ratings[row.id] = Object.assign({ request_id: row.id }, values);
        render();
        toast(saved ? "Calificación actualizada. ¡Gracias!" : "¡Gracias por calificarnos! Tu opinión nos ayuda a mejorar.", "ok");
        refresh();
      });
    });
    return el("section", { class: "request-block rating-block" }, [
      el("h3", { text: saved ? "Cambia tu calificación" : "Califica el servicio" }),
      el("p", { class: "muted small", text: saved ? "Elige de nuevo las estrellas y guarda los cambios." : "Tu opinión nos ayuda a mejorar y a reconocer a los mejores técnicos." }),
      form
    ]);
  }

  function requestCard(row) {
    var info = STATUS_TEXT[row.status] || { label: row.status, text: "" };
    var paused = row.paused_at && isOpen(row);
    return el("article", { class: "card request", id: "solicitud-" + row.ticket_number }, [
      el("div", { class: "request-top" }, [
        el("div", {}, [
          el("h2", { text: ticketCode(row) }),
          el("p", { class: "muted small", text: "Enviada el " + formatDate(row.created_at) + " · 📍 " + [row.city, row.neighborhood].filter(Boolean).join(" · ") })
        ]),
        el("span", { class: "pill status-" + row.status, text: paused ? "⏸ En pausa" : info.label })
      ]),
      el("div", { class: "request-body" }, [
        clockNode(row),
        el("div", { class: "request-progress" }, [
          stepsNode(row),
          el("p", { class: "status-text", text: paused ? "En pausa: " + (row.pause_reason || "el técnico detuvo el reloj por un momento") + ". " + info.text : info.text })
        ])
      ]),
      el("section", { class: "request-block" }, [
        el("h3", { text: "Tu solicitud" }),
        el("p", { class: "message", text: row.message }),
        el("div", { class: "field-grid" }, [el("label", { text: "Tipo de falla" }), faultControl(row)])
      ]),
      isOpen(row) ? null : ratingBlock(row),
      el("section", { class: "request-block" }, [
        el("h3", { text: "Mensajes" }),
        conversation(row),
        noteForm(row)
      ])
    ]);
  }

  /* ============================================================ página */
  function render() {
    // Al redibujar (por ejemplo, con un aviso en vivo) se conserva lo que el cliente
    // esté escribiendo en las observaciones, y el cursor.
    var drafts = {};
    var focused = document.activeElement;
    var focusId = focused && focused.getAttribute && focused.getAttribute("data-nota");
    var caret = focusId ? [focused.selectionStart, focused.selectionEnd] : null;
    Array.prototype.forEach.call(document.querySelectorAll("textarea[data-nota]"), function (t) {
      if (t.value) drafts[t.getAttribute("data-nota")] = t.value;
    });
    var scroll = window.scrollY;
    paint();
    Array.prototype.forEach.call(document.querySelectorAll("textarea[data-nota]"), function (t) {
      var id = t.getAttribute("data-nota");
      if (drafts[id]) t.value = drafts[id];
      if (id === focusId) {
        t.focus({ preventScroll: true });
        if (caret) t.setSelectionRange(caret[0], caret[1]);
      }
    });
    window.scrollTo(0, scroll);
  }

  function paint() {
    var open = state.rows.filter(isOpen);
    var list = state.filter === "activas" ? open : state.rows;
    // Si el cliente está escribiendo, no se redibuja (para no perder el texto).
    app.innerHTML = "";
    app.appendChild(el("div", { class: "page-head" }, [
      el("div", {}, [
        el("h1", { text: "Mis solicitudes" }),
        el("p", { class: "muted", text: "Sigue en tiempo real cada solicitud: el reloj muestra el tiempo objetivo de atención y la línea de avance, en qué va tu servicio." }),
        el("p", { class: "live " + (state.live ? "is-on" : "is-off"), text: state.live ? "● En vivo: los cambios del técnico aparecen al instante" : "○ Se actualiza cada minuto" })
      ]),
      el("div", { class: "row-actions" }, [el("a", { class: "btn primary", href: "soporte.html", text: "Nueva solicitud" })])
    ]));
    if (state.rows.length) app.appendChild(summaryTiles(open));
    app.appendChild(el("div", { class: "filters", role: "group", "aria-label": "Mostrar" }, [
      filterButton("activas", "En curso (" + open.length + ")"),
      filterButton("todas", "Todas (" + state.rows.length + ")")
    ]));
    if (!list.length) {
      app.appendChild(el("section", { class: "card empty-card" }, [
        el("p", { text: state.rows.length ? "No tienes solicitudes en curso. Puedes ver las anteriores en «Todas»." : "Aún no tienes solicitudes. Cuando envíes una desde Soporte con tu sesión iniciada, aparecerá aquí con su reloj y su avance." }),
        el("a", { class: "btn primary", href: "soporte.html", text: "Solicitar soporte" })
      ]));
      return;
    }
    list.forEach(function (row) { app.appendChild(requestCard(row)); });
  }

  /* Indicadores del cliente con barras y círculos (public/js/graficas.js), como los
     del Panel Técnico: solicitudes en curso, cuántas se resolvieron a tiempo y los
     tiempos promedio frente al tiempo objetivo. */
  function average(values) {
    return values.length ? values.reduce(function (a, b) { return a + b; }, 0) / values.length : null;
  }

  function summaryTiles(open) {
    var G = window.InfinityGraficas;
    var policy = state.policies.media || { response_minutes: 480, resolution_minutes: 4320 };
    var all = state.rows.map(function (r) { return Reloj.times(r, state.policies); });
    var solved = all.filter(function (t) { return t.resolved !== null; });
    var onTime = solved.filter(function (t) { return t.resolutionMet; }).length;
    var avgAccept = average(all.filter(function (t) { return t.accepted !== null; }).map(function (t) { return t.accepted - t.created; }));
    var avgSolve = average(solved.map(function (t) { return t.workMs; }).filter(function (v) { return v != null; }));
    var WORDS = { ok: "● Dentro del objetivo", risk: "▲ Cerca del objetivo", late: "✕ Sobre el objetivo" };
    // Tiempo promedio en círculo, como porcentaje del tiempo objetivo.
    function timeTile(key, label, value, target, detail) {
      var level = G.levelForTime(value, target);
      var pct = value == null ? null : Math.round((value / target) * 100);
      return G.ringTile({
        key: key,
        label: label,
        ratio: value == null ? 0 : value / target,
        value: pct == null ? "—" : pct + " %",
        level: level,
        levelText: level ? WORDS[level] : null,
        note: value == null ? "sin datos aún" : durationText(value) + " de " + durationText(target),
        detail: detail
      });
    }
    return el("div", { class: "kpis" }, [
      G.ringTile({ key: "cli/curso", label: "En curso", ratio: state.rows.length ? open.length / state.rows.length : 0, value: String(open.length), note: open.length + " de " + state.rows.length + (state.rows.length === 1 ? " solicitud" : " solicitudes"), detail: "solicitudes abiertas" }),
      G.ringTile({ key: "cli/atiempo", label: "Resueltas a tiempo", percent: solved.length ? Math.round((onTime / solved.length) * 100) : null, detail: solved.length ? onTime + " de " + solved.length + " resueltas" : "aún no hay solicitudes resueltas" }),
      timeTile("cli/asignar", "Promedio para asignar técnico", avgAccept, policy.response_minutes * 60000, "desde que envías la solicitud"),
      timeTile("cli/solucion", "Promedio de solución", avgSolve, policy.resolution_minutes * 60000, "sin contar pausas")
    ]);
  }

  function filterButton(key, text) {
    return el("button", {
      type: "button",
      class: "btn " + (state.filter === key ? "primary" : "ghost") + " small",
      "aria-pressed": state.filter === key ? "true" : "false",
      text: text,
      onclick: function () {
        state.filter = key;
        render();
      }
    });
  }

  function loadData() {
    return Promise.all([
      client.from("support_sla_policies").select("priority, response_minutes, resolution_minutes"),
      client
        .from("support_requests")
        .select("id, ticket_number, first_name, last_name, city, neighborhood, message, status, priority, fault_type, paused_at, pause_reason, created_at, updated_at, support_replies (id, message, created_at), support_status_history (to_status, changed_at), support_pauses (reason, started_at, ended_at), support_client_notes (id, message, created_at)")
        .eq("user_id", state.user.id)
        .order("created_at", { ascending: false }),
      client.from("support_ratings").select("request_id, tech_score, service_score, comment").eq("user_id", state.user.id)
    ]).then(function (results) {
      if (results[1].error) throw results[1].error;
      state.policies = {};
      (results[0].data || []).forEach(function (p) { state.policies[p.priority] = p; });
      state.rows = results[1].data || [];
      state.ratings = {};
      (results[2].data || []).forEach(function (r) { state.ratings[r.request_id] = r; });
    });
  }

  function refresh() {
    return loadData().then(render).catch(function (error) { toast(errorText(error), "error"); });
  }

  /* En vivo (Supabase Realtime): cuando el técnico cambia el estado, responde o
     pausa, la página se actualiza en segundos. La base de datos solo avisa de las
     solicitudes de este cliente (reglas RLS). Si la conexión en vivo falla, sigue
     la recarga de cada minuto y al volver a la pestaña. */
  var liveTimer = null;

  function liveRefresh() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () {
      // Si está eligiendo en una lista desplegable, espera un momento.
      var active = document.activeElement;
      if (active && active.tagName === "SELECT") return liveRefresh();
      refresh();
    }, 700);
  }

  function subscribeLive() {
    var channel = client.channel("mis-solicitudes-" + state.user.id);
    channel.on("postgres_changes", { event: "*", schema: "public", table: "support_requests", filter: "user_id=eq." + state.user.id }, liveRefresh);
    ["support_status_history", "support_replies", "support_pauses", "support_client_notes"].forEach(function (table) {
      channel.on("postgres_changes", { event: "*", schema: "public", table: table }, liveRefresh);
    });
    channel.subscribe(function (status) {
      var on = status === "SUBSCRIBED";
      if (on !== !!state.live) {
        state.live = on;
        var badge = document.querySelector(".live");
        if (badge) {
          badge.className = "live " + (on ? "is-on" : "is-off");
          badge.textContent = on ? "● En vivo: los cambios del técnico aparecen al instante" : "○ Se actualiza cada minuto";
        }
      }
    });
  }

  function gate(title, text, actions) {
    app.innerHTML = "";
    app.appendChild(el("section", { class: "gate" }, [el("h1", { text: title }), el("p", { class: "muted", text: text }), el("div", { class: "row-actions" }, actions)]));
  }

  function paintUser() {
    var meta = state.user.user_metadata || {};
    var name = meta.full_name || meta.name || [meta.given_name, meta.family_name].filter(Boolean).join(" ") || state.user.email;
    userBox.hidden = false;
    userBox.innerHTML = "";
    userBox.appendChild(el("span", { class: "user-name" }, [
      el("strong", { text: name }),
      el("span", { class: "muted small", text: "Cliente" })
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
    if (!window.supabase || !window.supabase.createClient || !Reloj) {
      gate("No se pudo cargar la página", "Revisa tu conexión a internet y recarga la página.", []);
      return;
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: "implicit" }
    });
    client.auth.getSession().then(function (result) {
      var session = result.data.session;
      if (!session) {
        gate("Mis solicitudes", "Inicia sesión para ver el avance de tus solicitudes de soporte.", [
          el("a", { class: "btn primary", href: "index.html?entrar=solicitudes", text: "Iniciar sesión" }),
          el("a", { class: "btn ghost", href: "index.html", text: "Volver al sitio" })
        ]);
        return;
      }
      state.user = session.user;
      paintUser();
      return loadData().then(function () {
        render();
        subscribeLive();
        setInterval(tick, 1000);
        // Respaldo: recarga cada minuto (lo que esté escribiendo se conserva).
        setInterval(function () {
          var active = document.activeElement;
          if (active && active.tagName === "SELECT") return;
          refresh();
        }, REFRESH_MS);
        // Al volver a esta pestaña (por ejemplo, desde el Panel Técnico) se actualiza enseguida.
        document.addEventListener("visibilitychange", function () {
          if (document.visibilityState === "visible") refresh();
        });
      });
    }).catch(function (error) {
      gate("No se pudieron cargar tus solicitudes", errorText(error), [el("a", { class: "btn primary", href: "mis-solicitudes.html", text: "Reintentar" })]);
    });

    client.auth.onAuthStateChange(function (event) {
      if (event === "SIGNED_OUT") location.href = "index.html";
    });
  }

  // Flecha «atrás» después de cerrar sesión: se recarga para volver a comprobar la sesión.
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) location.reload();
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
