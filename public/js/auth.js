/* Infinity Systems: inicio de sesión y "Mis solicitudes" con Supabase.
   - Botón "Iniciar sesión" del encabezado: abre una ventana para entrar o crear cuenta.
   - Formas de entrar: Google, Microsoft (Hotmail/Outlook) o correo y contraseña.
     No se permiten redes sociales (Facebook, etc.).
   - Las cuentas con correo y contraseña deben verificar su correo antes de entrar
     (Supabase envía el enlace). Además se rechazan correos desechables conocidos.
   - Con sesión iniciada: el formulario de soporte se llena solo, cada solicitud se
     guarda en Supabase y el cliente puede ver sus solicitudes y su estado.
   Solo usa la clave PÚBLICA de Supabase (publishable). La seguridad la dan las
   reglas por filas (RLS) de la tabla support_requests: cada cliente solo ve y crea
   las suyas. Los administradores (tabla admins) tienen además el apartado
   «Administrador»: ven todas las solicitudes, responden y cambian el estado. */
(function () {
  "use strict";

  var SUPABASE_URL = "https://uxznpobdqueqeturrrmg.supabase.co";
  var SUPABASE_PUBLISHABLE_KEY = "sb_publishable_KPDPdPve0FSTFOkhrhn1Ug_li2Ip57m";
  var MIN_PASSWORD_LENGTH = 8;

  // Dominios de correos temporales o desechables que no se aceptan al registrarse.
  var DISPOSABLE_DOMAINS = [
    "mailinator.com", "guerrillamail.com", "guerrillamail.net", "sharklasers.com",
    "10minutemail.com", "10minutemail.net", "tempmail.com", "temp-mail.org",
    "tempmail.net", "tempmailo.com", "yopmail.com", "yopmail.net", "trashmail.com",
    "getnada.com", "nada.email", "dispostable.com", "maildrop.cc", "mailnesia.com",
    "throwawaymail.com", "fakeinbox.com", "mintemail.com", "emailondeck.com",
    "mohmal.com", "burnermail.io", "spamgourmet.com", "mailcatch.com",
    "moakt.com", "tmail.ws", "tmpmail.org", "tmpmail.net", "minuteinbox.com",
    "emailfake.com", "fakemail.net", "inboxkitten.com", "mail.tm", "mail.gw",
    "byom.de", "dropmail.me", "1secmail.com", "1secmail.net", "1secmail.org"
  ];

  var STATUS_LABELS = {
    recibida: "Recibida",
    en_proceso: "En proceso",
    resuelta: "Resuelta",
    cerrada: "Cerrada"
  };

  var client = null;
  var currentUser = null;
  var headerButton = null;
  var headerLabel = null;
  var dialog = null;
  var accountMenu = null;
  var isAdmin = false; // true si la cuenta es del equipo (admin o técnico)
  var staffRole = null; // "admin", "tecnico" o null

  /* ------------------------------------------------------------ utilidades */
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      if (key === "text") node.textContent = attrs[key];
      else if (key === "html") node.innerHTML = attrs[key];
      else if (key.indexOf("on") === 0) node.addEventListener(key.slice(2), attrs[key]);
      else node.setAttribute(key, attrs[key]);
    });
    (children || []).forEach(function (child) {
      if (child) node.appendChild(child);
    });
    return node;
  }

  function siteUrl(query) {
    // Vuelve a la misma página después de entrar con Google/Microsoft o verificar el correo.
    return location.origin + location.pathname + (query || "");
  }

  function displayName(user) {
    if (!user) return "";
    var meta = user.user_metadata || {};
    var name = meta.full_name || meta.name || "";
    if (!name && user.email) name = user.email.split("@")[0];
    return name;
  }

  function firstName(user) {
    return displayName(user).split(" ")[0] || "Mi cuenta";
  }

  function isDisposable(email) {
    var domain = (email.split("@")[1] || "").toLowerCase().trim();
    return DISPOSABLE_DOMAINS.indexOf(domain) !== -1;
  }

  function translateError(error) {
    var message = (error && (error.message || error.error_description)) || "";
    var code = (error && error.code) || "";
    if (/invalid login credentials/i.test(message) || code === "invalid_credentials")
      return "Correo o contraseña incorrectos.";
    if (/email not confirmed/i.test(message) || code === "email_not_confirmed")
      return "Aún no has verificado tu correo. Revisa tu bandeja de entrada (y la de correo no deseado) y abre el enlace que te enviamos.";
    if (/already registered|already been registered|user_already_exists/i.test(message + code))
      return "Ya existe una cuenta con ese correo. Inicia sesión o recupera tu contraseña.";
    if (/password should be at least|weak_password/i.test(message + code))
      return "La contraseña es muy débil. Usa al menos " + MIN_PASSWORD_LENGTH + " caracteres combinando letras y números.";
    if (/rate limit|over_email_send_rate_limit|too many/i.test(message + code))
      return "Se hicieron demasiados intentos. Espera unos minutos y vuelve a intentarlo.";
    if (/provider is not enabled|unsupported provider/i.test(message))
      return "Esta forma de entrar todavía no está activada. Por ahora usa tu correo y contraseña.";
    if (/email address not authorized/i.test(message))
      return "Todavía no podemos enviar correos de verificación. Intenta más tarde o escríbenos a diomedesjpp@hotmail.com.";
    if (/network|fetch/i.test(message))
      return "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.";
    return "Ocurrió un error inesperado. Inténtalo de nuevo en unos minutos.";
  }

  function formatDate(value) {
    try {
      return new Date(value).toLocaleString("es-CO", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit"
      });
    } catch (e) {
      return value;
    }
  }

  /* ------------------------------------------------------------ ventana (diálogo) */
  function buildDialog() {
    dialog = el("dialog", { class: "auth-dialog", "aria-labelledby": "auth-title" });
    dialog.addEventListener("click", function (event) {
      // Clic fuera de la caja: cerrar.
      if (event.target === dialog) dialog.close();
    });
    document.body.appendChild(dialog);
  }

  function openDialog(render) {
    if (!dialog) buildDialog();
    dialog.innerHTML = "";
    var box = el("div", { class: "auth-box" });
    box.appendChild(
      el("button", { type: "button", class: "auth-close", "aria-label": "Cerrar", text: "×", onclick: function () { dialog.close(); } })
    );
    render(box);
    dialog.appendChild(box);
    if (!dialog.open) dialog.showModal();
    var first = box.querySelector("input, button:not(.auth-close)");
    if (first) first.focus();
  }

  function statusLine(box) {
    var line = box.querySelector(".auth-status");
    if (!line) {
      line = el("p", { class: "auth-status", role: "status", "aria-live": "polite" });
      box.appendChild(line);
    }
    return function (kind, text) {
      line.className = "auth-status" + (kind ? " is-" + kind : "");
      line.textContent = text || "";
    };
  }

  function providerButton(provider, label, icon) {
    return el(
      "button",
      {
        type: "button",
        class: "auth-provider",
        onclick: function (event) {
          var button = event.currentTarget;
          button.disabled = true;
          var options = { redirectTo: siteUrl() };
          // Microsoft: pedir el correo para que la cuenta quede identificada.
          if (provider === "azure") options.scopes = "email";
          client.auth.signInWithOAuth({ provider: provider, options: options }).then(function (result) {
            if (result.error) {
              button.disabled = false;
              statusLine(button.closest(".auth-box"))("error", translateError(result.error));
            }
          });
        }
      },
      [el("span", { class: "auth-provider-icon", "aria-hidden": "true", html: icon }), el("span", { text: label })]
    );
  }

  var GOOGLE_ICON =
    '<svg viewBox="0 0 48 48" width="20" height="20"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  var MICROSOFT_ICON =
    '<svg viewBox="0 0 23 23" width="20" height="20"><path fill="#f35325" d="M1 1h10v10H1z"/><path fill="#81bc06" d="M12 1h10v10H12z"/><path fill="#05a6f0" d="M1 12h10v10H1z"/><path fill="#ffba08" d="M12 12h10v10H12z"/></svg>';

  function field(id, label, type, extra) {
    var input = el("input", Object.assign({ id: id, name: id, type: type, required: "" }, extra || {}));
    return el("div", { class: "auth-field" }, [el("label", { for: id, text: label }), input]);
  }

  function renderSignIn(box) {
    box.appendChild(el("h2", { id: "auth-title", text: "Iniciar sesión" }));
    box.appendChild(el("p", { class: "auth-lead", text: "Entra para ver el estado de tus solicitudes de soporte." }));
    box.appendChild(providerButton("google", "Continuar con Google", GOOGLE_ICON));
    box.appendChild(providerButton("azure", "Continuar con Microsoft", MICROSOFT_ICON));
    box.appendChild(el("p", { class: "auth-divider", text: "o con tu correo" }));

    var form = el("form", { class: "auth-form", novalidate: "" }, [
      field("auth-email", "Correo electrónico", "email", { autocomplete: "email" }),
      field("auth-password", "Contraseña", "password", { autocomplete: "current-password" }),
      el("button", { type: "submit", class: "auth-submit", text: "Iniciar sesión" })
    ]);
    box.appendChild(form);
    var setStatus = statusLine(box);

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var email = form.querySelector("#auth-email").value.trim();
      var password = form.querySelector("#auth-password").value;
      if (!email || !password) return setStatus("error", "Escribe tu correo y tu contraseña.");
      var submit = form.querySelector(".auth-submit");
      submit.disabled = true;
      setStatus("", "Entrando…");
      client.auth.signInWithPassword({ email: email, password: password }).then(function (result) {
        submit.disabled = false;
        if (result.error) return setStatus("error", translateError(result.error));
        dialog.close();
      });
    });

    box.appendChild(
      el("div", { class: "auth-links" }, [
        el("button", { type: "button", class: "auth-link", text: "¿Olvidaste tu contraseña?", onclick: function () { openDialog(renderForgot); } }),
        el("button", { type: "button", class: "auth-link", text: "Crear una cuenta", onclick: function () { openDialog(renderSignUp); } })
      ])
    );
  }

  function renderSignUp(box) {
    box.appendChild(el("h2", { id: "auth-title", text: "Crear una cuenta" }));
    box.appendChild(el("p", { class: "auth-lead", text: "Con Google o Microsoft tu cuenta queda lista al instante." }));
    box.appendChild(providerButton("google", "Registrarme con Google", GOOGLE_ICON));
    box.appendChild(providerButton("azure", "Registrarme con Microsoft", MICROSOFT_ICON));
    box.appendChild(el("p", { class: "auth-divider", text: "o con tu correo" }));

    var form = el("form", { class: "auth-form", novalidate: "" }, [
      field("auth-name", "Nombre completo", "text", { autocomplete: "name", maxlength: "100" }),
      field("auth-email", "Correo electrónico", "email", { autocomplete: "email" }),
      field("auth-password", "Contraseña (mínimo " + MIN_PASSWORD_LENGTH + " caracteres)", "password", {
        autocomplete: "new-password",
        minlength: String(MIN_PASSWORD_LENGTH)
      }),
      field("auth-password2", "Repite la contraseña", "password", { autocomplete: "new-password" }),
      el("button", { type: "submit", class: "auth-submit", text: "Crear cuenta" })
    ]);
    box.appendChild(form);
    box.appendChild(
      el("p", { class: "auth-note", text: "Te enviaremos un correo para verificar tu dirección. Tu cuenta se activa cuando abras el enlace." })
    );
    var setStatus = statusLine(box);

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var name = form.querySelector("#auth-name").value.trim();
      var email = form.querySelector("#auth-email").value.trim();
      var password = form.querySelector("#auth-password").value;
      var password2 = form.querySelector("#auth-password2").value;
      if (!name || !email || !password) return setStatus("error", "Completa todos los campos.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return setStatus("error", "Escribe un correo electrónico válido.");
      if (isDisposable(email)) return setStatus("error", "No aceptamos correos temporales. Usa tu correo personal o de trabajo.");
      if (password.length < MIN_PASSWORD_LENGTH)
        return setStatus("error", "La contraseña debe tener al menos " + MIN_PASSWORD_LENGTH + " caracteres.");
      if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(password) || !/\d/.test(password))
        return setStatus("error", "La contraseña debe combinar letras y números.");
      if (password !== password2) return setStatus("error", "Las contraseñas no coinciden.");

      var submit = form.querySelector(".auth-submit");
      submit.disabled = true;
      setStatus("", "Creando tu cuenta…");
      client.auth
        .signUp({
          email: email,
          password: password,
          options: { emailRedirectTo: siteUrl("?verificado=1"), data: { full_name: name } }
        })
        .then(function (result) {
          submit.disabled = false;
          if (result.error) return setStatus("error", translateError(result.error));
          // Si el correo ya existía, Supabase no lo dice (para no revelar cuentas):
          // devuelve un usuario sin identidades.
          var user = result.data && result.data.user;
          if (user && user.identities && user.identities.length === 0)
            return setStatus("error", "Ya existe una cuenta con ese correo. Inicia sesión o recupera tu contraseña.");
          openDialog(function (box2) {
            box2.appendChild(el("h2", { id: "auth-title", text: "Revisa tu correo" }));
            box2.appendChild(
              el("p", {
                class: "auth-lead",
                text: "Te enviamos un enlace de verificación a " + email + ". Ábrelo para activar tu cuenta. Si no lo ves en unos minutos, revisa la carpeta de correo no deseado."
              })
            );
            box2.appendChild(el("button", { type: "button", class: "auth-submit", text: "Entendido", onclick: function () { dialog.close(); } }));
          });
        });
    });

    box.appendChild(
      el("div", { class: "auth-links" }, [
        el("button", { type: "button", class: "auth-link", text: "Ya tengo cuenta: iniciar sesión", onclick: function () { openDialog(renderSignIn); } })
      ])
    );
  }

  function renderForgot(box) {
    box.appendChild(el("h2", { id: "auth-title", text: "Recuperar contraseña" }));
    box.appendChild(el("p", { class: "auth-lead", text: "Escribe tu correo y te enviaremos un enlace para crear una contraseña nueva." }));
    var form = el("form", { class: "auth-form", novalidate: "" }, [
      field("auth-email", "Correo electrónico", "email", { autocomplete: "email" }),
      el("button", { type: "submit", class: "auth-submit", text: "Enviar enlace" })
    ]);
    box.appendChild(form);
    var setStatus = statusLine(box);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var email = form.querySelector("#auth-email").value.trim();
      if (!email) return setStatus("error", "Escribe tu correo.");
      var submit = form.querySelector(".auth-submit");
      submit.disabled = true;
      client.auth.resetPasswordForEmail(email, { redirectTo: siteUrl() }).then(function (result) {
        submit.disabled = false;
        if (result.error) return setStatus("error", translateError(result.error));
        setStatus("ok", "Si existe una cuenta con ese correo, te llegará un enlace en unos minutos.");
      });
    });
    box.appendChild(
      el("div", { class: "auth-links" }, [
        el("button", { type: "button", class: "auth-link", text: "Volver a iniciar sesión", onclick: function () { openDialog(renderSignIn); } })
      ])
    );
  }

  function renderNewPassword(box) {
    box.appendChild(el("h2", { id: "auth-title", text: "Crea tu nueva contraseña" }));
    var form = el("form", { class: "auth-form", novalidate: "" }, [
      field("auth-password", "Contraseña nueva (mínimo " + MIN_PASSWORD_LENGTH + " caracteres)", "password", { autocomplete: "new-password" }),
      field("auth-password2", "Repite la contraseña", "password", { autocomplete: "new-password" }),
      el("button", { type: "submit", class: "auth-submit", text: "Guardar contraseña" })
    ]);
    box.appendChild(form);
    var setStatus = statusLine(box);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var password = form.querySelector("#auth-password").value;
      var password2 = form.querySelector("#auth-password2").value;
      if (password.length < MIN_PASSWORD_LENGTH || !/[A-Za-z]/.test(password) || !/\d/.test(password))
        return setStatus("error", "Usa al menos " + MIN_PASSWORD_LENGTH + " caracteres combinando letras y números.");
      if (password !== password2) return setStatus("error", "Las contraseñas no coinciden.");
      client.auth.updateUser({ password: password }).then(function (result) {
        if (result.error) return setStatus("error", translateError(result.error));
        setStatus("ok", "¡Listo! Tu contraseña fue actualizada.");
        setTimeout(function () { dialog.close(); }, 1500);
      });
    });
  }

  function renderMessage(title, text) {
    return function (box) {
      box.appendChild(el("h2", { id: "auth-title", text: title }));
      box.appendChild(el("p", { class: "auth-lead", text: text }));
      box.appendChild(el("button", { type: "button", class: "auth-submit", text: "Continuar", onclick: function () { dialog.close(); } }));
    };
  }

  /* ------------------------------------------------------------ Mis solicitudes */
  function renderRequests(box) {
    box.classList.add("auth-box--wide");
    box.appendChild(el("h2", { id: "auth-title", text: "Mis solicitudes" }));
    var list = el("div", { class: "requests-list", "aria-live": "polite" }, [el("p", { class: "auth-lead", text: "Cargando…" })]);
    box.appendChild(list);
    box.appendChild(
      el("div", { class: "auth-links" }, [
        el("a", { class: "auth-link", href: "soporte.html", text: "Crear una nueva solicitud" })
      ])
    );
    client
      .from("support_requests")
      .select("id, message, city, status, created_at, updated_at, support_replies (message, created_at)")
      .order("created_at", { ascending: false })
      .order("created_at", { referencedTable: "support_replies", ascending: true })
      .then(function (result) {
        list.innerHTML = "";
        if (result.error) {
          list.appendChild(el("p", { class: "auth-status is-error", text: translateError(result.error) }));
          return;
        }
        if (!result.data.length) {
          list.appendChild(
            el("p", { class: "auth-lead", text: "Aún no tienes solicitudes. Cuando envíes una desde la página Soporte con tu sesión iniciada, aparecerá aquí con su estado." })
          );
          return;
        }
        result.data.forEach(function (item) {
          list.appendChild(
            el("article", { class: "request-card" }, [
              el("div", { class: "request-head" }, [
                el("span", { class: "request-status is-" + item.status, text: STATUS_LABELS[item.status] || item.status }),
                el("time", { datetime: item.created_at, text: formatDate(item.created_at) })
              ]),
              el("p", { class: "request-message", text: item.message }),
              el("p", { class: "request-meta", text: item.city ? "Ciudad: " + item.city : "" })
            ].concat(
              (item.support_replies || []).map(function (answer) {
                return el("div", { class: "request-reply" }, [
                  el("p", { class: "request-reply-head", text: "Respuesta de Infinity Systems · " + formatDate(answer.created_at) }),
                  el("p", { class: "request-reply-text", text: answer.message })
                ]);
              })
            ))
          );
        });
      });
  }

  /* ------------------------------------------------------------ Administrador */
  // Solo lo ven las cuentas de la tabla admins. Aunque alguien forzara la vista,
  // la base de datos (RLS) no le entregaría solicitudes ajenas ni le dejaría responder.
  // Tiene dos pestañas: «Solicitudes» (responder, cambiar estado y prioridad, con
  // relojes en vivo) y «Tablero» (monitoreo en vivo, resultados del mes y tiempos objetivo).
  var PRIORITY_LABELS = { critica: "Crítica", alta: "Alta", media: "Media", baja: "Baja" };
  var PRIORITY_ORDER = ["critica", "alta", "media", "baja"];
  var OPEN_STATUSES = ["recibida", "en_proceso"];
  var DONE_STATUSES = ["resuelta", "cerrada"];
  var RISK_RATIO = 0.75; // desde el 75 % del tiempo objetivo se marca «En riesgo»
  var SLA_LEVELS = {
    ok: { icon: "●", label: "A tiempo" },
    risk: { icon: "▲", label: "En riesgo" },
    late: { icon: "✕", label: "Vencido" }
  };
  var adminState = { tab: "solicitudes", filter: "abiertas", search: "", rows: [], policies: {}, staff: [], month: null };
  var clockTimer = null;

  // ¿La cuenta es del equipo? Lee su fila en la tabla staff (admin o técnico).
  function checkAdmin() {
    if (!currentUser) {
      isAdmin = false;
      staffRole = null;
      return Promise.resolve(false);
    }
    return client
      .from("staff")
      .select("role")
      .eq("user_id", currentUser.id)
      .maybeSingle()
      .then(function (result) {
        staffRole = result.data && !result.error ? result.data.role : null;
        isAdmin = !!staffRole;
        if (accountMenu) paintAdminMenuItem();
        return isAdmin;
      });
  }

  function panelTitle() {
    return staffRole === "admin" ? "Administrador" : "Panel técnico";
  }

  function paintAdminMenuItem() {
    var item = accountMenu.querySelector(".account-menu-admin");
    item.hidden = !isAdmin;
    item.textContent = panelTitle();
  }

  function staffName(userId) {
    var member = adminState.staff.filter(function (m) { return m.user_id === userId; })[0];
    return member ? member.display_name : "Equipo";
  }

  /* ---- tiempos */
  function ms(value) {
    return new Date(value).getTime();
  }

  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }

  // Reloj: 05:12:33 o «2 d 05:12:33».
  function clockText(milliseconds) {
    var total = Math.floor(Math.abs(milliseconds) / 1000);
    var days = Math.floor(total / 86400);
    var hours = Math.floor((total % 86400) / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var seconds = total % 60;
    return (days ? days + " d " : "") + pad(hours) + ":" + pad(minutes) + ":" + pad(seconds);
  }

  // Duración legible: «3 h 12 min», «2 d 4 h», «45 min».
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

  function hoursText(minutes) {
    return minutes % 60 === 0 ? minutes / 60 + " h" : durationText(minutes * 60000);
  }

  // Calcula los tiempos de una solicitud con su historial y su prioridad.
  function ticketTimes(row) {
    var policy = adminState.policies[row.priority] || adminState.policies.media || { response_minutes: 480, resolution_minutes: 4320 };
    var created = ms(row.created_at);
    var history = (row.support_status_history || []).slice().sort(function (a, b) { return ms(a.changed_at) - ms(b.changed_at); });
    var firstResponse = null;
    history.forEach(function (h) {
      if (h.to_status !== "recibida" && firstResponse === null) firstResponse = ms(h.changed_at);
    });
    (row.support_replies || []).forEach(function (r) {
      var t = ms(r.created_at);
      if (firstResponse === null || t < firstResponse) firstResponse = t;
    });
    var resolved = null;
    if (DONE_STATUSES.indexOf(row.status) !== -1) {
      for (var i = history.length - 1; i >= 0; i--) {
        if (DONE_STATUSES.indexOf(history[i].to_status) === -1) break;
        resolved = ms(history[i].changed_at);
      }
      if (resolved === null) resolved = ms(row.updated_at || row.created_at);
    }
    var last = history[history.length - 1];
    return {
      policy: policy,
      created: created,
      history: history,
      firstResponse: firstResponse,
      resolved: resolved,
      statusSince: last ? ms(last.changed_at) : created,
      responseDue: created + policy.response_minutes * 60000,
      resolutionDue: created + policy.resolution_minutes * 60000,
      responseMet: firstResponse === null ? null : firstResponse <= created + policy.response_minutes * 60000,
      resolutionMet: resolved === null ? null : resolved <= created + policy.resolution_minutes * 60000
    };
  }

  // ¿Qué reloj manda ahora? Recibida → tiempo para atender; en proceso → para resolver.
  function activeTarget(row, times) {
    if (row.status === "recibida") return { kind: "Atender", start: times.created, due: times.responseDue };
    if (row.status === "en_proceso") return { kind: "Resolver", start: times.created, due: times.resolutionDue };
    return null;
  }

  function slaLevel(target, now) {
    var ratio = (now - target.start) / (target.due - target.start);
    if (ratio >= 1) return "late";
    if (ratio >= RISK_RATIO) return "risk";
    return "ok";
  }

  // Elemento de reloj que se actualiza cada segundo (ver tickClocks).
  function clockNode(row, times, compact) {
    var target = activeTarget(row, times);
    if (!target) {
      var met = times.resolutionMet;
      return el("div", { class: "sla-clock is-done" + (met ? " is-ok" : " is-late") }, [
        el("span", { class: "sla-badge", text: (met ? "✓ Dentro del tiempo" : "✕ Fuera de tiempo") }),
        el("span", { class: "sla-time", text: "Solucionada en " + durationText(times.resolved - times.created) })
      ]);
    }
    var node = el("div", {
      class: "sla-clock" + (compact ? " is-compact" : ""),
      "data-start": String(target.start),
      "data-due": String(target.due),
      "data-since": String(times.statusSince),
      "data-kind": target.kind
    }, [
      el("span", { class: "sla-badge" }),
      el("span", { class: "sla-label" }),
      el("span", { class: "sla-time" }),
      el("span", { class: "sla-bar", "aria-hidden": "true" }, [el("span", { class: "sla-bar-fill" })]),
      compact ? null : el("span", { class: "sla-since" })
    ]);
    paintClock(node, Date.now());
    return node;
  }

  function paintClock(node, now) {
    var start = +node.getAttribute("data-start");
    var due = +node.getAttribute("data-due");
    var since = +node.getAttribute("data-since");
    var level = slaLevel({ start: start, due: due }, now);
    var left = due - now;
    node.classList.remove("is-ok", "is-risk", "is-late");
    node.classList.add("is-" + level);
    node.querySelector(".sla-badge").textContent = SLA_LEVELS[level].icon + " " + SLA_LEVELS[level].label;
    node.querySelector(".sla-label").textContent = left >= 0 ? node.getAttribute("data-kind") + " en" : "Vencido hace";
    node.querySelector(".sla-time").textContent = clockText(left);
    node.querySelector(".sla-bar-fill").style.width = Math.min(100, Math.max(0, ((now - start) / (due - start)) * 100)) + "%";
    var sinceNode = node.querySelector(".sla-since");
    if (sinceNode) sinceNode.textContent = "En este estado: " + durationText(now - since);
  }

  function tickClocks() {
    if (!dialog || !dialog.open) {
      stopClocks();
      return;
    }
    var now = Date.now();
    Array.prototype.forEach.call(dialog.querySelectorAll(".sla-clock[data-due]"), function (node) {
      paintClock(node, now);
    });
    Array.prototype.forEach.call(dialog.querySelectorAll("[data-live-count]"), function (node) {
      node.textContent = String(liveCounts(now)[node.getAttribute("data-live-count")]);
    });
  }

  function startClocks() {
    stopClocks();
    clockTimer = setInterval(tickClocks, 1000);
  }

  function stopClocks() {
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = null;
  }

  function liveCounts(now) {
    var counts = { abiertas: 0, ok: 0, risk: 0, late: 0 };
    adminState.rows.forEach(function (row) {
      var target = activeTarget(row, ticketTimes(row));
      if (!target) return;
      counts.abiertas++;
      counts[slaLevel(target, now)]++;
    });
    return counts;
  }

  // Las abiertas más urgentes primero; luego las cerradas, de la más reciente a la más antigua.
  function urgencySort(a, b) {
    var ta = activeTarget(a, ticketTimes(a));
    var tb = activeTarget(b, ticketTimes(b));
    if (ta && tb) return ta.due - tb.due;
    if (ta) return -1;
    if (tb) return 1;
    return ms(b.created_at) - ms(a.created_at);
  }

  /* ---- pestaña Solicitudes */
  function contactLinks(item) {
    var links = [el("a", { href: "mailto:" + item.email, text: item.email })];
    if (item.phone) {
      var digits = item.phone.replace(/\D/g, "");
      links.push(el("span", { text: " · " }));
      links.push(el("a", { href: "tel:+" + digits, text: item.phone }));
      links.push(el("span", { text: " · " }));
      links.push(el("a", { href: "https://wa.me/" + digits, target: "_blank", rel: "noopener", text: "WhatsApp" }));
    }
    return el("p", { class: "admin-contact" }, links);
  }

  function optionsSelect(labels, order, current, ariaLabel) {
    var select = el("select", { class: "admin-select", "aria-label": ariaLabel });
    order.forEach(function (key) {
      var option = el("option", { value: key, text: labels[key] });
      if (key === current) option.selected = true;
      select.appendChild(option);
    });
    return select;
  }

  function adminCard(item, refresh) {
    var times = ticketTimes(item);
    var place = [item.city, item.neighborhood, item.address].filter(Boolean).join(" · ");
    var replies = (item.support_replies || []).map(function (answer) {
      return el("div", { class: "request-reply" }, [
        el("p", {
          class: "request-reply-head",
          text: "Respuesta de " + staffName(answer.author_id) + " · " + formatDate(answer.created_at) + (answer.email_sent ? " · correo enviado" : " · correo no enviado")
        }),
        el("p", { class: "request-reply-text", text: answer.message })
      ]);
    });

    var textarea = el("textarea", { class: "admin-reply-input", rows: "3", placeholder: "Escribe la respuesta para el cliente (opcional)…", "aria-label": "Respuesta para el cliente" });
    // Al responder una solicitud nueva, se propone pasarla a «En proceso».
    var select = optionsSelect(STATUS_LABELS, Object.keys(STATUS_LABELS), item.status === "recibida" ? "en_proceso" : item.status, "Estado de la solicitud");
    var prioritySelect = optionsSelect(PRIORITY_LABELS, PRIORITY_ORDER, item.priority, "Prioridad");
    var assignLabels = { "": "Sin asignar" };
    var assignOrder = [""];
    adminState.staff.forEach(function (m) {
      assignLabels[m.user_id] = m.display_name + (m.role === "admin" ? " (admin)" : "");
      assignOrder.push(m.user_id);
    });
    var assignSelect = optionsSelect(assignLabels, assignOrder, item.assigned_to || "", "Técnico asignado");
    var button = el("button", { type: "submit", class: "auth-submit admin-save", text: "Guardar cambios" });
    var status = el("p", { class: "auth-status", role: "status", "aria-live": "polite" });
    textarea.addEventListener("input", function () {
      button.textContent = textarea.value.trim() ? "Enviar respuesta" : "Guardar cambios";
    });

    var form = el("form", { class: "admin-actions" }, [
      textarea,
      el("div", { class: "admin-actions-row" }, [
        el("label", { class: "admin-label", text: "Prioridad:" }),
        prioritySelect,
        el("label", { class: "admin-label", text: "Estado:" }),
        select
      ]),
      el("div", { class: "admin-actions-row" }, [
        el("label", { class: "admin-label", text: "Técnico:" }),
        assignSelect
      ]),
      button,
      status
    ]);

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var text = textarea.value.trim();
      var changes = {};
      if (select.value !== item.status) changes.status = select.value;
      if (prioritySelect.value !== item.priority) changes.priority = prioritySelect.value;
      if (assignSelect.value !== (item.assigned_to || "")) changes.assigned_to = assignSelect.value || null;
      if (!text && !Object.keys(changes).length) {
        status.className = "auth-status is-error";
        status.textContent = "No hay cambios: escribe una respuesta o cambia el estado, la prioridad o el técnico.";
        return;
      }
      button.disabled = true;
      status.className = "auth-status";
      status.textContent = "Guardando…";

      var steps = Promise.resolve(null);
      if (Object.keys(changes).length) {
        steps = steps.then(function () {
          return client.from("support_requests").update(changes).eq("id", item.id).then(function (result) {
            if (result.error) throw result.error;
          });
        });
      }
      if (text) {
        steps = steps.then(function () {
          return client
            .from("support_replies")
            .insert({ request_id: item.id, message: text })
            .select("id")
            .single()
            .then(function (result) {
              if (result.error) throw result.error;
              return client.functions.invoke("notify-client", { body: { reply_id: result.data.id } }).then(function (sent) {
                return sent.data && sent.data.sent ? "sent" : "not_sent";
              });
            });
        });
      }
      steps
        .then(function (mail) {
          refresh(
            mail === "not_sent"
              ? "Respuesta guardada. El cliente la verá en «Mis solicitudes», pero el correo de aviso no se pudo enviar."
              : mail === "sent"
              ? "Respuesta enviada al cliente por correo y guardada."
              : "Cambios guardados."
          );
        })
        .catch(function (error) {
          button.disabled = false;
          status.className = "auth-status is-error";
          status.textContent = translateError(error);
        });
    });

    return el("article", { class: "request-card admin-card" }, [
      el("div", { class: "request-head" }, [
        el("span", { class: "request-status is-" + item.status, text: STATUS_LABELS[item.status] || item.status }),
        el("span", { class: "priority-tag is-" + item.priority, text: "Prioridad " + (PRIORITY_LABELS[item.priority] || item.priority) }),
        el("span", { class: "assigned-tag", text: item.assigned_to ? "👤 " + staffName(item.assigned_to) : "Sin asignar" }),
        el("time", { datetime: item.created_at, text: formatDate(item.created_at) })
      ]),
      clockNode(item, times, false),
      el("p", { class: "admin-client", text: (item.first_name + " " + item.last_name).trim() }),
      contactLinks(item),
      place ? el("p", { class: "request-meta", text: place }) : null,
      el("p", { class: "request-message", text: item.message })
    ].concat(replies, [form]));
  }

  function renderRequestsTab(container, load) {
    var filters = el("div", { class: "admin-filters", role: "group", "aria-label": "Filtrar por estado" });
    var search = el("input", { type: "search", class: "admin-search", placeholder: "Buscar por nombre, correo, ciudad o mensaje…", "aria-label": "Buscar solicitudes", value: adminState.search });
    var list = el("div", { class: "requests-list admin-list", "aria-live": "polite" });
    container.appendChild(filters);
    container.appendChild(search);
    container.appendChild(list);

    function matches(row, key) {
      if (key === "todas") return true;
      if (key === "abiertas") return OPEN_STATUSES.indexOf(row.status) !== -1;
      if (key === "mias") return row.assigned_to === currentUser.id && OPEN_STATUSES.indexOf(row.status) !== -1;
      return row.status === key;
    }

    function paintFilters() {
      filters.innerHTML = "";
      [["mias", "Asignadas a mí"], ["abiertas", "Abiertas"], ["todas", "Todas"]]
        .concat(Object.keys(STATUS_LABELS).map(function (key) { return [key, STATUS_LABELS[key]]; }))
        .forEach(function (pair) {
          var count = adminState.rows.filter(function (row) { return matches(row, pair[0]); }).length;
          filters.appendChild(
            el("button", {
              type: "button",
              class: "admin-filter" + (adminState.filter === pair[0] ? " is-active" : ""),
              "aria-pressed": adminState.filter === pair[0] ? "true" : "false",
              text: pair[1] + " (" + count + ")",
              onclick: function () {
                adminState.filter = pair[0];
                paintFilters();
                paintList();
              }
            })
          );
        });
    }

    function paintList() {
      list.innerHTML = "";
      var term = adminState.search.toLowerCase();
      var rows = adminState.rows
        .filter(function (row) {
          if (!matches(row, adminState.filter)) return false;
          if (!term) return true;
          return [row.first_name, row.last_name, row.email, row.phone, row.city, row.neighborhood, row.message]
            .join(" ")
            .toLowerCase()
            .indexOf(term) !== -1;
        })
        .sort(urgencySort);
      if (!rows.length) {
        list.appendChild(el("p", { class: "auth-lead", text: "No hay solicitudes con este filtro." }));
        return;
      }
      rows.forEach(function (row) {
        list.appendChild(adminCard(row, load));
      });
    }

    search.addEventListener("input", function () {
      adminState.search = search.value;
      paintList();
    });
    paintFilters();
    paintList();
  }

  /* ---- pestaña Tablero */
  function monthKey(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1);
  }

  function monthRange(key) {
    var parts = key.split("-");
    var start = new Date(+parts[0], +parts[1] - 1, 1);
    var end = new Date(+parts[0], +parts[1], 1);
    return { start: start.getTime(), end: end.getTime(), days: Math.round((end - start) / 86400000) };
  }

  function previousMonth(key) {
    var parts = key.split("-");
    return monthKey(new Date(+parts[0], +parts[1] - 2, 1));
  }

  function monthName(key) {
    var parts = key.split("-");
    return new Date(+parts[0], +parts[1] - 1, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
  }

  function average(values) {
    if (!values.length) return null;
    return values.reduce(function (a, b) { return a + b; }, 0) / values.length;
  }

  function percent(part, total) {
    return total ? Math.round((part / total) * 100) : null;
  }

  // Resultados de un mes (solicitudes que llegaron ese mes).
  function monthStats(key) {
    var range = monthRange(key);
    var now = Date.now();
    var rows = adminState.rows.filter(function (row) {
      var t = ms(row.created_at);
      return t >= range.start && t < range.end;
    });
    var stats = {
      rows: rows,
      total: rows.length,
      byStatus: {},
      byPriority: {},
      byDay: [],
      responseTimes: [],
      resolutionTimes: [],
      responseMet: 0,
      responseMeasured: 0,
      resolutionMet: 0,
      resolutionMeasured: 0,
      timeInStatus: {}
    };
    for (var d = 0; d < range.days; d++) stats.byDay.push(0);
    Object.keys(STATUS_LABELS).forEach(function (k) { stats.byStatus[k] = 0; stats.timeInStatus[k] = []; });
    PRIORITY_ORDER.forEach(function (k) { stats.byPriority[k] = 0; });

    rows.forEach(function (row) {
      var times = ticketTimes(row);
      stats.byStatus[row.status] = (stats.byStatus[row.status] || 0) + 1;
      stats.byPriority[row.priority] = (stats.byPriority[row.priority] || 0) + 1;
      stats.byDay[new Date(times.created).getDate() - 1]++;
      // Atención: cuenta si ya se atendió o si ya venció sin atenderse.
      if (times.firstResponse !== null) {
        stats.responseTimes.push(times.firstResponse - times.created);
        stats.responseMeasured++;
        if (times.responseMet) stats.responseMet++;
      } else if (now > times.responseDue) {
        stats.responseMeasured++;
      }
      if (times.resolved !== null) {
        stats.resolutionTimes.push(times.resolved - times.created);
        stats.resolutionMeasured++;
        if (times.resolutionMet) stats.resolutionMet++;
      } else if (now > times.resolutionDue) {
        stats.resolutionMeasured++;
      }
      // Tiempo en cada estado (del historial).
      times.history.forEach(function (h, i) {
        var next = times.history[i + 1];
        if (DONE_STATUSES.indexOf(h.to_status) !== -1) return; // los estados finales no «corren»
        var end = next ? ms(next.changed_at) : now;
        if (stats.timeInStatus[h.to_status]) stats.timeInStatus[h.to_status].push(end - ms(h.changed_at));
      });
    });
    stats.resolvedCount = stats.byStatus.resuelta + stats.byStatus.cerrada;
    stats.avgResponse = average(stats.responseTimes);
    stats.avgResolution = average(stats.resolutionTimes);
    stats.responsePct = percent(stats.responseMet, stats.responseMeasured);
    stats.resolutionPct = percent(stats.resolutionMet, stats.resolutionMeasured);
    return stats;
  }

  function statTile(label, value, detail, extra) {
    return el("div", Object.assign({ class: "stat-tile" }, extra || {}), [
      el("p", { class: "stat-label", text: label }),
      el("p", { class: "stat-value", text: value }),
      detail ? el("p", { class: "stat-detail", text: detail }) : null
    ]);
  }

  function liveTile(label, key, level, now) {
    var tile = statTile(label, String(liveCounts(now)[key]), null, { class: "stat-tile" + (level ? " is-" + level : "") });
    tile.querySelector(".stat-value").setAttribute("data-live-count", key);
    if (level) tile.querySelector(".stat-label").textContent = SLA_LEVELS[level].icon + " " + label;
    return tile;
  }

  // Comparación con el mes anterior: «▲ 3 vs. octubre».
  // neutral: solo dice si subió o bajó (por ejemplo, la cantidad de solicitudes).
  function deltaText(current, previous, prevKey, suffix, neutral) {
    if (current == null || previous == null) return "Sin datos del mes anterior";
    var diff = current - previous;
    if (Math.abs(diff) < 0.5) return "Igual que " + monthName(prevKey).split(" ")[0];
    var verdict = neutral ? "" : diff > 0 ? " (mejor)" : " (peor)";
    return (diff > 0 ? "▲ " : "▼ ") + Math.abs(Math.round(diff)) + (suffix || "") + " vs. " + monthName(prevKey).split(" ")[0] + verdict;
  }

  // Barras horizontales con etiqueta y valor a la vista (sin depender del color).
  function barList(title, items, formatter, itemFormatter) {
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    return el("section", { class: "chart-card" }, [
      el("h3", { class: "chart-title", text: title }),
      el("div", { class: "bar-list" }, items.map(function (item) {
        var shown = itemFormatter ? itemFormatter(item) : formatter ? formatter(item.value) : String(item.value);
        return el("div", { class: "bar-row", title: item.label + ": " + shown }, [
          el("span", { class: "bar-name", text: item.label }),
          el("span", { class: "bar-track" }, [
            el("span", { class: "bar-fill", style: "width:" + (item.value / max) * 100 + "%;background:" + item.color })
          ]),
          el("span", { class: "bar-value", text: shown })
        ]);
      }))
    ]);
  }

  // Columnas por día del mes, un solo color; el valor sale al pasar el mouse.
  function dayColumns(title, counts, key) {
    var max = Math.max.apply(null, counts.concat([1]));
    var parts = key.split("-");
    return el("section", { class: "chart-card chart-card--wide" }, [
      el("h3", { class: "chart-title", text: title }),
      el("div", { class: "day-columns", role: "img", "aria-label": title + ": " + counts.reduce(function (a, b) { return a + b; }, 0) + " en total" },
        counts.map(function (count, i) {
          var label = new Date(+parts[0], +parts[1] - 1, i + 1).toLocaleDateString("es-CO", { weekday: "short", day: "numeric" });
          return el("span", { class: "day-col", title: label + ": " + count + (count === 1 ? " solicitud" : " solicitudes") }, [
            el("span", { class: "day-col-fill", style: "height:" + (count ? Math.max(4, (count / max) * 100) : 0) + "%" })
          ]);
        })
      ),
      el("div", { class: "day-axis" }, [el("span", { text: "1" }), el("span", { text: String(Math.ceil(counts.length / 2)) }), el("span", { text: String(counts.length) })])
    ]);
  }

  function downloadMonthCsv(key) {
    var stats = monthStats(key);
    var header = ["Fecha", "Cliente", "Correo", "Ciudad", "Prioridad", "Estado", "Primera atención", "Atención a tiempo", "Tiempo de solución", "Solución a tiempo"];
    var lines = [header].concat(
      stats.rows.map(function (row) {
        var t = ticketTimes(row);
        return [
          formatDate(row.created_at),
          (row.first_name + " " + row.last_name).trim(),
          row.email,
          row.city,
          PRIORITY_LABELS[row.priority],
          STATUS_LABELS[row.status],
          t.firstResponse === null ? "Pendiente" : durationText(t.firstResponse - t.created),
          t.responseMet === null ? "—" : t.responseMet ? "Sí" : "No",
          t.resolved === null ? "Pendiente" : durationText(t.resolved - t.created),
          t.resolutionMet === null ? "—" : t.resolutionMet ? "Sí" : "No"
        ];
      })
    );
    var csv = "﻿" + lines.map(function (line) {
      return line.map(function (cell) { return '"' + String(cell == null ? "" : cell).replace(/"/g, '""') + '"'; }).join(";");
    }).join("\r\n");
    var link = el("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })), download: "informe-soporte-" + key + ".csv" });
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function slaSettings(load) {
    var rows = PRIORITY_ORDER.map(function (key) {
      var policy = adminState.policies[key] || { response_minutes: 60, resolution_minutes: 240 };
      return {
        key: key,
        response: el("input", { type: "number", min: "0.25", step: "0.25", class: "admin-select sla-input", value: String(policy.response_minutes / 60), "aria-label": "Horas para atender, prioridad " + PRIORITY_LABELS[key] }),
        resolution: el("input", { type: "number", min: "0.25", step: "0.25", class: "admin-select sla-input", value: String(policy.resolution_minutes / 60), "aria-label": "Horas para resolver, prioridad " + PRIORITY_LABELS[key] })
      };
    });
    var canEdit = staffRole === "admin";
    if (!canEdit) rows.forEach(function (r) { r.response.disabled = true; r.resolution.disabled = true; });
    var status = el("p", { class: "auth-status", role: "status", "aria-live": "polite" });
    var button = canEdit
      ? el("button", { type: "submit", class: "auth-submit admin-save", text: "Guardar tiempos" })
      : el("p", { class: "stat-detail", text: "Solo un administrador puede cambiar estos tiempos." });
    var form = el("form", { class: "chart-card chart-card--wide sla-settings" }, [
      el("h3", { class: "chart-title", text: "Tiempos objetivo por prioridad (en horas)" }),
      el("p", { class: "stat-detail", text: "Se cuentan desde que llega la solicitud. «Atender» termina al responder o pasarla a En proceso; «Resolver», al marcarla Resuelta o Cerrada." }),
      el("table", { class: "sla-table" }, [
        el("thead", {}, [el("tr", {}, [el("th", { text: "Prioridad" }), el("th", { text: "Atender en" }), el("th", { text: "Resolver en" })])]),
        el("tbody", {}, rows.map(function (r) {
          return el("tr", {}, [
            el("td", {}, [el("span", { class: "priority-tag is-" + r.key, text: PRIORITY_LABELS[r.key] })]),
            el("td", {}, [r.response]),
            el("td", {}, [r.resolution])
          ]);
        }))
      ]),
      button,
      status
    ]);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var invalid = rows.some(function (r) {
        return !(+r.response.value > 0) || !(+r.resolution.value > 0) || +r.resolution.value < +r.response.value;
      });
      if (invalid) {
        status.className = "auth-status is-error";
        status.textContent = "Revisa los valores: deben ser mayores que cero y «Resolver» no puede ser menor que «Atender».";
        return;
      }
      button.disabled = true;
      status.className = "auth-status";
      status.textContent = "Guardando…";
      Promise.all(rows.map(function (r) {
        return client.from("support_sla_policies").update({
          response_minutes: Math.round(+r.response.value * 60),
          resolution_minutes: Math.round(+r.resolution.value * 60)
        }).eq("priority", r.key).then(function (result) {
          if (result.error) throw result.error;
        });
      }))
        .then(function () { load("Tiempos objetivo actualizados."); })
        .catch(function (error) {
          button.disabled = false;
          status.className = "auth-status is-error";
          status.textContent = translateError(error);
        });
    });
    return form;
  }

  function renderDashboardTab(container, load) {
    var now = Date.now();
    if (!adminState.month) adminState.month = monthKey(new Date());
    var key = adminState.month;
    var prevKey = previousMonth(key);
    var stats = monthStats(key);
    var prev = monthStats(prevKey);

    // 1. Monitoreo en vivo.
    container.appendChild(el("h3", { class: "dash-heading", text: "En vivo" }));
    container.appendChild(el("div", { class: "stat-grid" }, [
      liveTile("Abiertas", "abiertas", null, now),
      liveTile("A tiempo", "ok", "ok", now),
      liveTile("En riesgo", "risk", "risk", now),
      liveTile("Vencidas", "late", "late", now)
    ]));
    var urgent = adminState.rows.filter(function (row) { return OPEN_STATUSES.indexOf(row.status) !== -1; }).sort(urgencySort).slice(0, 8);
    container.appendChild(el("section", { class: "chart-card chart-card--wide" }, [
      el("h3", { class: "chart-title", text: "Próximas a vencer" }),
      urgent.length
        ? el("div", { class: "monitor-list" }, urgent.map(function (row) {
            return el("div", { class: "monitor-row" }, [
              el("span", { class: "priority-tag is-" + row.priority, text: PRIORITY_LABELS[row.priority] }),
              el("span", { class: "monitor-name", text: (row.first_name + " " + row.last_name).trim() + " · " + row.city }),
              el("span", { class: "request-status is-" + row.status, text: STATUS_LABELS[row.status] }),
              clockNode(row, ticketTimes(row), true)
            ]);
          }))
        : el("p", { class: "stat-detail", text: "No hay solicitudes abiertas. 🎉" })
    ]));

    // 2. Resultados del mes.
    var monthInput = el("input", { type: "month", class: "admin-select month-input", value: key, max: monthKey(new Date()), "aria-label": "Mes del informe" });
    monthInput.addEventListener("change", function () {
      if (!monthInput.value) return;
      adminState.month = monthInput.value;
      load();
    });
    container.appendChild(el("div", { class: "dash-month-bar" }, [
      el("h3", { class: "dash-heading", text: "Resultados de " + monthName(key) }),
      monthInput,
      el("button", { type: "button", class: "admin-filter", text: "Descargar informe (Excel/CSV)", onclick: function () { downloadMonthCsv(key); } })
    ]));
    container.appendChild(el("div", { class: "stat-grid" }, [
      statTile("Solicitudes recibidas", String(stats.total), deltaText(stats.total, prev.total, prevKey, "", true)),
      statTile("Solucionadas", String(stats.resolvedCount), stats.total ? percent(stats.resolvedCount, stats.total) + " % del mes" : "—"),
      statTile("Atendidas a tiempo", stats.responsePct == null ? "—" : stats.responsePct + " %", deltaText(stats.responsePct, prev.responsePct, prevKey, " pts", false)),
      statTile("Solucionadas a tiempo", stats.resolutionPct == null ? "—" : stats.resolutionPct + " %", deltaText(stats.resolutionPct, prev.resolutionPct, prevKey, " pts", false)),
      statTile("Promedio para atender", durationText(stats.avgResponse), stats.avgResponse == null || prev.avgResponse == null ? "Sin datos del mes anterior" : "Mes anterior: " + durationText(prev.avgResponse)),
      statTile("Promedio para solucionar", durationText(stats.avgResolution), stats.avgResolution == null || prev.avgResolution == null ? "Sin datos del mes anterior" : "Mes anterior: " + durationText(prev.avgResolution))
    ]));

    container.appendChild(el("div", { class: "chart-grid" }, [
      dayColumns("Solicitudes por día", stats.byDay, key),
      barList("Por estado", Object.keys(STATUS_LABELS).map(function (k) {
        return { label: STATUS_LABELS[k], value: stats.byStatus[k] || 0, color: { recibida: "#C5E8FF", en_proceso: "#1E9BFF", resuelta: "#8BDB8B", cerrada: "#9BA699" }[k] };
      })),
      barList("Por prioridad", PRIORITY_ORDER.map(function (k) {
        return { label: PRIORITY_LABELS[k], value: stats.byPriority[k] || 0, color: "#FF6044" };
      })),
      barList("Asignadas por técnico (resueltas / total)", adminState.staff.map(function (m) {
        var mine = stats.rows.filter(function (r) { return r.assigned_to === m.user_id; });
        var done = mine.filter(function (r) { return DONE_STATUSES.indexOf(r.status) !== -1; }).length;
        return { label: m.display_name, value: mine.length, done: done, color: "#1E9BFF" };
      }).concat([{
        label: "Sin asignar",
        value: stats.rows.filter(function (r) { return !r.assigned_to; }).length,
        color: "#484D47"
      }]), null, function (item) { return item.done == null ? String(item.value) : item.done + " / " + item.value; }),
      barList("Tiempo promedio en cada estado", OPEN_STATUSES.map(function (k) {
        return { label: STATUS_LABELS[k], value: average(stats.timeInStatus[k]) || 0, color: "#58AFDB" };
      }), function (v) { return v ? durationText(v) : "—"; })
    ]));

    // 3. Configuración de tiempos.
    container.appendChild(slaSettings(load));
  }

  /* ---- pestaña Equipo (solo administradores) */
  function renderTeamTab(container, load) {
    container.appendChild(el("p", { class: "auth-lead", text: "Las personas del equipo entran al panel desde el menú de su nombre. Los técnicos atienden solicitudes y ven el tablero; los administradores además gestionan el equipo y los tiempos objetivo. Antes de agregar a alguien, debe crear su cuenta en el sitio y verificar su correo." }));

    var email = el("input", { type: "email", class: "admin-search", placeholder: "Correo de la cuenta (ej. tecnico@gmail.com)", "aria-label": "Correo de la persona", required: "" });
    var role = optionsSelect({ tecnico: "Técnico", admin: "Administrador" }, ["tecnico", "admin"], "tecnico", "Rol");
    var button = el("button", { type: "submit", class: "auth-submit admin-save", text: "Agregar al equipo" });
    var status = el("p", { class: "auth-status", role: "status", "aria-live": "polite" });
    var form = el("form", { class: "chart-card chart-card--wide team-form" }, [
      el("h3", { class: "chart-title", text: "Agregar a una persona" }),
      el("div", { class: "admin-actions-row" }, [email, role, button]),
      status
    ]);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      button.disabled = true;
      status.className = "auth-status";
      status.textContent = "Guardando…";
      client.rpc("staff_upsert", { p_email: email.value, p_role: role.value }).then(function (result) {
        button.disabled = false;
        if (result.error) {
          status.className = "auth-status is-error";
          status.textContent = /no existe|verificado|propio|solo un administrador/i.test(result.error.message) ? result.error.message + "." : translateError(result.error);
          return;
        }
        load(result.data.display_name + " ahora es " + (result.data.role === "admin" ? "administrador." : "técnico."));
      });
    });
    container.appendChild(form);

    container.appendChild(el("section", { class: "chart-card chart-card--wide" }, [
      el("h3", { class: "chart-title", text: "Equipo actual (" + adminState.staff.length + ")" }),
      el("div", { class: "monitor-list" }, adminState.staff.map(function (member) {
        var open = adminState.rows.filter(function (r) { return r.assigned_to === member.user_id && OPEN_STATUSES.indexOf(r.status) !== -1; }).length;
        var me = member.user_id === currentUser.id;
        return el("div", { class: "monitor-row" }, [
          el("span", { class: "priority-tag" + (member.role === "admin" ? " is-alta" : " is-media"), text: member.role === "admin" ? "Administrador" : "Técnico" }),
          el("span", { class: "monitor-name", text: member.display_name + " · " + member.email + (me ? " (tú)" : "") }),
          el("span", { class: "stat-detail", text: open + (open === 1 ? " solicitud abierta" : " solicitudes abiertas") }),
          me ? null : el("button", {
            type: "button",
            class: "admin-filter",
            text: member.role === "admin" ? "Cambiar a técnico" : "Hacer administrador",
            onclick: function () {
              client.rpc("staff_upsert", { p_email: member.email, p_role: member.role === "admin" ? "tecnico" : "admin" }).then(function (result) {
                load(result.error ? "" : "Rol actualizado.");
              });
            }
          }),
          me ? null : el("button", {
            type: "button",
            class: "admin-filter is-danger",
            text: "Quitar del equipo",
            onclick: function () {
              if (!window.confirm("¿Quitar a " + member.display_name + " del equipo? Ya no podrá entrar al panel. Sus solicitudes asignadas quedarán sin cambiar.")) return;
              client.rpc("staff_remove", { p_user_id: member.user_id }).then(function (result) {
                load(result.error ? "" : member.display_name + " ya no es parte del equipo.");
              });
            }
          })
        ]);
      }))
    ]));
  }

  function renderAdmin(box) {
    box.classList.add("auth-box--admin");
    box.appendChild(el("h2", { id: "auth-title", text: panelTitle() }));
    var tabs = el("div", { class: "admin-tabs", role: "tablist" });
    var notice = el("p", { class: "auth-status is-ok", role: "status", "aria-live": "polite" });
    var body = el("div", { class: "admin-body" }, [el("p", { class: "auth-lead", text: "Cargando…" })]);
    box.appendChild(tabs);
    box.appendChild(notice);
    box.appendChild(body);

    function paintTabs() {
      tabs.innerHTML = "";
      var list = [["solicitudes", "Solicitudes"], ["tablero", "Tablero"]];
      if (staffRole === "admin") list.push(["candidatos", "Candidatos"], ["equipo", "Equipo"]);
      list.forEach(function (pair) {
        tabs.appendChild(el("button", {
          type: "button",
          role: "tab",
          class: "admin-tab" + (adminState.tab === pair[0] ? " is-active" : ""),
          "aria-selected": adminState.tab === pair[0] ? "true" : "false",
          text: pair[1],
          onclick: function () {
            adminState.tab = pair[0];
            notice.textContent = "";
            paint();
          }
        }));
      });
    }

    function paint() {
      paintTabs();
      body.innerHTML = "";
      if ((adminState.tab === "equipo" || adminState.tab === "candidatos") && staffRole !== "admin") adminState.tab = "solicitudes";
      if (adminState.tab === "tablero") renderDashboardTab(body, load);
      else if (adminState.tab === "equipo") renderTeamTab(body, load);
      else if (adminState.tab === "candidatos") renderCandidatesTab(body);
      else renderRequestsTab(body, load);
    }

    function load(message) {
      notice.textContent = message || "";
      return Promise.all([
        client
          .from("support_requests")
          .select("id, first_name, last_name, email, phone, city, neighborhood, address, message, status, priority, created_at, updated_at, assigned_to, support_replies (id, author_id, message, created_at, email_sent), support_status_history (to_status, changed_at)")
          .order("created_at", { ascending: false })
          .order("created_at", { referencedTable: "support_replies", ascending: true })
          .limit(1000),
        client.from("support_sla_policies").select("priority, response_minutes, resolution_minutes"),
        client.from("staff").select("user_id, role, display_name, email").order("display_name")
      ]).then(function (results) {
        var error = results[0].error || results[1].error || results[2].error;
        if (error) {
          body.innerHTML = "";
          body.appendChild(el("p", { class: "auth-status is-error", text: translateError(error) }));
          return;
        }
        adminState.rows = results[0].data;
        adminState.staff = results[2].data;
        adminState.policies = {};
        results[1].data.forEach(function (p) { adminState.policies[p.priority] = p; });
        paint();
      });
    }

    load().then(startClocks);
  }

  function openAdmin() {
    if (!isAdmin) return;
    openDialog(renderAdmin);
  }

  /* ------------------------------------------------------------ Trabaja con nosotros */
  // Postulación de técnicos aliados (independientes). Requiere cuenta: así se frena el
  // correo basura y, si se contrata, la cuenta pasa directo al equipo como técnico.
  // La hoja de vida (PDF, máx. 5 MB) va a un almacenamiento privado de Supabase.
  var JOBS_HASH = "#trabaja-con-nosotros";
  var JOBS_PENDING_KEY = "infinity-jobs-pending";
  var CV_BUCKET = "hojas-de-vida";
  var CV_MAX_BYTES = 5 * 1024 * 1024;
  var NOTIFY_ENDPOINT = "https://formsubmit.co/ajax/diomedesjpp@hotmail.com";
  var SPECIALTIES = [
    "Soporte técnico y mantenimiento",
    "Redes e infraestructura",
    "Cámaras y seguridad electrónica",
    "Impresoras y periféricos",
    "Cableado y puntos eléctricos",
    "Desarrollo de software",
    "Ciberseguridad"
  ];
  var AVAILABILITY = ["Entre semana", "Fines de semana", "Noches", "Urgencias"];
  var EXPERIENCE_LABELS = { menos_1: "Menos de 1 año", "1_3": "1 a 3 años", "3_5": "3 a 5 años", mas_5: "Más de 5 años" };
  var TRANSPORT_LABELS = { moto: "Moto", carro: "Carro", bicicleta: "Bicicleta", publico: "Transporte público", ninguno: "No tengo" };
  var APPLICATION_LABELS = { nuevo: "Nueva", revision: "En revisión", entrevista: "Entrevista", contratado: "Contratado", descartado: "Descartado" };

  function setPendingJobs(on) {
    try {
      if (on) sessionStorage.setItem(JOBS_PENDING_KEY, "1");
      else sessionStorage.removeItem(JOBS_PENDING_KEY);
    } catch (e) {}
  }

  function hasPendingJobs() {
    try {
      return sessionStorage.getItem(JOBS_PENDING_KEY) === "1";
    } catch (e) {
      return false;
    }
  }

  function choiceGroup(name, legend, options, selected) {
    return el("fieldset", { class: "auth-choices" }, [el("legend", { text: legend })].concat(
      options.map(function (option, i) {
        var id = name + "-" + i;
        var input = el("input", { type: "checkbox", id: id, name: name, value: option });
        if ((selected || []).indexOf(option) !== -1) input.checked = true;
        return el("label", { class: "auth-choice", for: id }, [input, el("span", { text: option })]);
      })
    ));
  }

  function selectField(id, label, labels, current) {
    var select = el("select", { id: id, name: id, required: "" });
    select.appendChild(el("option", { value: "", text: "Elige una opción" }));
    Object.keys(labels).forEach(function (key) {
      var option = el("option", { value: key, text: labels[key] });
      if (key === current) option.selected = true;
      select.appendChild(option);
    });
    return el("div", { class: "auth-field" }, [el("label", { for: id, text: label }), select]);
  }

  function jobsIntro(box) {
    box.appendChild(el("h2", { id: "auth-title", text: "Trabaja con nosotros" }));
    box.appendChild(el("p", { class: "auth-lead", text: "Buscamos técnicos aliados en toda Colombia. Trabajas como independiente en tu ciudad: eliges qué servicios aceptas, manejas tu tiempo y recibes un porcentaje por cada servicio realizado." }));
  }

  function renderJobs(box) {
    box.classList.add("auth-box--wide");
    jobsIntro(box);
    if (!currentUser) {
      setPendingJobs(true);
      box.appendChild(el("p", { class: "auth-lead", text: "Para postularte necesitas una cuenta. Créala (o inicia sesión) y el formulario se abrirá enseguida." }));
      box.appendChild(el("button", { type: "button", class: "auth-submit", text: "Crear una cuenta", onclick: function () { openDialog(renderSignUp); } }));
      box.appendChild(
        el("div", { class: "auth-links" }, [
          el("button", { type: "button", class: "auth-link", text: "Ya tengo cuenta: iniciar sesión", onclick: function () { openDialog(renderSignIn); } })
        ])
      );
      return;
    }
    setPendingJobs(false);
    var holder = el("div", {}, [el("p", { class: "auth-lead", text: "Cargando…" })]);
    box.appendChild(holder);
    client
      .from("job_applications")
      .select("*")
      .eq("user_id", currentUser.id)
      .maybeSingle()
      .then(function (result) {
        holder.innerHTML = "";
        jobsForm(holder, result.data || null);
      });
  }

  function jobsForm(holder, existing) {
    var meta = currentUser.user_metadata || {};
    var parts = displayName(currentUser).split(" ");
    var data = existing || {
      first_name: meta.given_name || parts[0] || "",
      last_name: meta.family_name || parts.slice(1).join(" ") || "",
      email: currentUser.email || ""
    };

    if (existing) {
      holder.appendChild(
        el("p", { class: "support-account-note job-status" }, [
          el("span", { text: "Tu postulación: " }),
          el("strong", { text: APPLICATION_LABELS[existing.status] || existing.status }),
          el("span", { text: " · enviada el " + formatDate(existing.created_at) + ". Puedes actualizar tus datos o tu hoja de vida cuando quieras." })
        ])
      );
    }

    var cities = el("datalist", { id: "job-cities" }, (window.InfinityCities || []).map(function (city) {
      return el("option", { value: city });
    }));
    var phoneInput = el("input", { id: "job-phone", name: "job-phone", type: "tel", required: "", autocomplete: "tel", inputmode: "tel", placeholder: "300 123 4567", value: (data.phone || "").replace(/^\+57\s?/, "") });
    var cvInput = el("input", { id: "job-cv", name: "job-cv", type: "file", accept: "application/pdf,.pdf" });
    if (!existing || !existing.cv_path) cvInput.required = true;
    var about = el("textarea", { id: "job-about", name: "job-about", rows: "4", maxlength: "3000", placeholder: "Cuéntanos tu experiencia, certificaciones y el tipo de trabajos que haces." });
    about.value = data.about || "";
    var tools = el("input", { type: "checkbox", id: "job-tools", name: "job-tools" });
    if (data.own_tools) tools.checked = true;
    var dataConsent = el("input", { type: "checkbox", id: "job-data", name: "job-data", required: "" });
    var termsConsent = el("input", { type: "checkbox", id: "job-terms", name: "job-terms", required: "" });
    if (existing) {
      dataConsent.checked = true;
      termsConsent.checked = true;
    }

    var form = el("form", { class: "auth-form job-form", novalidate: "" }, [
      cities,
      el("div", { class: "auth-row" }, [
        field("job-first", "Nombres", "text", { autocomplete: "given-name", value: data.first_name || "" }),
        field("job-last", "Apellidos", "text", { autocomplete: "family-name", value: data.last_name || "" })
      ]),
      el("div", { class: "auth-row" }, [
        el("div", { class: "auth-field" }, [
          el("label", { for: "job-phone", text: "Celular con WhatsApp" }),
          el("div", { class: "auth-phone" }, [el("span", { class: "auth-phone-prefix", text: "+57" }), phoneInput])
        ]),
        field("job-email", "Correo", "email", { autocomplete: "email", value: data.email || "" })
      ]),
      el("div", { class: "auth-row" }, [
        field("job-city", "Ciudad donde vives", "text", { list: "job-cities", autocomplete: "address-level2", value: data.city || "" }),
        field("job-zones", "Barrios o zonas que cubres (opcional)", "text", { value: data.zones || "" })
      ]),
      choiceGroup("job-specialties", "¿En qué eres bueno? (marca al menos una)", SPECIALTIES, data.specialties),
      el("div", { class: "auth-row" }, [
        selectField("job-experience", "Experiencia", EXPERIENCE_LABELS, data.experience),
        selectField("job-transport", "Transporte propio", TRANSPORT_LABELS, data.transport)
      ]),
      choiceGroup("job-availability", "Disponibilidad (marca al menos una)", AVAILABILITY, data.availability),
      el("label", { class: "auth-choice auth-choice--single", for: "job-tools" }, [tools, el("span", { text: "Tengo mis propias herramientas de trabajo" })]),
      el("div", { class: "auth-field" }, [el("label", { for: "job-about", text: "Sobre ti (opcional)" }), about]),
      el("div", { class: "auth-field" }, [
        el("label", { for: "job-cv", text: existing && existing.cv_path ? "Hoja de vida en PDF (déjalo vacío para conservar la que enviaste)" : "Hoja de vida en PDF (máximo 5 MB)" }),
        cvInput
      ]),
      el("label", { class: "auth-choice auth-choice--single", for: "job-terms" }, [
        termsConsent,
        el("span", { text: "Entiendo que me vinculo como aliado técnico independiente (prestación de servicios): elijo qué servicios acepto, uso mis propias herramientas, cotizo mi propia seguridad social y recibo un porcentaje por cada servicio realizado." })
      ]),
      el("label", { class: "auth-choice auth-choice--single", for: "job-data" }, [
        dataConsent,
        el("span", {}, [
          el("span", { text: "Autorizo a Infinity Systems a tratar mis datos personales y mi hoja de vida para el proceso de selección, según la " }),
          el("a", { href: "politicas.html", target: "_blank", rel: "noopener", text: "Política de Privacidad" }),
          el("span", { text: " (Ley 1581 de 2012)." })
        ])
      ]),
      el("button", { type: "submit", class: "auth-submit", text: existing ? "Actualizar postulación" : "Enviar postulación" })
    ]);
    holder.appendChild(form);
    form.querySelector("#job-zones").removeAttribute("required");
    var say = statusLine(form);

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var value = function (id) { return (form.querySelector("#" + id).value || "").trim(); };
      var checked = function (name) {
        return Array.prototype.filter.call(form.querySelectorAll('input[name="' + name + '"]'), function (i) { return i.checked; }).map(function (i) { return i.value; });
      };
      var phoneDigits = value("job-phone").replace(/\D/g, "");
      var specialties = checked("job-specialties");
      var availability = checked("job-availability");
      var file = cvInput.files && cvInput.files[0];

      var problem = null;
      if (!value("job-first") || !value("job-last")) problem = "Escribe tus nombres y apellidos.";
      else if (phoneDigits.length !== 10 || phoneDigits.charAt(0) !== "3") problem = "Escribe un celular de 10 dígitos que empiece por 3 (ej. 300 123 4567).";
      else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value("job-email"))) problem = "Escribe un correo válido.";
      else if (!value("job-city")) problem = "Escribe la ciudad donde vives.";
      else if (!specialties.length) problem = "Marca al menos una especialidad.";
      else if (!value("job-experience")) problem = "Elige tu experiencia.";
      else if (!value("job-transport")) problem = "Elige tu transporte.";
      else if (!availability.length) problem = "Marca al menos una disponibilidad.";
      else if (!file && !(existing && existing.cv_path)) problem = "Adjunta tu hoja de vida en PDF.";
      else if (file && !/\.pdf$/i.test(file.name) && file.type !== "application/pdf") problem = "La hoja de vida debe ser un archivo PDF.";
      else if (file && file.size > CV_MAX_BYTES) problem = "La hoja de vida pesa más de 5 MB. Guárdala en un PDF más liviano.";
      else if (!termsConsent.checked) problem = "Debes aceptar las condiciones de vinculación como independiente.";
      else if (!dataConsent.checked) problem = "Debes autorizar el tratamiento de tus datos para postularte.";
      if (problem) {
        say("error", problem);
        return;
      }

      var button = form.querySelector(".auth-submit");
      button.disabled = true;
      say("", file ? "Subiendo tu hoja de vida…" : "Guardando…");

      var path = currentUser.id + "/hoja-de-vida.pdf";
      var upload = file
        ? client.storage.from(CV_BUCKET).upload(path, file, { upsert: true, contentType: "application/pdf" }).then(function (result) {
            if (result.error) throw result.error;
            return path;
          })
        : Promise.resolve(existing.cv_path);

      upload
        .then(function (cvPath) {
          say("", "Guardando tu postulación…");
          var now = new Date().toISOString();
          var record = {
            first_name: value("job-first"),
            last_name: value("job-last"),
            email: value("job-email"),
            phone: "+57" + phoneDigits,
            city: value("job-city"),
            zones: value("job-zones") || null,
            specialties: specialties,
            experience: value("job-experience"),
            availability: availability,
            transport: value("job-transport"),
            own_tools: tools.checked,
            about: about.value.trim() || null,
            cv_path: cvPath,
            data_consent_at: existing ? existing.data_consent_at : now,
            terms_consent_at: existing ? existing.terms_consent_at : now
          };
          var save = existing
            ? client.from("job_applications").update(record).eq("user_id", currentUser.id)
            : client.from("job_applications").insert(record);
          return save.then(function (result) {
            if (result.error) throw result.error;
            return record;
          });
        })
        .then(function (record) {
          // Aviso al correo de la empresa (si falla, la postulación ya quedó guardada).
          fetch(NOTIFY_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              _subject: (existing ? "Postulación actualizada" : "Nueva postulación") + " - Trabaja con nosotros",
              _template: "table",
              _captcha: "false",
              _replyto: record.email,
              Nombre: record.first_name + " " + record.last_name,
              Celular: record.phone,
              Correo: record.email,
              Ciudad: record.city,
              Especialidades: record.specialties.join(", "),
              Experiencia: EXPERIENCE_LABELS[record.experience],
              Disponibilidad: record.availability.join(", "),
              Transporte: TRANSPORT_LABELS[record.transport],
              "Hoja de vida": "Se ve en el panel: Administrador → Candidatos"
            })
          }).catch(function () {});
          openDialog(
            renderMessage(
              existing ? "¡Postulación actualizada!" : "¡Postulación enviada!",
              "Gracias, " + record.first_name + ". Revisaremos tu perfil y te contactaremos por WhatsApp o correo. Puedes ver el estado de tu postulación en «Trabaja con nosotros»."
            )
          );
        })
        .catch(function (error) {
          button.disabled = false;
          say("error", /mime|type/i.test((error && error.message) || "") ? "La hoja de vida debe ser un archivo PDF." : /size|large/i.test((error && error.message) || "") ? "La hoja de vida pesa más de 5 MB." : translateError(error));
        });
    });
  }

  function openJobs() {
    if (client) openDialog(renderJobs);
  }

  function initJobsLinks() {
    document.addEventListener("click", function (event) {
      var link = event.target.closest && event.target.closest('a[href$="' + JOBS_HASH + '"]');
      if (!link) return;
      event.preventDefault();
      openJobs();
    });
    window.addEventListener("hashchange", function () {
      if (location.hash === JOBS_HASH) openJobs();
    });
  }

  /* ---- pestaña Candidatos (solo administradores) */
  function renderCandidatesTab(container) {
    var state = adminState.candidates || (adminState.candidates = { filter: "abiertas", search: "" });
    var filters = el("div", { class: "admin-filters", role: "group", "aria-label": "Filtrar candidatos" });
    var search = el("input", { type: "search", class: "admin-search", placeholder: "Buscar por nombre, ciudad, especialidad o correo…", "aria-label": "Buscar candidatos", value: state.search });
    var notice = el("p", { class: "auth-status is-ok", role: "status", "aria-live": "polite" });
    var list = el("div", { class: "requests-list admin-list" }, [el("p", { class: "auth-lead", text: "Cargando…" })]);
    container.appendChild(el("p", { class: "auth-lead", text: "Personas que se postularon en «Trabaja con nosotros». Revisa su hoja de vida, escríbeles por WhatsApp y, si te convence, contrátalas como técnico." }));
    container.appendChild(filters);
    container.appendChild(search);
    container.appendChild(notice);
    container.appendChild(list);
    var rows = [];

    function matches(row, key) {
      if (key === "todas") return true;
      if (key === "abiertas") return ["nuevo", "revision", "entrevista"].indexOf(row.status) !== -1;
      return row.status === key;
    }

    function paint() {
      filters.innerHTML = "";
      [["abiertas", "Por revisar"], ["todas", "Todos"]].concat(Object.keys(APPLICATION_LABELS).map(function (k) { return [k, APPLICATION_LABELS[k]]; })).forEach(function (pair) {
        filters.appendChild(el("button", {
          type: "button",
          class: "admin-filter" + (state.filter === pair[0] ? " is-active" : ""),
          "aria-pressed": state.filter === pair[0] ? "true" : "false",
          text: pair[1] + " (" + rows.filter(function (r) { return matches(r, pair[0]); }).length + ")",
          onclick: function () { state.filter = pair[0]; paint(); }
        }));
      });
      list.innerHTML = "";
      var term = state.search.toLowerCase();
      var shown = rows.filter(function (r) {
        if (!matches(r, state.filter)) return false;
        if (!term) return true;
        return [r.first_name, r.last_name, r.email, r.city, r.zones, (r.specialties || []).join(" ")].join(" ").toLowerCase().indexOf(term) !== -1;
      });
      if (!shown.length) {
        list.appendChild(el("p", { class: "auth-lead", text: "No hay candidatos con este filtro." }));
        return;
      }
      shown.forEach(function (row) { list.appendChild(candidateCard(row)); });
    }

    function candidateCard(row) {
      var digits = row.phone.replace(/\D/g, "");
      var isStaff = adminState.staff.some(function (m) { return m.user_id === row.user_id; });
      var statusSelect = optionsSelect(APPLICATION_LABELS, Object.keys(APPLICATION_LABELS), row.status, "Estado de la postulación");
      var notes = el("textarea", { class: "admin-reply-input", rows: "2", placeholder: "Notas internas (solo las ve el administrador)…", "aria-label": "Notas internas" });
      notes.value = row.admin_notes || "";
      var status = el("p", { class: "auth-status", role: "status", "aria-live": "polite" });

      function save(changes, message) {
        status.className = "auth-status";
        status.textContent = "Guardando…";
        return client.from("job_applications").update(changes).eq("id", row.id).then(function (result) {
          if (result.error) {
            status.className = "auth-status is-error";
            status.textContent = translateError(result.error);
            return false;
          }
          load(message);
          return true;
        });
      }

      var actions = el("div", { class: "admin-actions" }, [
        notes,
        el("div", { class: "admin-actions-row" }, [
          el("label", { class: "admin-label", text: "Estado:" }),
          statusSelect,
          el("button", {
            type: "button",
            class: "admin-filter",
            text: "Guardar",
            onclick: function () { save({ status: statusSelect.value, admin_notes: notes.value.trim() || null }, "Candidato actualizado."); }
          })
        ]),
        el("div", { class: "admin-actions-row" }, [
          el("button", {
            type: "button",
            class: "admin-filter",
            text: "📄 Ver hoja de vida",
            onclick: function () {
              // Se abre la ventana antes para que el navegador no la bloquee.
              var win = window.open("", "_blank");
              client.storage.from(CV_BUCKET).createSignedUrl(row.cv_path, 300).then(function (result) {
                if (result.error || !result.data) {
                  if (win) win.close();
                  status.className = "auth-status is-error";
                  status.textContent = "No se pudo abrir la hoja de vida.";
                  return;
                }
                if (win) win.location = result.data.signedUrl;
                else location.href = result.data.signedUrl;
              });
            }
          }),
          el("a", { class: "admin-filter", href: "https://wa.me/" + digits, target: "_blank", rel: "noopener", text: "WhatsApp" }),
          isStaff
            ? el("span", { class: "stat-detail", text: "✓ Ya es parte del equipo" })
            : el("button", {
                type: "button",
                class: "auth-submit admin-hire",
                text: "Contratar como técnico",
                onclick: function () {
                  if (!window.confirm("¿Agregar a " + row.first_name + " " + row.last_name + " al equipo como técnico? Podrá entrar al Panel técnico.")) return;
                  client.rpc("staff_upsert", { p_email: row.email, p_role: "tecnico" }).then(function (result) {
                    if (result.error) {
                      status.className = "auth-status is-error";
                      status.textContent = result.error.message + ".";
                      return;
                    }
                    save({ status: "contratado" }, row.first_name + " ya es técnico del equipo.");
                  });
                }
              })
        ]),
        status
      ]);
      if (!row.cv_path) actions.querySelector(".admin-actions-row:nth-child(3) button").disabled = true;

      return el("article", { class: "request-card admin-card" }, [
        el("div", { class: "request-head" }, [
          el("span", { class: "request-status is-" + (row.status === "contratado" ? "resuelta" : row.status === "descartado" ? "cerrada" : row.status === "nuevo" ? "recibida" : "en_proceso"), text: APPLICATION_LABELS[row.status] }),
          el("time", { datetime: row.created_at, text: formatDate(row.created_at) })
        ]),
        el("p", { class: "admin-client", text: row.first_name + " " + row.last_name }),
        el("p", { class: "admin-contact" }, [
          el("a", { href: "mailto:" + row.email, text: row.email }),
          el("span", { text: " · " }),
          el("a", { href: "tel:+" + digits, text: row.phone })
        ]),
        el("p", { class: "request-meta", text: "📍 " + row.city + (row.zones ? " · " + row.zones : "") }),
        el("div", { class: "tag-list" }, (row.specialties || []).map(function (s) { return el("span", { class: "priority-tag", text: s }); })),
        el("p", { class: "request-meta", text: "Experiencia: " + (EXPERIENCE_LABELS[row.experience] || row.experience) + " · Transporte: " + (TRANSPORT_LABELS[row.transport] || row.transport) + " · Herramientas propias: " + (row.own_tools ? "sí" : "no") }),
        el("p", { class: "request-meta", text: "Disponibilidad: " + (row.availability || []).join(", ") }),
        row.about ? el("p", { class: "request-message", text: row.about }) : null,
        actions
      ]);
    }

    function load(message) {
      notice.textContent = message || "";
      return Promise.all([
        client.from("job_applications").select("*").order("created_at", { ascending: false }),
        client.from("staff").select("user_id, role, display_name, email").order("display_name")
      ]).then(function (results) {
        if (results[0].error) {
          list.innerHTML = "";
          list.appendChild(el("p", { class: "auth-status is-error", text: translateError(results[0].error) }));
          return;
        }
        rows = results[0].data;
        if (!results[1].error) adminState.staff = results[1].data;
        paint();
      });
    }

    search.addEventListener("input", function () {
      state.search = search.value;
      paint();
    });
    load();
  }

  /* ------------------------------------------------------------ encabezado */
  function buildAccountMenu() {
    accountMenu = el("div", { class: "account-menu", role: "menu", hidden: "" }, [
      el("p", { class: "account-menu-name" }),
      el("button", { type: "button", role: "menuitem", text: "Mis solicitudes", onclick: function () { closeMenu(); openDialog(renderRequests); } }),
      el("button", { type: "button", role: "menuitem", class: "account-menu-admin", hidden: "", text: "Panel técnico", onclick: function () { closeMenu(); openAdmin(); } }),
      el("a", { role: "menuitem", href: "soporte.html", text: "Nueva solicitud de soporte" }),
      el("button", {
        type: "button",
        role: "menuitem",
        text: "Cerrar sesión",
        onclick: function () {
          closeMenu();
          client.auth.signOut();
        }
      })
    ]);
    document.body.appendChild(accountMenu);
    document.addEventListener("click", function (event) {
      if (!accountMenu.hidden && !accountMenu.contains(event.target) && !headerButton.contains(event.target)) closeMenu();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeMenu();
    });
  }

  function openMenu() {
    if (!accountMenu) buildAccountMenu();
    var rect = headerButton.getBoundingClientRect();
    paintAdminMenuItem();
    accountMenu.querySelector(".account-menu-name").textContent = displayName(currentUser) + (currentUser.email ? " · " + currentUser.email : "");
    accountMenu.style.top = rect.bottom + 8 + "px";
    accountMenu.style.right = Math.max(12, window.innerWidth - rect.right) + "px";
    accountMenu.hidden = false;
    headerButton.setAttribute("aria-expanded", "true");
  }

  function closeMenu() {
    if (accountMenu) accountMenu.hidden = true;
    if (headerButton) headerButton.setAttribute("aria-expanded", "false");
  }

  function updateHeader() {
    if (!headerLabel) return;
    if (currentUser) {
      headerLabel.textContent = firstName(currentUser);
      headerButton.setAttribute("aria-label", "Mi cuenta: " + displayName(currentUser));
      headerButton.setAttribute("aria-haspopup", "menu");
    } else {
      headerLabel.textContent = "Iniciar sesión";
      headerButton.setAttribute("aria-label", "Iniciar sesión");
      headerButton.removeAttribute("aria-haspopup");
      headerButton.removeAttribute("aria-expanded");
      closeMenu();
    }
  }

  function initHeaderButton() {
    var bar = document.querySelector("header .login-social-bar");
    headerButton = bar && bar.querySelector("button");
    if (!headerButton) return;
    headerLabel = headerButton.querySelector('[class*="logOutText"]') || headerButton.querySelector("span");
    headerButton.addEventListener("click", function (event) {
      event.preventDefault();
      if (currentUser) {
        if (accountMenu && !accountMenu.hidden) closeMenu();
        else openMenu();
      } else {
        openDialog(renderSignIn);
      }
    });
    updateHeader();
  }

  /* ------------------------------------------------------------ formulario de soporte */
  function fillSupportForm() {
    if (!currentUser) return;
    var form = document.querySelector('form[aria-label="Solicitud de soporte de TI"]');
    if (!form) return;
    var meta = currentUser.user_metadata || {};
    var parts = displayName(currentUser).split(" ");
    var values = {
      Nombre: meta.given_name || parts[0] || "",
      Apellido: meta.family_name || parts.slice(1).join(" ") || "",
      Email: currentUser.email || ""
    };
    Array.prototype.forEach.call(form.querySelectorAll("input"), function (input) {
      var label = form.querySelector('label[for="' + input.id + '"]');
      var key = label ? label.textContent.replace(/[*\s]+$/g, "").trim() : "";
      if (values[key] && !input.value) {
        input.value = values[key];
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    if (!form.querySelector(".support-account-note")) {
      form.appendChild(
        el("p", { class: "support-account-note", text: "Sesión iniciada: esta solicitud quedará guardada en «Mis solicitudes» para que sigas su estado." })
      );
    }
  }

  // La llama infinity.js al enviar el formulario de soporte. Si hay sesión, guarda
  // la solicitud en Supabase; si no, no hace nada (el correo se envía igual).
  function saveSupportRequest(payload) {
    if (!client || !currentUser) return Promise.resolve(false);
    var phone = payload["Teléfono"] || null;
    return client
      .from("support_requests")
      .insert({
        first_name: payload.Nombre || "",
        last_name: payload.Apellido || "",
        email: payload.Email || currentUser.email,
        phone: phone,
        city: payload.Ciudad || "",
        neighborhood: payload.Barrio || null,
        address: payload["Dirección"] || null,
        message: payload.Mensaje || ""
      })
      .then(function (result) {
        return !result.error;
      });
  }

  /* ------------------------------------------------------------ arranque */
  function handleReturnFromEmail() {
    var params = new URLSearchParams(location.search);
    if (params.get("verificado") === "1") {
      history.replaceState(null, "", location.pathname);
      openDialog(renderMessage("¡Correo verificado!", "Tu cuenta está activa. Ya puedes enviar solicitudes de soporte y seguir su estado en «Mis solicitudes»."));
    }
    var hash = location.hash || "";
    if (/error_description=/.test(hash)) {
      var description = decodeURIComponent((hash.match(/error_description=([^&]+)/) || [])[1] || "").replace(/\+/g, " ");
      history.replaceState(null, "", location.pathname);
      openDialog(
        renderMessage(
          "No pudimos completar el inicio de sesión",
          /expired|invalid/i.test(description)
            ? "El enlace ya expiró o ya fue usado. Inicia sesión o pide uno nuevo."
            : "Inténtalo de nuevo. Si el problema sigue, escríbenos a diomedesjpp@hotmail.com."
        )
      );
    }
  }

  function start() {
    if (!window.supabase || !window.supabase.createClient) return;
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      // Flujo "implícito": el enlace de verificación funciona aunque se abra en otro
      // navegador o dispositivo distinto al que se usó para registrarse.
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
    });
    initHeaderButton();
    initJobsLinks();

    client.auth.onAuthStateChange(function (event, session) {
      var previous = currentUser && currentUser.id;
      currentUser = session ? session.user : null;
      updateHeader();
      if (currentUser) fillSupportForm();
      if ((currentUser && currentUser.id) !== previous) checkAdmin();
      // Venía de «Trabaja con nosotros» sin sesión: al entrar, se abre el formulario.
      if (event === "SIGNED_IN" && currentUser && hasPendingJobs()) openJobs();
      if (event === "PASSWORD_RECOVERY") openDialog(renderNewPassword);
    });
    // getSession espera a que Supabase lea el enlace (si se volvió de Google,
    // Microsoft o del correo); solo después se limpia la dirección.
    client.auth.getSession().then(function (result) {
      currentUser = result.data.session ? result.data.session.user : null;
      updateHeader();
      fillSupportForm();
      handleReturnFromEmail();
      // Enlace directo: www.infinitysystems.tech/#administrador
      checkAdmin().then(function (admin) {
        if (admin && location.hash === "#administrador") openAdmin();
      });
      if (location.hash === JOBS_HASH || (currentUser && hasPendingJobs())) openJobs();
    });
  }

  window.InfinityAuth = {
    saveSupportRequest: saveSupportRequest,
    openSignIn: function () {
      if (client) openDialog(renderSignIn);
    },
    openJobs: openJobs
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
