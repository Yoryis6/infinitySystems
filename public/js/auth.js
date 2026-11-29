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

  // Estados como los ve el cliente en «Mis solicitudes».
  var STATUS_LABELS = {
    pendiente: "Recibida",
    asignado: "Técnico asignado",
    aceptada: "Técnico confirmado",
    en_camino: "Técnico en camino",
    en_sitio: "Técnico en sitio",
    en_proceso: "En proceso",
    solucionado: "Solucionada",
    cerrado: "Cerrada"
  };
  // Tipo de falla: lo elige el cliente en el formulario de soporte (el técnico puede corregirlo).
  var FAULT_KEYS = {
    "Red / internet": "red",
    "Computador / hardware": "hardware",
    "Impresora": "impresora",
    "Cámaras / seguridad": "camaras",
    "Programas / software": "software",
    "Mantenimiento preventivo": "mantenimiento",
    "Otro": "otro"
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
      .select("id, ticket_number, message, city, status, created_at, updated_at, support_replies (message, created_at)")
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
                el("time", { datetime: item.created_at, text: "#INF-" + String(item.ticket_number || 0).padStart(4, "0") + " · " + formatDate(item.created_at) })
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

  /* ------------------------------------------------------------ Panel Técnico */
  // El panel del equipo es una página propia: panel.html (www.infinitysystems.tech/panel),
  // con su código en public/js/panel.js. Aquí solo se comprueba si la cuenta es del
  // equipo (tabla staff) para mostrar «Panel Técnico» en el menú de su nombre.
  var PANEL_URL = "panel.html";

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

  function paintAdminMenuItem() {
    accountMenu.querySelector(".account-menu-admin").hidden = !isAdmin;
  }

  function openAdmin() {
    if (isAdmin) location.href = PANEL_URL;
  }

  // El Panel Técnico manda aquí (index.html?entrar=panel) a quien no ha iniciado sesión.
  // Al entrar, si la cuenta es del equipo, vuelve al panel.
  var PANEL_PENDING_KEY = "infinity-panel-pending";

  function setPanelPending(on) {
    try {
      if (on) sessionStorage.setItem(PANEL_PENDING_KEY, "1");
      else sessionStorage.removeItem(PANEL_PENDING_KEY);
    } catch (e) {}
  }

  function panelPending() {
    try {
      return sessionStorage.getItem(PANEL_PENDING_KEY) === "1";
    } catch (e) {
      return false;
    }
  }

  function goToPanelIfStaff() {
    return checkAdmin().then(function (staff) {
      setPanelPending(false);
      if (staff) location.href = PANEL_URL;
      else openDialog(renderMessage("Acceso solo para el equipo", "Tu cuenta no tiene acceso al Panel Técnico. Si eres técnico de Infinity Systems, pídele al administrador que te agregue al equipo."));
    });
  }

  /* ------------------------------------------------------------ Trabaja con nosotros */
  // Postulación de técnicos aliados (independientes). Requiere cuenta: así se frena el
  // correo basura y, si se contrata, la cuenta pasa directo al equipo como técnico.
  // La hoja de vida (PDF, máx. 5 MB) va a un almacenamiento privado de Supabase.
  var JOBS_HASH = "#trabaja-con-nosotros"; // enlace antiguo: ahora lleva a la página
  var JOBS_PAGE = "trabaja-con-nosotros.html";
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

  // Llena la sección «Postúlate» de trabaja-con-nosotros.html. Sin sesión, invita a
  // crear cuenta o entrar; con sesión, muestra el formulario (o la postulación ya enviada).
  function jobsRoot() {
    return document.getElementById("jobs-root");
  }

  function mountJobsPage(successText) {
    var root = jobsRoot();
    if (!root || !client) return;
    root.innerHTML = "";
    if (!currentUser) {
      root.appendChild(el("p", { class: "auth-lead", text: "Para postularte necesitas una cuenta en el sitio (así protegemos tus datos y, si quedas, con esa misma cuenta entras al Panel Técnico). Créala con tu correo personal o inicia sesión; el formulario aparecerá aquí mismo." }));
      root.appendChild(el("div", { class: "jobs-actions" }, [
        el("button", { type: "button", class: "auth-submit", text: "Crear una cuenta", onclick: function () { openDialog(renderSignUp); } }),
        el("button", { type: "button", class: "auth-link", text: "Ya tengo cuenta: iniciar sesión", onclick: function () { openDialog(renderSignIn); } })
      ]));
      return;
    }
    root.appendChild(el("p", { class: "jobs-loading", text: "Cargando…" }));
    client
      .from("job_applications")
      .select("*")
      .eq("user_id", currentUser.id)
      .maybeSingle()
      .then(function (result) {
        root.innerHTML = "";
        if (successText) root.appendChild(el("p", { class: "jobs-success", role: "status", text: successText }));
        jobsForm(root, result.data || null);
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
        el("span", {}, [
          el("span", { text: "He leído y acepto las " }),
          el("a", { href: "#condiciones", text: "condiciones de la vacante" }),
          el("span", { text: ": me vinculo como aliado técnico independiente (prestación de servicios), elijo qué servicios acepto, uso mis propias herramientas, cotizo mi propia seguridad social y recibo un porcentaje por cada servicio realizado." })
        ])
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
      else if (!termsConsent.checked) problem = "Debes aceptar las condiciones de la vacante.";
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
              "Hoja de vida": "Se ve en el Panel Técnico → Candidatos"
            })
          }).catch(function () {});
          mountJobsPage(
            (existing ? "✓ ¡Postulación actualizada! " : "✓ ¡Postulación enviada! ") +
            "Gracias, " + record.first_name + ". Revisaremos tu perfil y te contactaremos por WhatsApp o correo. Aquí mismo puedes ver el estado de tu postulación."
          );
          var section = document.getElementById("postulacion");
          if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
        })
        .catch(function (error) {
          button.disabled = false;
          say("error", /mime|type/i.test((error && error.message) || "") ? "La hoja de vida debe ser un archivo PDF." : /size|large/i.test((error && error.message) || "") ? "La hoja de vida pesa más de 5 MB." : translateError(error));
        });
    });
  }

  function openJobs() {
    if (jobsRoot()) {
      var section = document.getElementById("postulacion");
      if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      location.href = JOBS_PAGE;
    }
  }

  // Los enlaces antiguos (#trabaja-con-nosotros) ahora llevan a la página.
  function initJobsLinks() {
    if (location.hash === JOBS_HASH) location.replace(JOBS_PAGE);
    window.addEventListener("hashchange", function () {
      if (location.hash === JOBS_HASH) location.href = JOBS_PAGE;
    });
  }

  /* ------------------------------------------------------------ encabezado */
  function buildAccountMenu() {
    accountMenu = el("div", { class: "account-menu", role: "menu", hidden: "" }, [
      el("p", { class: "account-menu-name" }),
      el("button", { type: "button", role: "menuitem", text: "Mis solicitudes", onclick: function () { closeMenu(); openDialog(renderRequests); } }),
      el("button", { type: "button", role: "menuitem", class: "account-menu-admin", hidden: "", text: "Panel Técnico", onclick: function () { closeMenu(); openAdmin(); } }),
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
      Email: currentUser.email || "",
      // infinity.js cambia «Email» por «Correo electrónico» en este formulario.
      "Correo electrónico": currentUser.email || ""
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
  // la solicitud en Supabase y devuelve su número; si no, devuelve false (el correo
  // se envía igual).
  function saveSupportRequest(payload) {
    if (!client || !currentUser) return Promise.resolve(false);
    var phone = payload.Celular || payload["Teléfono"] || null; // «Celular» desde el 28/11/2026
    return client
      .from("support_requests")
      .insert({
        first_name: payload.Nombre || "",
        last_name: payload.Apellido || "",
        email: payload["Correo electrónico"] || payload.Email || currentUser.email,
        phone: phone,
        city: payload.Ciudad || "",
        neighborhood: payload.Barrio || null,
        address: payload["Dirección"] || null,
        fault_type: FAULT_KEYS[payload["Tipo de falla"]] || "otro",
        // El fijo (opcional) no tiene columna propia: va al final del mensaje.
        message: (payload.Mensaje || "") + (payload["Teléfono fijo"] ? "\n\nTeléfono fijo: " + payload["Teléfono fijo"] : "")
      })
      .select("ticket_number")
      .single()
      .then(function (result) {
        // Devuelve el número de la solicitud («#INF-0012») para mostrarlo al cliente.
        if (result.error || !result.data) return false;
        var number = String(result.data.ticket_number || "");
        while (number.length < 4) number = "0" + number;
        return "#INF-" + number;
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
      // En «Trabaja con nosotros»: al entrar o salir, el formulario se vuelve a armar.
      if ((currentUser && currentUser.id) !== previous) mountJobsPage();
      if (event === "SIGNED_IN" && currentUser && panelPending()) goToPanelIfStaff();
      if (event === "PASSWORD_RECOVERY") openDialog(renderNewPassword);
    });
    // getSession espera a que Supabase lea el enlace (si se volvió de Google,
    // Microsoft o del correo); solo después se limpia la dirección.
    client.auth.getSession().then(function (result) {
      currentUser = result.data.session ? result.data.session.user : null;
      updateHeader();
      fillSupportForm();
      handleReturnFromEmail();
      // Entrar al Panel Técnico: ?entrar=panel (o el enlace antiguo #administrador).
      var wantsPanel = new URLSearchParams(location.search).get("entrar") === "panel" || location.hash === "#administrador";
      if (wantsPanel) {
        history.replaceState(null, "", location.pathname);
        if (currentUser) goToPanelIfStaff();
        else {
          setPanelPending(true);
          openDialog(renderSignIn);
        }
      } else {
        checkAdmin();
      }
      mountJobsPage();
    });
  }

  window.InfinityAuth = {
    saveSupportRequest: saveSupportRequest,
    openSignIn: function () {
      if (client) openDialog(renderSignIn);
    },
    openJobs: openJobs,
    // Para el menú del celular (infinity.js): estado de la sesión y acciones de la cuenta.
    state: function () {
      return { signedIn: !!currentUser, name: currentUser ? firstName(currentUser) : "", staff: isAdmin };
    },
    openRequests: function () {
      if (client && currentUser) openDialog(renderRequests);
    },
    signOut: function () {
      if (client) client.auth.signOut();
    }
  };

  // Flecha «atrás» después de cerrar sesión: si el navegador muestra la página desde su
  // memoria con una ventana de la cuenta abierta (por ejemplo «Mis solicitudes»), se cierra.
  window.addEventListener("pageshow", function (event) {
    if (event.persisted && dialog && dialog.open && client) {
      client.auth.getSession().then(function (result) {
        if (!result.data.session) dialog.close();
      });
    }
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
