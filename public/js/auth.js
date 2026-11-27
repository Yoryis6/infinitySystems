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
   las suyas. */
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
      .select("id, message, city, status, created_at, updated_at")
      .order("created_at", { ascending: false })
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
            ])
          );
        });
      });
  }

  /* ------------------------------------------------------------ encabezado */
  function buildAccountMenu() {
    accountMenu = el("div", { class: "account-menu", role: "menu", hidden: "" }, [
      el("p", { class: "account-menu-name" }),
      el("button", { type: "button", role: "menuitem", text: "Mis solicitudes", onclick: function () { closeMenu(); openDialog(renderRequests); } }),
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

    client.auth.onAuthStateChange(function (event, session) {
      currentUser = session ? session.user : null;
      updateHeader();
      if (currentUser) fillSupportForm();
      if (event === "PASSWORD_RECOVERY") openDialog(renderNewPassword);
    });
    // getSession espera a que Supabase lea el enlace (si se volvió de Google,
    // Microsoft o del correo); solo después se limpia la dirección.
    client.auth.getSession().then(function (result) {
      currentUser = result.data.session ? result.data.session.user : null;
      updateHeader();
      fillSupportForm();
      handleReturnFromEmail();
    });
  }

  window.InfinityAuth = {
    saveSupportRequest: saveSupportRequest,
    openSignIn: function () {
      if (client) openDialog(renderSignIn);
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
