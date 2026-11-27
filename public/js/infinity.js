/* Infinity Systems: lo que antes hacía el JavaScript de Wix en el sitio.
   - Videos de fondo: elige 720p o 1080p, los reproduce al entrar en pantalla y los pausa al salir.
   - Formularios: envía "Lista de correo" y "Solicitud de soporte de TI" con FormSubmit.
   - Ajustes de maquetación: ancho de la barra de scroll, margen de anclas bajo el header
     fijo y foco visible solo al navegar con teclado. */
(function () {
  "use strict";

  var FORM_ENDPOINT = "https://formsubmit.co/ajax/diomedesjpp@hotmail.com";
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ------------------------------------------------------------ maquetación */
  function setScrollbarWidth() {
    var probe = document.createElement("div");
    probe.style.cssText =
      "overflow-y:scroll;width:50px;height:50px;visibility:hidden;position:absolute;top:-100px";
    document.body.appendChild(probe);
    var width = probe.offsetWidth - probe.clientWidth;
    document.body.removeChild(probe);
    if (width > 0) document.body.style.setProperty("--scrollbar-width", width + "px");
  }

  function setScrollPadding() {
    var header = document.querySelector("header");
    var offset = 0;
    if (header) {
      var layer = header.closest('[id$="-pinned-layer"]');
      var position = getComputedStyle(layer || header).position;
      if (position === "sticky" || position === "fixed") offset = header.offsetHeight;
      // Alto real del header: lo usa nosotros.css para que el contenido empiece debajo.
      document.documentElement.style.setProperty("--altura-header", header.offsetHeight + "px");
    }
    document.documentElement.style.scrollPaddingTop = offset + "px";
  }

  function initFocusOutline() {
    var body = document.body;
    body.classList.add("no-outline");
    document.addEventListener("keydown", function (event) {
      if (event.key === "Tab") body.classList.remove("no-outline");
    });
    document.addEventListener("mousedown", function () {
      body.classList.add("no-outline");
    });
  }

  /* ------------------------------------------------------------ videos de fondo */
  function pickSource(video) {
    var box = video.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    var needHd = box.width * dpr > 1366 || box.height * dpr > 768;
    return (needHd && video.getAttribute("data-src-1080")) || video.getAttribute("data-src-720");
  }

  function setLabel(button, playing) {
    if (!button) return;
    var label = button.querySelector("span");
    var name = button.getAttribute("data-video-name") || "";
    if (label) label.textContent = (playing ? "Pause" : "Play") + " Background Video: " + name;
    button.setAttribute("aria-pressed", playing ? "true" : "false");
  }

  function initVideos() {
    var videos = Array.prototype.slice.call(document.querySelectorAll("video[data-src-720]"));
    if (!videos.length) return;

    videos.forEach(function (video) {
      var wow = video.closest("wow-video") || video.parentElement;
      var container = wow.parentElement;
      var button = container && container.querySelector(".background-video-play-pause-button");
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;

      video.addEventListener("playing", function () {
        video.style.opacity = "1";
        wow.setAttribute("data-playing", "");
        setLabel(button, true);
      });
      video.addEventListener("pause", function () {
        setLabel(button, false);
      });
      video.addEventListener("error", function () {
        var low = video.getAttribute("data-src-720");
        if (low && video.getAttribute("src") !== low) {
          video.setAttribute("src", low);
          video.load();
          if (!video.hasAttribute("data-user-paused")) tryPlay(video);
        }
      });

      if (button) {
        button.setAttribute("data-video-name", wow.getAttribute("data-video-name") || "");
        button.addEventListener("click", function () {
          if (video.paused) {
            video.removeAttribute("data-user-paused");
            ensureSource(video);
            tryPlay(video);
          } else {
            video.setAttribute("data-user-paused", "");
            video.pause();
          }
        });
      }
    });

    if (reducedMotion.matches) return; // con movimiento reducido se queda la imagen de portada

    if (!("IntersectionObserver" in window)) {
      videos.forEach(function (video) {
        ensureSource(video);
        tryPlay(video);
      });
      return;
    }

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          var video = entry.target;
          if (entry.isIntersecting) {
            ensureSource(video);
            if (!video.hasAttribute("data-user-paused")) tryPlay(video);
          } else if (!video.paused) {
            video.pause();
          }
        });
      },
      { rootMargin: "300px 0px" }
    );
    videos.forEach(function (video) {
      observer.observe(video);
    });
  }

  function ensureSource(video) {
    if (video.getAttribute("src")) return;
    video.setAttribute("src", pickSource(video));
    video.preload = "auto";
  }

  function tryPlay(video) {
    var attempt = video.play();
    if (attempt && typeof attempt.catch === "function") attempt.catch(function () {});
  }

  /* ------------------------------------------------------------ animaciones de páginas propias
     Elementos con data-animacion="desenfoque|revelar|parpadeo" (ver nosotros.css):
     se animan al entrar en pantalla, una sola vez. */
  function initAnimaciones() {
    var elements = Array.prototype.slice.call(document.querySelectorAll("[data-animacion]"));
    if (!elements.length) return;
    var show = function (el) {
      el.classList.add("is-visible");
    };
    if (reducedMotion.matches || !("IntersectionObserver" in window)) {
      elements.forEach(show);
      return;
    }
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          show(entry.target);
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.15 }
    );
    elements.forEach(function (el) {
      observer.observe(el);
    });
  }

  /* ------------------------------------------------------------ formularios */
  function fieldLabel(field, form) {
    var label = null;
    if (field.id) label = form.querySelector('label[for="' + CSS.escape(field.id) + '"]');
    if (!label) label = field.closest("label");
    var text =
      (label && label.textContent) ||
      field.getAttribute("aria-label") ||
      field.getAttribute("placeholder") ||
      field.name ||
      field.type;
    return text.replace(/\s*\*\s*$/, "").replace(/\s+/g, " ").trim();
  }

  function statusElement(form) {
    var el = form.querySelector(".form-status");
    if (!el) {
      el = document.createElement("p");
      el.className = "form-status";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      form.appendChild(el);
    }
    return el;
  }

  function showStatus(form, state, text) {
    var el = statusElement(form);
    el.setAttribute("data-state", state);
    el.textContent = text;
  }

  function phonePrefix(field) {
    var wrapper = field.closest("[data-hook]") || field.parentElement;
    var trigger = null;
    while (wrapper && !trigger) {
      trigger = wrapper.querySelector('[data-hook="country-selector-trigger"]');
      wrapper = wrapper.parentElement;
      if (wrapper && wrapper.tagName === "FORM") break;
    }
    var match = trigger && trigger.textContent.match(/\+\d{1,4}/);
    return match ? match[0] + " " : "";
  }

  /* El selector de país del teléfono era un componente de Wix que ya no funciona
     (el botón no abría nada y no se enviaba ningún indicativo). Como los clientes
     son de Colombia, se fija el indicativo +57 y el botón pasa a ser solo una
     etiqueta. Quien tenga un número de otro país puede escribirlo con su "+". */
  function initPhoneCountry() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-hook="country-selector-trigger"]'), function (trigger) {
      trigger.textContent = "+57";
      trigger.setAttribute("aria-label", "Indicativo de Colombia, +57");
      trigger.removeAttribute("aria-haspopup");
      trigger.removeAttribute("aria-expanded");
      trigger.setAttribute("tabindex", "-1");
      trigger.style.pointerEvents = "none";
      trigger.style.font = "inherit";
      trigger.style.color = "inherit";
      trigger.style.paddingRight = "8px";
    });
  }

  function syncFieldState(field) {
    var empty = field.type === "checkbox" ? !field.checked : !field.value;
    field.setAttribute("data-empty-state", empty ? "true" : "false");
    if (field.validity && field.validity.valid) {
      field.setAttribute("data-error", "false");
      field.setAttribute("aria-invalid", "false");
    }
  }

  function initForms() {
    Array.prototype.forEach.call(document.querySelectorAll("form"), function (form) {
      // Los botones de envío de Wix son type="button": se envía desde aquí.
      Array.prototype.forEach.call(form.querySelectorAll('[data-hook="submit-button"]'), function (button) {
        button.addEventListener("click", function () {
          if (typeof form.requestSubmit === "function") {
            form.requestSubmit();
          } else if (form.reportValidity()) {
            form.dispatchEvent(new Event("submit", { cancelable: true }));
          }
        });
      });

      Array.prototype.forEach.call(form.elements, function (field) {
        if (!/^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName)) return;
        field.addEventListener("input", function () {
          syncFieldState(field);
        });
        field.addEventListener("change", function () {
          syncFieldState(field);
        });
        field.addEventListener("invalid", function () {
          field.setAttribute("data-error", "true");
          field.setAttribute("aria-invalid", "true");
        });
      });

      form.addEventListener("submit", function (event) {
        event.preventDefault();
        if (form.hasAttribute("data-sending")) return;
        if (typeof form.reportValidity === "function" && !form.reportValidity()) return;

        var formName = form.getAttribute("aria-label") || "Formulario del sitio";
        var payload = {
          _subject: formName + " - www.infinitysystems.tech",
          _template: "table",
          _captcha: "false",
          Formulario: formName,
          Pagina: location.href,
        };
        var replyTo = null;
        Array.prototype.forEach.call(form.elements, function (field) {
          if (!/^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName)) return;
          if (/^(submit|button|reset|file|hidden)$/i.test(field.type)) return;
          var key = fieldLabel(field, form);
          if (field.type === "checkbox") {
            payload[key] = field.checked ? "Sí" : "No";
          } else if (field.type === "radio") {
            if (field.checked) payload[key] = field.value;
          } else if (field.value.trim()) {
            var value = field.value.trim();
            if ((field.getAttribute("autocomplete") === "tel" || field.type === "tel" || /tel[eé]fono/i.test(key)) && value.charAt(0) !== "+") {
              value = phonePrefix(field) + value;
            }
            payload[key] = value;
            if (field.type === "email" && !replyTo) replyTo = value;
          }
        });
        if (replyTo) payload._replyto = replyTo;

        form.setAttribute("data-sending", "");
        showStatus(form, "sending", "Enviando…");
        fetch(FORM_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(payload),
        })
          .then(function (response) {
            return response.json().then(function (data) {
              if (!response.ok || String(data.success) !== "true") {
                throw new Error(data.message || "Error " + response.status);
              }
            });
          })
          .then(function () {
            form.reset();
            Array.prototype.forEach.call(form.elements, function (field) {
              if (/^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName)) syncFieldState(field);
            });
            showStatus(form, "ok", "¡Gracias! Recibimos tu mensaje y te responderemos pronto.");
          })
          .catch(function () {
            showStatus(
              form,
              "error",
              "No pudimos enviar el formulario. Inténtalo de nuevo o escríbenos a diomedesjpp@hotmail.com."
            );
          })
          .then(function () {
            form.removeAttribute("data-sending");
          });
      });
    });
  }

  /* ------------------------------------------------------------ arranque */
  function start() {
    setScrollbarWidth();
    setScrollPadding();
    initFocusOutline();
    initVideos();
    initAnimaciones();
    initPhoneCountry();
    initForms();
    window.addEventListener("resize", setScrollPadding);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(setScrollPadding);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
