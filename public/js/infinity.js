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

  /* ------------------------------------------------------------ después de cargar
     Corre fn cuando la página ya terminó de cargar y el navegador está libre.
     Se usa para lo que no hace falta en el primer dibujo (videos de fondo y el
     inicio de sesión): así no le quitan conexión a los estilos y textos, y la
     nota de velocidad de Lighthouse (mantenimiento semanal) no baja. */
  function afterLoad(fn) {
    function idle() {
      if ("requestIdleCallback" in window) window.requestIdleCallback(fn, { timeout: 1500 });
      else window.setTimeout(fn, 200);
    }
    if (document.readyState === "complete") idle();
    else window.addEventListener("load", idle, { once: true });
  }

  /* ------------------------------------------------------------ videos de fondo */
  function pickSource(video) {
    // En celular y tableta (menos de 1024px) siempre 720p: la caja del video es alta
    // y antes se confundía con una pantalla grande y bajaba el de 1080p (1,5 MB).
    if (window.innerWidth < 1024) return video.getAttribute("data-src-720");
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

    // Mientras carga la página se ve la imagen de portada del video; el video
    // empieza a bajar después, para no frenar el primer dibujo.
    afterLoad(function () {
      startVideos(videos);
    });
  }

  function startVideos(videos) {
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

  /* Números de teléfono con espacios automáticos (pedido del usuario, 28/11/2026):
     mientras se escribe, «3001234567» se ve como «300 123 4567». Se cuentan los
     dígitos que hay antes del cursor para dejarlo en el mismo lugar después de
     acomodar los espacios. Un número de otro país (empieza por «+») no se toca. */
  function groupDigits(digits, groups) {
    var parts = [];
    var index = 0;
    groups.forEach(function (size, position) {
      if (index >= digits.length) return;
      var isLast = position === groups.length - 1;
      parts.push(digits.slice(index, isLast ? undefined : index + size));
      index += size;
    });
    return parts.join(" ");
  }

  // Acomoda el número mientras se escribe con la función «formatter» (recibe solo
  // los dígitos y devuelve el texto) y deja el cursor junto al mismo dígito.
  function applyFormat(input, maxDigits, formatter) {
    var value = input.value;
    if (value.trim().charAt(0) === "+") return;
    var caret = input.selectionStart === null ? value.length : input.selectionStart;
    var digitsBeforeCaret = value.slice(0, caret).replace(/\D/g, "").length;
    var digits = value.replace(/\D/g, "").slice(0, maxDigits);
    var formatted = formatter(digits);
    if (formatted === value) return;
    input.value = formatted;
    var position = 0;
    var seen = 0;
    while (position < formatted.length && seen < digitsBeforeCaret) {
      if (/\d/.test(formatted.charAt(position))) seen++;
      position++;
    }
    if (document.activeElement === input) input.setSelectionRange(position, position);
  }

  // areaCode: el primer grupo va entre paréntesis, como se escribe un fijo: «(605) 345 6789».
  function formatWhileTyping(input, groups, maxDigits, areaCode) {
    applyFormat(input, maxDigits, function (digits) {
      if (areaCode && digits.length > groups[0]) {
        return "(" + digits.slice(0, groups[0]) + ") " + groupDigits(digits.slice(groups[0]), groups.slice(1));
      }
      return groupDigits(digits, groups);
    });
  }

  // Estados Unidos y Canadá: «(857) 919-7219», como se guarda en el teléfono.
  function formatNorthAmerica(digits) {
    if (digits.length <= 3) return digits;
    var text = "(" + digits.slice(0, 3) + ") " + digits.slice(3, 6);
    if (digits.length > 6) text += "-" + digits.slice(6);
    return text;
  }

  /* Celular obligatorio en la solicitud de soporte (decisión del usuario, 28/11/2026):
     el técnico necesita llamar o escribir por WhatsApp para coordinar la visita, y es
     más rápido que el correo. Wix lo dejaba opcional. El teléfono fijo va aparte y
     es opcional (initLandline).
     País del celular (pedido del usuario): hay clientes en el exterior que reciben
     soporte remoto. Por defecto es Colombia y no se muestra «+57» (la operación es
     nacional); se puede elegir otro país en la lista que reemplaza el selector de
     Wix que ya no funcionaba. Cada país tiene su forma de escribir el número. Al
     enviar se agrega el indicativo del país («+57 300 123 4567», «+1 (857) 919-7219»)
     para que los botones de llamar y de WhatsApp del Panel Técnico funcionen. */
  var PHONE_COUNTRIES = [
    { id: "CO", short: "CO", name: "Colombia", dial: "57", min: 10, max: 10, example: "300 123 4567",
      format: function (d) { return groupDigits(d, [3, 3, 4]); } },
    { id: "US", short: "+1", name: "Estados Unidos / Canadá (+1)", dial: "1", min: 10, max: 10, example: "(857) 919-7219",
      format: formatNorthAmerica },
    { id: "MX", short: "+52", name: "México (+52)", dial: "52", min: 10, max: 10, example: "55 1234 5678",
      format: function (d) { return groupDigits(d, [2, 4, 4]); } },
    { id: "ES", short: "+34", name: "España (+34)", dial: "34", min: 9, max: 9, example: "612 345 678",
      format: function (d) { return groupDigits(d, [3, 3, 3]); } },
    { id: "VE", short: "+58", name: "Venezuela (+58)", dial: "58", min: 10, max: 10, example: "412 123 4567",
      format: function (d) { return groupDigits(d, [3, 3, 4]); } },
    { id: "EC", short: "+593", name: "Ecuador (+593)", dial: "593", min: 9, max: 9, example: "99 123 4567",
      format: function (d) { return groupDigits(d, [2, 3, 4]); } },
    { id: "PA", short: "+507", name: "Panamá (+507)", dial: "507", min: 8, max: 8, example: "6123 4567",
      format: function (d) { return groupDigits(d, [4, 4]); } },
    { id: "PE", short: "+51", name: "Perú (+51)", dial: "51", min: 9, max: 9, example: "912 345 678",
      format: function (d) { return groupDigits(d, [3, 3, 3]); } },
    { id: "CL", short: "+56", name: "Chile (+56)", dial: "56", min: 9, max: 9, example: "9 1234 5678",
      format: function (d) { return groupDigits(d, [1, 4, 4]); } },
    { id: "AR", short: "+54", name: "Argentina (+54)", dial: "54", min: 10, max: 11, example: "9 11 1234 5678",
      format: function (d) { return d.length > 10 ? groupDigits(d, [1, 2, 4, 4]) : groupDigits(d, [2, 4, 4]); } },
    { id: "OT", short: "+", name: "Otro país (escribe el número con +)", dial: "", min: 8, max: 15, example: "+44 7700 900123",
      format: null }
  ];

  function phoneCountry(input) {
    var id = input.getAttribute("data-pais") || "CO";
    for (var i = 0; i < PHONE_COUNTRIES.length; i++) if (PHONE_COUNTRIES[i].id === id) return PHONE_COUNTRIES[i];
    return PHONE_COUNTRIES[0];
  }

  function phoneProblem(input) {
    var country = phoneCountry(input);
    var text = input.value.trim();
    var digits = text.replace(/\D/g, "");
    if (!digits) return "Escribe tu celular para que el técnico pueda contactarte.";
    if (text.charAt(0) === "+" || !country.dial) {
      if (text.charAt(0) !== "+") return "Escribe el número completo empezando por «+» y el indicativo del país.";
      return digits.length >= 8 && digits.length <= 15 ? "" : "Revisa el número: con el indicativo del país debe tener entre 8 y 15 dígitos.";
    }
    if (country.id === "CO") {
      if (digits.length === 10 && digits.charAt(0) === "3") return "";
      if (digits.indexOf("60") === 0) return "Ese parece un teléfono fijo: escríbelo en «Teléfono fijo» y aquí tu celular.";
      return "Escribe un celular de 10 dígitos que empiece por 3 (ej. 300 123 4567).";
    }
    if (digits.length >= country.min && digits.length <= country.max) return "";
    return "Revisa el número de " + country.name.replace(/ \(.*$/, "") + " (ej. " + country.example + ").";
  }

  // Número completo para el correo y la cuenta: «+57 300 123 4567».
  function phoneFull(input) {
    var value = input.value.trim();
    if (!value || value.charAt(0) === "+") return value;
    var country = phoneCountry(input);
    return country.dial ? "+" + country.dial + " " + value : value;
  }

  function initRequiredPhone() {
    var form = document.querySelector('form[aria-label="Solicitud de soporte de TI"]');
    if (!form) return;
    var input = form.querySelector('[data-field-type="CONTACTS_PHONE"] input');
    if (!input || input.hasAttribute("data-celular")) return;
    input.setAttribute("data-celular", "");
    input.setAttribute("data-pais", "CO");
    input.required = true;
    input.setAttribute("aria-required", "true");
    input.setAttribute("inputmode", "tel");
    input.setAttribute("autocomplete", "tel-national");
    var label = input.id && form.querySelector('label[for="' + input.id + '"]');
    if (label) {
      label.firstChild.textContent = "Celular";
      input.setAttribute("aria-label", "Celular");
      // El mismo asterisco que Wix pone en los campos obligatorios.
      var star = form.querySelector("label span[aria-hidden]");
      if (star && !label.querySelector("span[aria-hidden]")) label.appendChild(star.cloneNode(true));
    }

    // «Email» es palabra en inglés: en este formulario se dice «Correo electrónico».
    var email = form.querySelector('input[type="email"]');
    var emailLabel = email && email.id && form.querySelector('label[for="' + email.id + '"]');
    if (emailLabel && emailLabel.firstChild) {
      emailLabel.firstChild.textContent = "Correo electrónico";
      email.setAttribute("aria-label", "Correo electrónico");
    }
    // Ayuda para describir la falla: con estos datos el técnico llega preparado.
    var message = form.querySelector("textarea");
    if (message && !message.placeholder) {
      message.placeholder = "Cuéntanos qué pasa, desde cuándo y en qué equipo (por ejemplo: el portátil no enciende desde ayer).";
    }

    // Lista de países en lugar del botón de Wix. Se ve solo el código corto («CO»,
    // «+1»); al tocarlo se abre la lista con los nombres completos.
    var picker = document.createElement("span");
    picker.className = "cel-pais";
    var shown = document.createElement("span");
    shown.className = "cel-pais-texto";
    shown.setAttribute("aria-hidden", "true");
    var select = document.createElement("select");
    select.setAttribute("aria-label", "País del celular");
    PHONE_COUNTRIES.forEach(function (country) {
      var option = document.createElement("option");
      option.value = country.id;
      option.textContent = country.name;
      select.appendChild(option);
    });
    picker.appendChild(shown);
    picker.appendChild(select);
    var trigger = form.querySelector('[data-field-type="CONTACTS_PHONE"] [data-hook="country-selector-trigger"]');
    if (trigger) trigger.parentNode.replaceChild(picker, trigger);
    else input.parentNode.insertBefore(picker, input);

    var check = function () {
      var country = phoneCountry(input);
      if (country.format) applyFormat(input, country.max, country.format);
      input.setCustomValidity(phoneProblem(input));
    };
    var choose = function () {
      var country = PHONE_COUNTRIES.filter(function (c) { return c.id === select.value; })[0] || PHONE_COUNTRIES[0];
      input.setAttribute("data-pais", country.id);
      shown.textContent = country.short + " ▾";
      input.placeholder = country.example;
      if (!country.dial && !input.value.trim()) input.value = "+";
      if (country.dial && input.value.trim() === "+") input.value = "";
      check();
    };
    select.addEventListener("change", function (event) {
      choose();
      if (event.isTrusted) input.focus();
    });
    input.addEventListener("input", check);
    choose();
  }

  /* Teléfono fijo (opcional) con el indicativo de la ciudad (pedido del usuario,
     28/11/2026). Desde 2021 los fijos en Colombia tienen 10 dígitos: «60» + el número
     de la región + los 7 dígitos de siempre. Al escribir la ciudad se detecta el
     indicativo y se muestra delante del campo, entre paréntesis («(605)»; los fijos
     no llevan +57, corrección del usuario), y el cliente
     solo escribe los 7 dígitos. Si la ciudad no está en la lista, escribe los 10.
     Fuente: Circular CRC 127 de 2020 (San Andrés usa el 608). */
  var LANDLINE_BY_DEPARTMENT = {
    "601": ["bogota", "cundinamarca"],
    "602": ["cauca", "narino", "valle", "valle del cauca"],
    "604": ["antioquia", "cordoba", "choco"],
    "605": ["atlantico", "bolivar", "cesar", "la guajira", "guajira", "magdalena", "sucre"],
    "606": ["caldas", "quindio", "risaralda"],
    "607": ["arauca", "norte de santander", "santander"],
    "608": ["amazonas", "boyaca", "casanare", "caqueta", "guaviare", "guainia", "huila", "meta",
            "tolima", "putumayo", "san andres", "san andres y providencia", "vaupes", "vichada"]
  };
  var LANDLINE_BY_CITY = {
    "601": ["bogota", "soacha", "girardot", "zipaquira", "chia", "facatativa", "fusagasuga", "mosquera", "madrid", "funza", "cajica"],
    "602": ["cali", "pasto", "popayan", "palmira", "buenaventura", "tulua", "jamundi", "cartago", "buga", "ipiales", "tumaco"],
    "604": ["medellin", "monteria", "quibdo", "bello", "itagui", "envigado", "rionegro", "sabaneta", "apartado", "turbo", "caldas antioquia"],
    "605": ["barranquilla", "cartagena", "santa marta", "valledupar", "sincelejo", "riohacha", "soledad", "malambo", "maicao", "cienaga", "magangue"],
    "606": ["pereira", "manizales", "armenia", "dosquebradas", "la dorada", "calarca", "santa rosa de cabal"],
    "607": ["cucuta", "bucaramanga", "floridablanca", "giron", "piedecuesta", "barrancabermeja", "ocana", "pamplona", "villa del rosario"],
    "608": ["ibague", "villavicencio", "neiva", "tunja", "florencia", "yopal", "san andres", "leticia", "mocoa",
            "san jose del guaviare", "inirida", "mitu", "puerto carreno", "sogamoso", "duitama", "pitalito",
            "espinal", "acacias", "chiquinquira", "aguazul"]
  };

  function plainText(text) {
    return (text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/\bd\.?\s*c\.?/g, "").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  }

  function findInTable(table, name) {
    var code = "";
    Object.keys(table).forEach(function (key) {
      if (!code && table[key].indexOf(name) !== -1) code = key;
    });
    return code;
  }

  // «Barranquilla», «Bello, Antioquia» o «Antioquia» → «605», «604», «604».
  function landlineCode(cityText) {
    var parts = (cityText || "").split(/[,\-(]/).map(plainText).filter(Boolean);
    for (var i = 0; i < parts.length; i++) {
      var code = findInTable(LANDLINE_BY_CITY, parts[i]);
      if (code) return code;
    }
    for (var j = parts.length - 1; j >= 0; j--) {
      var byDepartment = findInTable(LANDLINE_BY_DEPARTMENT, parts[j]);
      if (byDepartment) return byDepartment;
    }
    return "";
  }

  // Número completo para el correo y la cuenta: «(605) 123 4567».
  function landlineFull(input) {
    var digits = input.value.replace(/\D/g, "");
    if (!digits) return "";
    var code = input.getAttribute("data-indicativo") || "";
    if (digits.length === 10 && digits.indexOf("60") === 0) code = "";
    var all = code + digits;
    return "(" + all.slice(0, 3) + ") " + groupDigits(all.slice(3), [3, 4]);
  }

  function landlineProblem(input) {
    var digits = input.value.replace(/\D/g, "");
    if (!digits) return "";
    var code = input.getAttribute("data-indicativo");
    if (digits.length === 10 && digits.indexOf("60") === 0) return "";
    if (code && digits.length === 7) return "";
    return code
      ? "Escribe los 7 dígitos del teléfono fijo (ej. 123 4567); el indicativo " + code + " ya está puesto."
      : "Escribe el fijo con su indicativo, 10 dígitos que empiezan por 60 (ej. (601) 234 5678).";
  }

  function initLandline() {
    var form = document.querySelector('form[aria-label="Solicitud de soporte de TI"]');
    var input = form && form.querySelector("#form-field-input-telefono_fijo");
    var city = form && form.querySelector("#form-field-input-ciudad");
    if (!input || !city || input.hasAttribute("data-fijo")) return;
    input.setAttribute("data-fijo", "");
    input.setAttribute("inputmode", "tel");
    input.setAttribute("autocomplete", "off");
    var box = input.parentNode;
    box.classList.add("fijo-caja");
    var prefix = document.createElement("span");
    prefix.className = "fijo-indicativo";
    prefix.setAttribute("aria-hidden", "true");
    box.insertBefore(prefix, input);

    var update = function () {
      var code = landlineCode(city.value);
      if (code) {
        input.setAttribute("data-indicativo", code);
        prefix.textContent = "(" + code + ")";
        input.placeholder = "123 4567";
        input.setAttribute("aria-label", "Teléfono fijo, indicativo " + code + " ya puesto");
      } else {
        input.removeAttribute("data-indicativo");
        prefix.textContent = "";
        input.placeholder = "(601) 234 5678";
        input.setAttribute("aria-label", "Teléfono fijo con indicativo");
      }
      var digits = input.value.replace(/\D/g, "");
      var long = !code || (digits.length > 7 && digits.indexOf("60") === 0);
      formatWhileTyping(input, long ? [3, 3, 4] : [3, 4], 10, long);
      input.setCustomValidity(landlineProblem(input));
    };
    // En celular, las filas con teléfonos van en una sola columna para que el número
    // completo quepa (site-overrides.css, .fila-apilada).
    var celular = form.querySelector('[data-field-type="CONTACTS_PHONE"]');
    if (celular && celular.parentElement) celular.parentElement.classList.add("fila-apilada");
    var fijoRow = input.closest("[data-extra-field]");
    if (fijoRow) fijoRow.classList.add("fila-apilada");
    input.addEventListener("input", update);
    city.addEventListener("input", update);
    city.addEventListener("change", update);
    update();
  }

  /* Campos de ubicación del formulario de soporte (Ciudad, Barrio y Dirección).
     El formulario viene de Wix y no los tenía. Se agregan desde aquí, y no en el
     HTML, para que no se pierdan cuando se vuelva a exportar el sitio: se copia
     una fila existente (Nombre | Apellido) para conservar exactamente el mismo
     diseño, y se cambian sus textos. Ciudad es obligatoria; Barrio y Dirección
     son opcionales. La ciudad sugiere las principales del país mientras se escribe. */
  var COLOMBIAN_CITIES = [
    "Bogotá D.C.", "Medellín", "Cali", "Barranquilla", "Cartagena", "Cúcuta", "Bucaramanga",
    "Pereira", "Santa Marta", "Ibagué", "Manizales", "Villavicencio", "Pasto", "Montería",
    "Neiva", "Armenia", "Valledupar", "Sincelejo", "Popayán", "Tunja", "Riohacha", "Florencia",
    "Quibdó", "Yopal", "Arauca", "San Andrés", "Leticia", "Mocoa", "San José del Guaviare",
    "Inírida", "Mitú", "Puerto Carreño", "Soacha", "Bello", "Itagüí", "Envigado", "Soledad",
    "Palmira", "Buenaventura", "Floridablanca", "Dosquebradas", "Tuluá", "Girardot",
    "Zipaquirá", "Chía", "Facatativá", "Fusagasugá", "Rionegro", "Sogamoso", "Duitama"
  ];
  // auth.js también usa la lista (formulario «Trabaja con nosotros»).
  window.InfinityCities = COLOMBIAN_CITIES;

  // templateRow es una cuadrícula de Wix con 4 hijos: [etiqueta 1, campo 1, etiqueta 2, campo 2].
  function buildExtraField(templateRow, fields) {
    var row = templateRow.cloneNode(true);
    row.setAttribute("data-extra-field", "");
    var kids = Array.prototype.slice.call(row.children);
    for (var i = 0; i < 2; i++) {
      var labelCell = kids[i * 2];
      var fieldCell = kids[i * 2 + 1];
      var spec = fields[i];
      if (!spec) {
        // Celda sobrante: se elimina y la primera ocupa todo el ancho (12 columnas).
        row.removeChild(labelCell);
        row.removeChild(fieldCell);
        kids[0].style.gridColumn = "1 / span 12";
        kids[1].style.gridColumn = "1 / span 12";
        continue;
      }
      var id = "form-field-input-" + spec.key;
      var input = fieldCell.querySelector("input");
      if (spec.options) {
        // Lista desplegable con el mismo estilo del campo de Wix.
        var select = document.createElement("select");
        select.className = input.className;
        // Igual a los demás campos: sin caja, solo la línea inferior.
        select.style.color = "#F1F6F7";
        select.style.background = "transparent";
        select.style.border = "0";
        select.style.borderBottom = "1px solid rgba(241, 246, 247, 0.6)";
        select.style.borderRadius = "0";
        select.style.padding = "8px 0";
        select.style.width = "100%";
        select.style.fontFamily = "inherit";
        select.style.fontSize = "14px";
        select.style.cursor = "pointer";
        spec.options.forEach(function (text, index) {
          var option = document.createElement("option");
          option.value = index === 0 && spec.placeholder ? "" : text;
          option.textContent = text;
          option.style.background = "#08191E";
          select.appendChild(option);
        });
        // El contenedor de Wix dibuja una caja alrededor de las listas; se quita.
        input.parentNode.style.border = "0";
        input.parentNode.style.background = "transparent";
        input.parentNode.replaceChild(select, input);
        input = select;
      }
      input.id = id;
      input.name = spec.key;
      if (!spec.options) input.value = "";
      input.required = !!spec.required;
      input.removeAttribute("aria-describedby");
      input.setAttribute("autocomplete", spec.autocomplete || "off");
      input.setAttribute("data-empty-state", "true");
      if (spec.list) input.setAttribute("list", spec.list);
      fieldCell.setAttribute("data-hook", "form-field-" + spec.key);
      var label = labelCell.querySelector("label");
      if (label) {
        label.setAttribute("for", id);
        // Se cambia solo el texto de la etiqueta; el asterisco de Wix se deja si es obligatorio.
        var walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
        var texts = [];
        while (walker.nextNode()) texts.push(walker.currentNode);
        texts.forEach(function (node, index) {
          if (index === 0) node.textContent = spec.label;
          else if (!spec.required) node.textContent = "";
        });
      }
    }
    return row;
  }

  function initSupportExtraFields() {
    var form = document.querySelector('form[aria-label="Solicitud de soporte de TI"]');
    if (!form || form.querySelector("[data-extra-field]")) return;
    var lastName = form.querySelector('[data-hook^="form-field-last_name"]');
    var message = form.querySelector('[data-hook^="form-field-long_answer"]');
    if (!lastName || !message) return;
    var templateRow = lastName.parentElement; // la cuadrícula de la fila Nombre | Apellido
    var messageRow = message.parentElement;

    var list = document.createElement("datalist");
    list.id = "colombian-cities";
    COLOMBIAN_CITIES.forEach(function (city) {
      var option = document.createElement("option");
      option.value = city;
      list.appendChild(option);
    });
    form.appendChild(list);

    var rowA = buildExtraField(templateRow, [
      { key: "ciudad", label: "Ciudad", required: true, autocomplete: "address-level2", list: "colombian-cities" },
      { key: "barrio", label: "Barrio", required: false, autocomplete: "off" }
    ]);
    var rowB = buildExtraField(templateRow, [
      { key: "direccion", label: "Dirección", required: false, autocomplete: "street-address" },
      { key: "telefono_fijo", label: "Teléfono fijo", required: false, autocomplete: "off" }
    ]);
    // Tipo de falla: ayuda a enviar al técnico indicado (el técnico puede corregirlo).
    var rowC = buildExtraField(templateRow, [
      {
        key: "tipo_falla",
        label: "Tipo de falla",
        required: true,
        placeholder: true,
        options: ["Elige una opción", "Red / internet", "Computador / hardware", "Impresora", "Cámaras / seguridad", "Programas / software", "Mantenimiento preventivo", "Otro"]
      }
    ]);
    messageRow.parentElement.insertBefore(rowA, messageRow);
    messageRow.parentElement.insertBefore(rowB, messageRow);
    messageRow.parentElement.insertBefore(rowC, messageRow);
  }

  /* Cuadros de texto largos (por ejemplo "Mensaje"): crecen solos mientras se
     escribe, para que el texto completo siempre quede a la vista sin barra de
     desplazamiento, y no tienen límite de caracteres. La altura de Wix se usa
     como mínimo, así el cuadro nunca se ve más pequeño que en el diseño. */
  function autoGrow(textarea) {
    textarea.style.height = "auto";
    textarea.style.height = Math.max(textarea.scrollHeight, textarea._minHeight || 0) + "px";
  }

  function initAutoGrowTextareas() {
    Array.prototype.forEach.call(document.querySelectorAll("form textarea"), function (textarea) {
      textarea.removeAttribute("maxlength");
      textarea._minHeight = textarea.getBoundingClientRect().height;
      // Wix fija la altura de los contenedores del cuadro (hasta su fila de la
      // cuadrícula). Se cambia por una altura mínima para que crezcan con el texto.
      var box = textarea.parentElement;
      while (box && box.tagName !== "FORM" && window.getComputedStyle(box).display !== "grid") {
        box.style.minHeight = box.getBoundingClientRect().height + "px";
        box.style.height = "auto";
        box = box.parentElement;
      }
      textarea.style.overflowY = "hidden";
      textarea.style.resize = "none";
      autoGrow(textarea);
      textarea.addEventListener("input", function () {
        autoGrow(textarea);
      });
      // Al vaciar el formulario después de enviarlo, vuelve a su tamaño original.
      if (textarea.form) {
        textarea.form.addEventListener("reset", function () {
          setTimeout(function () {
            autoGrow(textarea);
          }, 0);
        });
      }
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
          if (field.closest(".cel-pais")) return; // el país va dentro del celular
          var key = fieldLabel(field, form);
          if (field.type === "checkbox") {
            payload[key] = field.checked ? "Sí" : "No";
          } else if (field.type === "radio") {
            if (field.checked) payload[key] = field.value;
          } else if (field.hasAttribute("data-celular")) {
            if (field.value.trim()) payload[key] = phoneFull(field);
          } else if (field.hasAttribute("data-fijo")) {
            if (field.value.trim()) payload[key] = landlineFull(field);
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
        var isSupport = formName === "Solicitud de soporte de TI";
        // FormSubmit a veces tarda hasta medio minuto; se avisa para que no se envíe dos veces.
        showStatus(form, "sending", isSupport ? "Enviando tu solicitud… puede tardar unos segundos, no cierres la página." : "Enviando…");
        // Si el cliente inició sesión, la solicitud de soporte también se guarda en
        // su cuenta («Mis solicitudes») y devuelve su número («#INF-0012»).
        var saved = Promise.resolve(false);
        if (isSupport && window.InfinityAuth) {
          saved = window.InfinityAuth.saveSupportRequest(payload).catch(function () {
            return false;
          });
        }
        var finished = false;
        var finish = function (ticket) {
          if (finished) return;
          finished = true;
          clearTimeout(slowTimer);
          form.removeAttribute("data-sending");
          form.reset();
          Array.prototype.forEach.call(form.elements, function (field) {
            if (/^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName)) syncFieldState(field);
          });
          // Vuelve a Colombia en el país del celular (y a su ejemplo).
          var country = form.querySelector(".cel-pais select");
          if (country) country.dispatchEvent(new Event("change"));
          var text = "¡Gracias! Recibimos tu mensaje y te responderemos pronto.";
          if (isSupport) {
            text = ticket
              ? "¡Listo! Recibimos tu solicitud " + ticket + ". Un técnico te contactará pronto y puedes seguir el avance en «Mis solicitudes»."
              : "¡Listo! Recibimos tu solicitud. Un técnico te contactará pronto por celular o por correo.";
          }
          showStatus(form, "ok", text);
        };
        var fail = function () {
          if (finished) return;
          finished = true;
          clearTimeout(slowTimer);
          form.removeAttribute("data-sending");
          showStatus(
            form,
            "error",
            "No pudimos enviar tu solicitud. Revisa tu conexión a internet e inténtalo de nuevo, o escríbenos a diomedesjpp@hotmail.com."
          );
        };
        // FormSubmit (el aviso por correo al equipo) a veces tarda hasta ~45 s. Si en
        // 8 s no ha respondido, se avisa que sigue en proceso para que no lo envíen
        // de nuevo.
        var slowTimer = setTimeout(function () {
          if (!finished) showStatus(form, "sending", "Seguimos enviando tu solicitud… el correo a veces tarda hasta un minuto. No cierres la página ni la envíes de nuevo.");
        }, 8000);

        // Con sesión: la solicitud se guarda en la cuenta en 1–2 s; apenas tiene su
        // número se confirma al cliente y el correo sigue enviándose por detrás
        // (pedido del usuario, 29/11/2026: «se demora mucho en enviar la solicitud»).
        saved.then(function (ticket) {
          if (ticket) finish(ticket);
        });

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
            return saved.then(finish);
          })
          .catch(function () {
            // Si el correo falló pero la solicitud quedó guardada en la cuenta, el
            // equipo ya la ve en el Panel: se confirma para que no la repita.
            return saved.then(function (ticket) {
              if (ticket) finish(ticket);
              else fail();
            });
          });
      });
    });
  }

  /* ------------------------------------------------------------ navegación */
  /* Barra superior que se oculta al bajar y reaparece al subir, para dejar más
     espacio al contenido y evitar que al final se vean dos logos (el de la barra y
     el del pie de página). En Inicio la barra de Wix es "sticky"; en las demás
     páginas lo fijo es una capa interna (…-pinned-layer). Se oculta la que exista. */
  /* Según la página, Wix deja la barra fija de tres formas: el <header> es
     "sticky" (Inicio), está dentro de una capa fija "…-pinned-layer" (Nosotros,
     Soluciones, Noticias) o no es fija (Soporte, Políticas). En este último caso
     se vuelve "sticky", para que todas las páginas se comporten igual. */
  function stickyHeaderLayer() {
    var header = document.querySelector("header");
    if (!header) return null;
    var position = window.getComputedStyle(header).position;
    var pinnedParent = header.parentElement && /-pinned-layer$/.test(header.parentElement.id);
    if (position !== "sticky" && position !== "fixed" && !pinnedParent) {
      header.style.position = "sticky";
      header.style.top = "0";
      header.style.zIndex = "51";
    }
    return header;
  }

  function initAutoHideHeader() {
    var layer = stickyHeaderLayer();
    if (!layer) return;
    var header = document.querySelector("header");
    layer.classList.add("is-autohide");
    var lastY = window.scrollY;
    var ticking = false;

    function update() {
      ticking = false;
      var y = window.scrollY;
      var headerHeight = header.getBoundingClientRect().height || 100;
      var menuOpen = !!header.querySelector('[aria-expanded="true"]');
      var focusInside = header.contains(document.activeElement) && document.activeElement !== document.body;
      if (y <= headerHeight || menuOpen || focusInside) {
        layer.classList.remove("is-hidden");
      } else if (y > lastY + 4) {
        layer.classList.add("is-hidden");
      } else if (y < lastY - 4) {
        layer.classList.remove("is-hidden");
      }
      lastY = y;
    }

    window.addEventListener(
      "scroll",
      function () {
        if (!ticking) {
          ticking = true;
          window.requestAnimationFrame(update);
        }
      },
      { passive: true }
    );
    // Si se navega con Tab hasta el menú estando oculto, vuelve a aparecer.
    header.addEventListener("focusin", function () {
      layer.classList.remove("is-hidden");
    });
  }

  /* Botón circular para volver arriba. Para no estorbar la lectura:
     - solo aparece después de bajar casi una pantalla y mientras el usuario se
       desplaza por la página;
     - se oculta solo cuando deja de desplazarse 2,5 segundos;
     - no se oculta mientras el mouse está encima o tiene el foco del teclado;
     - si el mouse se acerca a la esquina inferior derecha, vuelve a mostrarse. */
  var BACK_TO_TOP_IDLE_MS = 2500;

  function initBackToTop() {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "back-to-top";
    button.setAttribute("aria-label", "Volver arriba");
    button.title = "Volver arriba";
    button.innerHTML =
      '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">' +
      '<path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    document.body.appendChild(button);

    var hideTimer = null;
    var hovering = false;

    function farEnough() {
      return window.scrollY > window.innerHeight * 0.8;
    }

    function hide() {
      button.classList.remove("is-visible");
    }

    function scheduleHide() {
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(function () {
        if (!hovering && document.activeElement !== button) hide();
      }, BACK_TO_TOP_IDLE_MS);
    }

    function show() {
      if (!farEnough()) {
        hide();
        return;
      }
      button.classList.add("is-visible");
      scheduleHide();
    }

    window.addEventListener("scroll", show, { passive: true });

    // Acercar el mouse a la esquina inferior derecha también lo muestra.
    document.addEventListener(
      "mousemove",
      function (event) {
        if (window.innerWidth - event.clientX < 120 && window.innerHeight - event.clientY < 120) show();
      },
      { passive: true }
    );

    button.addEventListener("mouseenter", function () {
      hovering = true;
      window.clearTimeout(hideTimer);
    });
    button.addEventListener("mouseleave", function () {
      hovering = false;
      scheduleHide();
    });
    button.addEventListener("blur", scheduleHide);

    button.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: reducedMotion.matches ? "auto" : "smooth" });
      button.blur();
    });
  }

  /* Bordes difuminados de la ventana: dos franjas fijas (arriba y abajo) que funden
     con el negro el contenido que queda cortado en las orillas, para que solo se
     lea la sección que se está viendo y no los restos de la anterior o la
     siguiente. La de arriba empieza bajo la barra cuando la barra está visible.
     La de abajo se apaga al estar al inicio (el título de la portada va pegado
     al borde inferior) y al llegar al final de la página (para leer el pie). */
  function initEdgeFades() {
    var top = document.createElement("div");
    var bottom = document.createElement("div");
    top.className = "edge-fade edge-fade--top";
    bottom.className = "edge-fade edge-fade--bottom";
    top.setAttribute("aria-hidden", "true");
    bottom.setAttribute("aria-hidden", "true");
    document.body.appendChild(top);
    document.body.appendChild(bottom);

    var header = document.querySelector("header");
    var layer = document.querySelector(".is-autohide");
    var ticking = false;

    function update() {
      ticking = false;
      var headerVisible = header && !(layer && layer.classList.contains("is-hidden"));
      var headerBottom = headerVisible ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
      top.style.transform = "translateY(" + headerBottom + "px)";
      var y = window.scrollY;
      var atEnd = y + window.innerHeight >= document.documentElement.scrollHeight - 4;
      top.classList.toggle("is-on", y > 20);
      bottom.classList.toggle("is-on", y > 80 && !atEnd);
    }

    function request() {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    // La barra se oculta con una transición: se vuelve a medir al terminar.
    if (layer) layer.addEventListener("transitionend", request);
    update();
  }

  /* Ajuste automático a las secciones ("snap" suave). Cuando el usuario deja de
     desplazarse cerca del comienzo de una sección (a menos de ~30 % de la altura
     de la pantalla), la página se acomoda sola para encuadrarla. Si está a mitad
     de una sección larga, no hace nada, para no interrumpir la lectura.
     - No se aplica en la página de Políticas (texto largo para leer de corrido).
     - Solo en escritorio (en el celular el desplazamiento táctil ya es natural).
     - Se desactiva si el sistema pide reducir el movimiento.
     - Si la barra superior está visible, deja el comienzo de la sección justo
       debajo de ella. */
  var SNAP_THRESHOLD = 0.3;
  var SNAP_IDLE_MS = 180;

  function initSectionSnap() {
    // Sin ajuste en Políticas (decisión del usuario) ni en «Trabaja con nosotros» (tiene formulario largo).
    if (/politicas|trabaja-con-nosotros|testimonios/i.test(location.pathname)) return;
    if (reducedMotion.matches) return;
    var desktop = window.matchMedia("(min-width: 1024px)");

    var header = document.querySelector("header");
    var layer = document.querySelector(".is-autohide");
    var timer = null;
    var snapping = false;
    var lastY = window.scrollY;
    var direction = 1;

    function pageTop(element) {
      return element.getBoundingClientRect().top + window.scrollY;
    }

    function targets() {
      var list = [0];
      Array.prototype.forEach.call(document.querySelectorAll("main section, footer"), function (element) {
        if (element.closest("header")) return;
        // Solo las secciones de primer nivel de la página.
        var parentSection = element.parentElement && element.parentElement.closest("main section");
        if (parentSection) return;
        list.push(Math.round(pageTop(element)));
      });
      return list;
    }

    function snap() {
      if (!desktop.matches || snapping) return;
      var active = document.activeElement;
      if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
      var y = window.scrollY;
      var maxY = document.documentElement.scrollHeight - window.innerHeight;
      if (y <= 0 || y >= maxY - 2) return;
      var headerOffset = header && layer && !layer.classList.contains("is-hidden") ? header.getBoundingClientRect().height : 0;
      // Solo se acomoda hacia donde el usuario se estaba moviendo (nunca lo
      // devuelve hacia atrás), con un pequeño margen de tolerancia.
      var best = null;
      targets().forEach(function (top) {
        var goal = Math.min(maxY, Math.max(0, top - (top === 0 ? 0 : headerOffset)));
        var ahead = direction > 0 ? goal >= y - 24 : goal <= y + 24;
        if (!ahead) return;
        var distance = Math.abs(goal - y);
        if (best === null || distance < best.distance) best = { goal: goal, distance: distance };
      });
      if (!best || best.distance < 3 || best.distance > window.innerHeight * SNAP_THRESHOLD) return;
      snapping = true;
      window.scrollTo({ top: best.goal, behavior: "smooth" });
      window.setTimeout(function () {
        snapping = false;
        lastY = window.scrollY;
      }, 700);
    }

    window.addEventListener(
      "scroll",
      function () {
        if (snapping) return;
        var y = window.scrollY;
        if (y !== lastY) direction = y > lastY ? 1 : -1;
        lastY = y;
        window.clearTimeout(timer);
        timer = window.setTimeout(snap, SNAP_IDLE_MS);
      },
      { passive: true }
    );
  }

  /* ------------------------------------------------------------ menú del celular */
  /* En pantallas de menos de 1024px, el encabezado de Wix ocupaba casi un tercio de la
     pantalla y su botón de menú (hamburguesa) no abría: depende de código de Wix que no
     viene en la exportación. Aquí se pone una barra delgada propia: logo a la izquierda
     y el botón de menú en la esquina derecha, que despliega hacia abajo las páginas y
     las opciones de la cuenta. En computador no cambia nada (lo controla el CSS). */
  var MOBILE_MENU_LINKS = [
    ["Inicio", "index.html"],
    ["Nosotros", "nosotros.html"],
    ["Portafolio", "soluciones.html"],
    ["Noticias", "noticias.html"],
    ["Soporte", "soporte.html"],
    ["Testimonios", "testimonios.html"],
    ["Trabaja con nosotros", "trabaja-con-nosotros.html"]
  ];

  function initMobileMenu() {
    var header = document.querySelector("header");
    if (!header || header.querySelector(".m-header")) return;
    var current = location.pathname.split("/").pop() || "index.html";

    var bar = document.createElement("div");
    bar.className = "m-header";
    bar.innerHTML =
      '<a class="m-brand" href="index.html" aria-label="Infinity Systems, ir al inicio">' +
      '<img src="public/img/logo-completo.webp" alt="" width="118" height="40"></a>' +
      '<button type="button" class="m-toggle" aria-expanded="false" aria-controls="m-menu" aria-label="Abrir menú">' +
      "<span></span><span></span><span></span></button>";
    var menu = document.createElement("nav");
    menu.id = "m-menu";
    menu.className = "m-menu";
    menu.hidden = true;
    menu.setAttribute("aria-label", "Menú principal");
    header.insertBefore(bar, header.firstChild);
    document.body.appendChild(menu);
    var toggle = bar.querySelector(".m-toggle");

    function item(text, onClick, href, isCurrent) {
      var node = document.createElement(href ? "a" : "button");
      node.className = "m-item";
      node.textContent = text;
      if (href) {
        node.setAttribute("href", href);
        if (isCurrent) node.setAttribute("aria-current", "page");
      } else {
        node.type = "button";
      }
      if (onClick) {
        node.addEventListener("click", function (event) {
          if (!href) event.preventDefault();
          close();
          onClick();
        });
      }
      return node;
    }

    function paint() {
      menu.innerHTML = "";
      MOBILE_MENU_LINKS.forEach(function (link) {
        var isCurrent = current === link[1] || current + ".html" === link[1];
        menu.appendChild(item(link[0], null, link[1], isCurrent));
      });
      var auth = window.InfinityAuth;
      var info = auth && auth.state ? auth.state() : null;
      if (!info) return;
      var line = document.createElement("hr");
      line.className = "m-sep";
      menu.appendChild(line);
      if (!info.signedIn) {
        var signIn = item("Iniciar sesión", function () { auth.openSignIn(); });
        signIn.classList.add("m-accent");
        menu.appendChild(signIn);
        return;
      }
      var who = document.createElement("p");
      who.className = "m-who";
      who.textContent = "Hola, " + info.name;
      menu.appendChild(who);
      menu.appendChild(item("Mis solicitudes", function () { auth.openRequests(); }));
      if (info.staff) menu.appendChild(item("Panel Técnico", null, "panel.html"));
      menu.appendChild(item("Cerrar sesión", function () { auth.signOut(); }));
    }

    function open() {
      paint();
      menu.style.top = Math.max(0, header.getBoundingClientRect().bottom) + "px";
      menu.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      toggle.setAttribute("aria-label", "Cerrar menú");
      bar.classList.add("is-open");
    }

    function close() {
      menu.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Abrir menú");
      bar.classList.remove("is-open");
    }

    toggle.addEventListener("click", function () {
      if (menu.hidden) open();
      else close();
    });
    document.addEventListener("click", function (event) {
      if (!menu.hidden && !menu.contains(event.target) && !bar.contains(event.target)) close();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !menu.hidden) {
        close();
        toggle.focus();
      }
    });
    window.addEventListener("scroll", function () { if (!menu.hidden) close(); }, { passive: true });
    window.addEventListener("resize", function () { if (window.innerWidth >= 1024) close(); });
  }

  /* ------------------------------------------------------------ pie de página */
  /* Enlaces del pie: Wix los dejó con otro nombre y otro orden que el menú
     ("Visión" llevaba a Nosotros y faltaba Inicio). Se rehacen con el mismo orden
     del menú, copiando un párrafo existente para conservar el estilo. Además, el
     enlace "www.infinitysystems.tech" abría el correo; ahora lleva al inicio. */
  var FOOTER_LINKS = [
    ["Inicio", "index.html"],
    ["Nosotros", "nosotros.html"],
    ["Portafolio", "soluciones.html"],
    ["Noticias", "noticias.html"],
    ["Soporte", "soporte.html"],
    ["Testimonios", "testimonios.html"],
    ["Trabaja con nosotros", "trabaja-con-nosotros.html"],
    ["Política de Privacidad", "politicas.html"]
  ];

  function initFooterLinks() {
    var footer = document.querySelector("footer");
    if (!footer) return;

    var list = footer.querySelector('[id$="_r_comp-ml9vl83p"]');
    var template = list && list.querySelector("p");
    if (list && template) {
      var current = location.pathname.split("/").pop() || "index.html";
      var paragraphs = FOOTER_LINKS.map(function (item) {
        var paragraph = template.cloneNode(true);
        var link = paragraph.querySelector("a");
        link.textContent = item[0];
        link.setAttribute("href", item[1]);
        if (current === item[1] || current + ".html" === item[1]) link.setAttribute("aria-current", "page");
        return paragraph;
      });
      while (list.firstChild) list.removeChild(list.firstChild);
      paragraphs.forEach(function (paragraph) {
        list.appendChild(paragraph);
      });
    }

    Array.prototype.forEach.call(footer.querySelectorAll('a[href^="mailto:"]'), function (link) {
      if (/infinitysystems\.tech/i.test(link.textContent)) link.setAttribute("href", "index.html");
    });
  }

  /* ------------------------------------------------------------ cuentas */
  /* Carga el inicio de sesión (Supabase + public/js/auth.js) en todas las páginas.
     Se agrega desde aquí para no tocar el HTML exportado de Wix. */
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = src;
      script.defer = true;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function initAccounts() {
    var css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "public/css/auth.css";
    document.head.appendChild(css);
    // La librería de Supabase pesa 216 KB: se baja cuando la página ya cargó.
    afterLoad(function () {
      loadScript("public/vendor/supabase/supabase.js")
        .then(function () {
          return loadScript("public/js/auth.js");
        })
        .catch(function () {});
    });
  }

  /* ---------------------------------------------- entradas propias (difuminado)
     Títulos que en Wix no tenían efecto de entrada y que el usuario pidió que
     aparezcan como «Impulsamos tu mundo…» (difuminado suave, 2 s). Wix no deja
     agregarlos sin volver a exportar, así que se hace aquí: el título empieza
     oculto y, cuando asoma en pantalla, corre la animación «entrada-difuminado»
     de site-overrides.css. Con «reducir movimiento» no se anima nada. */
  var ENTRADAS_PROPIAS = [
    "comp-ml9iphn7", // Inicio › «Orgullosos de nuestras cifras»
    "comp-ml9jbiby" // Inicio › título «Cómo funciona» (antes «Nuestros socios»)
  ];

  function initEntradasPropias() {
    if (!("IntersectionObserver" in window)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("entrada-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.15 }
    );
    ENTRADAS_PROPIAS.forEach(function (id) {
      var element = document.getElementById(id);
      if (!element) return;
      element.classList.add("entrada-propia");
      observer.observe(element);
    });
    // Páginas propias (por ejemplo testimonios.html): todo lo que lleve el
    // atributo data-entrada recibe la misma entrada difuminada.
    document.querySelectorAll("[data-entrada]").forEach(function (element) {
      element.classList.add("entrada-propia");
      observer.observe(element);
    });
  }

  /* ------------------------------------------------------------ testimonios
     Datos en public/data/testimonios.json (solo clientes que autorizaron publicar
     en el formulario de Google; los agrega la tarea programada «Revisar
     testimonios de Infinity Systems»). Dos lugares:
     - Inicio › «Lo que dicen nuestros clientes»: dentro de «Cómo funciona», entre
       las tarjetas y el botón, solo con «minimo_para_mostrar» (3) o más, y con un
       enlace a la página completa.
     - testimonios.html: todos (de a 3 que rotan), con el promedio de estrellas y el total.
     Todo el texto se pone con textContent, nunca como HTML. */
  function testimonioCard(item) {
    var card = document.createElement("figure");
    card.className = "testimonio";

    var rating = Math.max(0, Math.min(5, Math.round(Number(item.calificacion) || 0)));
    if (rating) {
      var stars = document.createElement("div");
      stars.className = "testimonio-estrellas";
      // role="img": aria-label solo vale en elementos con un rol (axe «aria-allowed-attr»).
      stars.setAttribute("role", "img");
      stars.setAttribute("aria-label", "Calificación: " + rating + " de 5");
      stars.textContent = "★★★★★".slice(0, rating) + "☆☆☆☆☆".slice(0, 5 - rating);
      card.appendChild(stars);
    }

    var quote = document.createElement("blockquote");
    quote.textContent = "«" + String(item.texto).trim() + "»";
    card.appendChild(quote);

    var caption = document.createElement("figcaption");
    var name = document.createElement("strong");
    name.textContent = String(item.nombre).trim();
    caption.appendChild(name);
    if (item.ciudad) {
      caption.appendChild(document.createTextNode(" · " + String(item.ciudad).trim()));
    }
    card.appendChild(caption);
    return card;
  }

  /* Rotación semanal y revuelta (pedido del usuario, 29/11/2026): Inicio muestra cada
     semana 3 testimonios distintos, en orden aleatorio. Se arman «vueltas»: en cada
     vuelta la lista se revuelve (con una semilla fija por vuelta, así todos los
     visitantes ven lo mismo durante la semana) y se reparte de a 3 por semana; cuando
     ya salieron todos, empieza otra vuelta con otro orden. Así ninguno se repite antes
     de que hayan salido los demás. La semana empieza el lunes a las 00:00 de Colombia
     (UTC-5). Los testimonios nuevos que publica la tarea programada entran solos. */
  var TESTIMONIOS_POR_SEMANA = 3;

  function semanaActual() {
    var colombia = Date.now() - 5 * 3600000;
    // El 1 de enero de 1970 fue jueves: se corre 3 días para que la semana empiece el lunes.
    return Math.floor((colombia + 3 * 86400000) / (7 * 86400000));
  }

  // Generador de números «al azar» que da siempre la misma serie para la misma semilla.
  function azarConSemilla(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function revolver(items, seed) {
    var list = items.slice();
    var random = azarConSemilla(seed);
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1));
      var tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    }
    return list;
  }

  /* Todos los testimonios para el carrusel de Inicio: empieza por los 3 de la semana y
     sigue con los demás en el mismo orden revuelto de la vuelta. */
  function testimoniosEnOrdenDeLaSemana(items, count) {
    if (items.length <= count) return revolver(items, semanaActual());
    var weeksPerRound = Math.ceil(items.length / count);
    var week = semanaActual();
    var shuffled = revolver(items, Math.floor(week / weeksPerRound) * 7919 + items.length);
    var start = (week % weeksPerRound) * count;
    return shuffled.slice(start).concat(shuffled.slice(0, start));
  }

  function renderTestimoniosHome(host, items, minimum, perWeek) {
    if (items.length < minimum) return;
    var block = document.createElement("section");
    block.className = "testimonios";
    block.setAttribute("aria-labelledby", "testimonios-titulo");

    var title = document.createElement("h2");
    title.id = "testimonios-titulo";
    title.className = "testimonios-titulo";
    title.textContent = "Lo que dicen nuestros clientes";
    block.appendChild(title);

    var list = document.createElement("div");
    list.className = "testimonios-lista";
    block.appendChild(list);

    var more = document.createElement("a");
    more.className = "testimonios-ver-todos";
    more.href = "testimonios.html";
    more.textContent = "Ver todos los testimonios (" + items.length + ") →";
    block.appendChild(more);

    var button = host.querySelector(".cf-boton");
    host.insertBefore(block, button || null);
    // Rota como la página Testimonios (pedido del usuario, 11/12/2026): primero van los
    // 3 de la semana y después los demás, en el orden revuelto de la vuelta.
    rotarTestimonios(list, testimoniosEnOrdenDeLaSemana(items, perWeek || TESTIMONIOS_POR_SEMANA));
  }

  /* Inicio y página Testimonios: 3 tarjetas a la vista que rotan (pedido del usuario, 11/12/2026:
     «que solo queden 3 tarjetas y que se vayan rotando» en vez de las 9 a la vista).
     Rotan como «Próximos eventos» de la Iglesia Roca de Salvación (corrección del usuario,
     11/12/2026, que también pidió quitar el botón Pausar): cada 8 s avanza UNA tarjeta;
     la de la izquierda sale girando hacia la izquierda, las otras dos se corren un lugar
     y entra una nueva girando desde la derecha (con la flecha de atrás, al revés). Todas
     las tarjetas están en la misma casilla de la cuadrícula y se ubican con las clases
     tst-pos-0, tst-pos-1 y tst-pos-2, así todas miden lo que la más alta y la página no
     salta. Se ven 3 en computador, 2 en tableta y 1 en celular. Abajo, flechas y un
     punto por testimonio; en celular también se desliza con el dedo. Se detiene con el
     mouse encima, con el foco dentro, con la pestaña oculta y con «reducir movimiento»
     (ahí cambia sin animación; las flechas y los puntos siguen sirviendo). */
  var TESTIMONIOS_A_LA_VEZ = 3;
  var TESTIMONIOS_SEGUNDOS = 8;
  var TESTIMONIOS_GIRO_MS = 700; // igual que la transición de .tst-page .testimonio en testimonios.css

  function rotarTestimonios(list, items) {
    list.textContent = "";
    list.classList.add("tst-carrusel");
    var cards = items.map(function (item) {
      var card = testimonioCard(item);
      list.appendChild(card);
      return card;
    });

    var old = list.parentNode.querySelector(".tst-controles");
    if (old) old.remove();

    var phone = window.matchMedia("(max-width: 760px)");
    var narrow = window.matchMedia("(max-width: 1100px)");
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var current = 0;
    var perView = TESTIMONIOS_A_LA_VEZ;
    var hovered = false;
    var timer = null;

    function wrap(i) {
      return ((i % cards.length) + cards.length) % cards.length;
    }
    function rotates() {
      return cards.length > perView;
    }

    var controls = document.createElement("div");
    controls.className = "tst-controles";

    var prev = document.createElement("button");
    prev.type = "button";
    prev.className = "tst-flecha";
    prev.setAttribute("aria-label", "Testimonio anterior");
    prev.textContent = "‹";

    var dots = document.createElement("div");
    dots.className = "tst-puntos";
    var dotButtons = cards.map(function (card, index) {
      var dot = document.createElement("button");
      dot.type = "button";
      dot.className = "tst-punto";
      dot.setAttribute("aria-label", "Ver desde el testimonio " + (index + 1) + " de " + cards.length);
      dot.addEventListener("click", function () {
        show(index, index < current ? "atras" : "adelante");
        restart();
      });
      dots.appendChild(dot);
      return dot;
    });

    var next = document.createElement("button");
    next.type = "button";
    next.className = "tst-flecha";
    next.setAttribute("aria-label", "Testimonio siguiente");
    next.textContent = "›";

    controls.appendChild(prev);
    controls.appendChild(dots);
    controls.appendChild(next);
    list.parentNode.insertBefore(controls, list.nextSibling);

    function show(target, direction) {
      var before = {};
      for (var k = 0; k < perView; k++) before[wrap(current + k)] = true;
      current = wrap(target);
      var visible = [];
      for (var v = 0; v < perView; v++) visible.push(wrap(current + v));
      list.setAttribute("data-direccion", direction || "adelante");
      cards.forEach(function (card, index) {
        var position = visible.indexOf(index);
        card.classList.toggle("tst-pos-0", position === 0);
        card.classList.toggle("tst-pos-1", position === 1);
        card.classList.toggle("tst-pos-2", position === 2);
        var leaving = position === -1 && before[index] === true;
        card.classList.toggle("tst-sale", leaving);
        if (leaving) {
          window.setTimeout(function () { card.classList.remove("tst-sale"); }, TESTIMONIOS_GIRO_MS);
        }
        card.inert = position === -1; // las ocultas no reciben el foco del teclado
        card.setAttribute("aria-hidden", position === -1 ? "true" : "false");
      });
      dotButtons.forEach(function (dot, index) {
        dot.setAttribute("aria-current", index === current ? "true" : "false");
      });
    }

    function restart() {
      window.clearInterval(timer);
      timer = null;
      if (reduce || hovered || !rotates()) return;
      timer = window.setInterval(function () {
        if (!document.hidden) show(current + 1, "adelante");
      }, TESTIMONIOS_SEGUNDOS * 1000);
    }

    function setup() {
      var fits = phone.matches ? 1 : (narrow.matches ? 2 : TESTIMONIOS_A_LA_VEZ);
      perView = Math.max(1, Math.min(fits, cards.length));
      list.setAttribute("data-por-vista", String(perView));
      controls.hidden = !rotates();
      show(current, "adelante");
      restart();
    }

    prev.addEventListener("click", function () { show(current - 1, "atras"); restart(); });
    next.addEventListener("click", function () { show(current + 1, "adelante"); restart(); });

    var zone = list.parentNode;
    zone.addEventListener("mouseenter", function () { hovered = true; restart(); });
    zone.addEventListener("mouseleave", function () { hovered = false; restart(); });
    zone.addEventListener("focusin", function () { hovered = true; restart(); });
    zone.addEventListener("focusout", function () { hovered = false; restart(); });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { window.clearInterval(timer); timer = null; } else { restart(); }
    });

    // Deslizar con el dedo
    var startX = null;
    list.addEventListener("pointerdown", function (event) { startX = event.clientX; });
    list.addEventListener("pointerup", function (event) {
      if (startX === null || !rotates()) return;
      var distance = event.clientX - startX;
      startX = null;
      if (Math.abs(distance) > 50) {
        if (distance < 0) show(current + 1, "adelante"); else show(current - 1, "atras");
        restart();
      }
    });

    if (phone.addEventListener) {
      phone.addEventListener("change", setup);
      narrow.addEventListener("change", setup);
    }
    setup();
  }

  function renderTestimoniosPage(list, summary, items) {
    list.textContent = "";
    if (!items.length) {
      var empty = document.createElement("p");
      empty.className = "tst-vacio";
      empty.textContent = "Muy pronto publicaremos aquí las opiniones de nuestros clientes.";
      list.appendChild(empty);
      return;
    }
    rotarTestimonios(list, items);

    var rated = items.filter(function (item) {
      return Number(item.calificacion) >= 1;
    });
    if (summary && rated.length) {
      var total = rated.reduce(function (sum, item) {
        return sum + Math.min(5, Number(item.calificacion));
      }, 0);
      var average = total / rated.length;
      var rounded = Math.round(average);
      summary.textContent = "";

      var value = document.createElement("span");
      value.className = "tst-promedio";
      value.textContent = average.toFixed(1).replace(".", ",");
      summary.appendChild(value);

      var stars = document.createElement("span");
      stars.className = "tst-resumen-estrellas";
      // role="img": aria-label solo vale en elementos con un rol (axe «aria-prohibited-attr»).
      stars.setAttribute("role", "img");
      stars.setAttribute("aria-label", "Promedio: " + value.textContent + " de 5");
      stars.textContent = "★★★★★".slice(0, rounded) + "☆☆☆☆☆".slice(0, 5 - rounded);
      summary.appendChild(stars);

      var count = document.createElement("span");
      count.className = "tst-resumen-total";
      count.textContent = items.length === 1 ? "1 opinión" : items.length + " opiniones";
      summary.appendChild(count);
    }
  }

  function initTestimonios() {
    var host = document.getElementById("como-funciona-pasos");
    var pageList = document.getElementById("testimonios-pagina");
    if ((!host && !pageList) || !window.fetch) return;
    fetch("public/data/testimonios.json", { cache: "no-cache" })
      .then(function (response) {
        return response.ok ? response.json() : null;
      })
      .then(function (data) {
        var items = data && Array.isArray(data.testimonios)
          ? data.testimonios.filter(function (item) {
              return item && item.nombre && item.texto;
            })
          : [];
        if (host) renderTestimoniosHome(host, items, Number(data && data.minimo_para_mostrar) || 3, Number(data && data.por_semana) || TESTIMONIOS_POR_SEMANA);
        if (pageList) renderTestimoniosPage(pageList, document.getElementById("testimonios-resumen"), items);
      })
      .catch(function () {
        if (pageList) renderTestimoniosPage(pageList, null, []);
      });
  }

  /* ----------------------------------------------------- Noticias por tema
     La página Noticias conserva el esquema de Portafolio (decisión del usuario,
     29/11/2026): las mismas cinco tarjetas, pero cada una muestra las noticias más
     recientes de su tema. Las noticias las descarga y clasifica a diario
     scripts/update_news.py (GitHub Actions) en public/data/noticias.json. Todo se
     escribe con textContent y los enlaces abren la nota original en otra pestaña. */
  var NOTICIAS_TARJETAS = [
    ["soporte", "comp-mwxu1rtq"],
    ["redes", "comp-mwxu1ru34"],
    ["consultoria", "comp-mwxu1ruj"],
    ["desarrollo", "comp-mwxu1ruv"],
    ["ciberseguridad", "comp-mwxu1rv7"]
  ];
  var NOTICIAS_POR_TARJETA = 3;

  function noticiaFecha(value) {
    var time = value ? new Date(value).getTime() : NaN;
    if (isNaN(time)) return "";
    var days = Math.floor((Date.now() - time) / 86400000);
    if (days <= 0) return "hoy";
    if (days === 1) return "ayer";
    if (days < 7) return "hace " + days + " días";
    return new Date(time).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
  }

  function initNoticias() {
    var first = document.getElementById(NOTICIAS_TARJETAS[0][1]);
    if (!first || !window.fetch) return;
    fetch("public/data/noticias.json", { cache: "no-cache" })
      .then(function (response) { return response.ok ? response.json() : null; })
      .then(function (data) {
        var articles = data && Array.isArray(data.articles) ? data.articles : [];
        NOTICIAS_TARJETAS.forEach(function (pair) {
          var box = document.getElementById(pair[1]);
          if (!box) return;
          var list = articles.filter(function (a) {
            return a && a.category === pair[0] && a.title && /^https:\/\//.test(a.url || "");
          }).slice(0, NOTICIAS_POR_TARJETA);
          box.textContent = "";
          box.classList.add("noticias-lista");
          if (!list.length) {
            var empty = document.createElement("p");
            empty.className = "noticia-vacia";
            empty.textContent = "Pronto tendremos noticias de este tema.";
            box.appendChild(empty);
            return;
          }
          var ul = document.createElement("ul");
          list.forEach(function (a) {
            var li = document.createElement("li");
            var link = document.createElement("a");
            link.href = a.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = a.title;
            var meta = document.createElement("span");
            meta.className = "noticia-meta";
            meta.textContent = [a.source, noticiaFecha(a.publishedAt)].filter(Boolean).join(" · ");
            li.appendChild(link);
            li.appendChild(meta);
            ul.appendChild(li);
          });
          box.appendChild(ul);
        });
        // Fecha de la última actualización, debajo del título.
        var subtitle = document.getElementById("comp-mwxu1rta2");
        if (subtitle && data && data.updatedAt && !subtitle.querySelector(".noticias-fecha")) {
          var when = document.createElement("p");
          when.className = "noticias-fecha";
          when.textContent = "Actualizado " + new Date(data.updatedAt).toLocaleString("es-CO", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
          subtitle.appendChild(when);
        }
      })
      .catch(function () {});
  }

  /* ----------------------------------------------------- Portafolio: pedir un servicio
     Aprobado por el usuario (29/11/2026): cada tarjeta del Portafolio termina con
     «Solicitar este servicio →», que abre Soporte con el tipo de falla ya elegido
     (o «Otro») y el servicio escrito al comienzo del mensaje; y la página cierra con
     «¿No sabes cuál necesitas?…» y el botón «Solicitar soporte». */
  var PORTAFOLIO_TARJETAS = [
    ["comp-ml9wcev7", "Soporte técnico y mantenimiento", "hardware"],
    ["comp-ml9wcet12", "Redes e infraestructura informática", "red"],
    ["comp-mwxlnr37", "Consultoría tecnológica", "otro"],
    ["comp-mwxlwzhe", "Desarrollo de software y aplicaciones", "otro"],
    ["comp-mwxlzgxp1", "Ciberseguridad", "otro"]
  ];
  var FALLA_DESDE_ENLACE = {
    hardware: "Computador / hardware",
    red: "Red / internet",
    otro: "Otro"
  };

  function initPortafolio() {
    PORTAFOLIO_TARJETAS.forEach(function (item) {
      var box = document.getElementById(item[0]);
      if (!box || box.querySelector(".servicio-link")) return;
      box.classList.add("servicio-lista");
      var link = document.createElement("a");
      link.className = "servicio-link";
      link.href = "soporte.html?falla=" + item[2] + "&servicio=" + encodeURIComponent(item[1]);
      link.textContent = "Solicitar este servicio →";
      box.appendChild(link);
    });
    var closing = document.getElementById("comp-ml9wu61d");
    if (closing && !closing.querySelector(".portafolio-cierre")) {
      var block = document.createElement("div");
      block.className = "portafolio-cierre";
      var text = document.createElement("p");
      text.textContent = "¿No sabes cuál necesitas? Cuéntanos qué pasa y te orientamos.";
      var button = document.createElement("a");
      button.className = "portafolio-boton";
      button.href = "soporte.html";
      button.textContent = "Solicitar soporte";
      block.appendChild(text);
      block.appendChild(button);
      closing.appendChild(block);
    }
  }

  // En Soporte: si llega desde el Portafolio, deja elegido el tipo de falla y
  // escribe el servicio al comienzo del mensaje (el cliente puede cambiar ambos).
  function initSoporteDesdePortafolio(intento) {
    if (!/soporte\.html|\/soporte(\/|$)/.test(location.pathname) || !window.URLSearchParams) return;
    var params = new URLSearchParams(location.search);
    var falla = FALLA_DESDE_ENLACE[params.get("falla")];
    var servicio = (params.get("servicio") || "").slice(0, 80);
    if (!falla && !servicio) return;
    var select = document.getElementById("form-field-input-tipo_falla");
    if (!select) {
      if ((intento || 0) < 20) setTimeout(function () { initSoporteDesdePortafolio((intento || 0) + 1); }, 250);
      return;
    }
    if (falla && !select.value) {
      select.value = falla;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    var message = select.form && select.form.querySelector("textarea");
    if (servicio && message && !message.value) {
      message.value = "Me interesa el servicio de " + servicio + ". ";
      message.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  /* ----------------------------------------------------- Nosotros: datos reales y cierre
     Aprobado por el usuario (29/11/2026): «¿Quiénes somos?» suma un párrafo con las
     cifras reales que ya se publican en Inicio y la página cierra con una invitación,
     el botón «Solicitar soporte» y el enlace «¿Eres técnico? Trabaja con nosotros →». */
  var NOSOTROS_PARRAFO = "Detrás de Infinity Systems hay 28 años de experiencia en soporte técnico y más de 260 clientes atendidos. Trabajamos con técnicos verificados en tu ciudad, medimos el tiempo de respuesta de cada caso y te dejamos seguir el avance de tu solicitud en línea.";

  function initNosotros() {
    var box = document.getElementById("comp-ml9wwgii3");
    if (!box || box.querySelector(".nosotros-cierre")) return;
    var extra = document.createElement("p");
    extra.className = "nosotros-datos";
    extra.textContent = NOSOTROS_PARRAFO;
    box.appendChild(extra);
    var block = document.createElement("div");
    block.className = "nosotros-cierre portafolio-cierre";
    var text = document.createElement("p");
    text.textContent = "¿Quieres conocernos en la práctica? Cuéntanos qué necesitas.";
    var button = document.createElement("a");
    button.className = "portafolio-boton";
    button.href = "soporte.html";
    button.textContent = "Solicitar soporte";
    var work = document.createElement("a");
    work.className = "nosotros-trabaja";
    work.href = "trabaja-con-nosotros.html";
    work.textContent = "¿Eres técnico? Trabaja con nosotros →";
    block.appendChild(text);
    block.appendChild(button);
    block.appendChild(work);
    box.appendChild(block);
  }

  /* ----------------------------------------------------- Soporte: nota bajo el botón
     Texto del usuario (28/11/2026) que va como nota al pie debajo de «Enviar
     solicitud», en la página de Soporte. La pregunta «¿Qué está fallando en tu
     estación de trabajo?» va arriba, como subtítulo (scripts/textos_sitio.py). */
  var SOPORTE_NOTA = [
    "Cuéntanos los detalles del inconveniente para asignar tu caso; un especialista de Infinity Systems se pondrá en contacto contigo a la brevedad.",
    "Si ya tienes cuenta, podrás monitorear cada actualización en tiempo real desde «Mis solicitudes»."
  ];

  function initSoporteNota() {
    // Va dentro del subtítulo «¿Qué está fallando…?», para que el cliente la lea
    // antes de llenar el formulario (decisión del usuario, 28/11/2026).
    var subtitle = document.getElementById("comp-mle1f2vo");
    if (!subtitle || subtitle.querySelector(".soporte-nota")) return;
    var note = document.createElement("div");
    note.className = "soporte-nota";
    SOPORTE_NOTA.forEach(function (text) {
      var paragraph = document.createElement("p");
      paragraph.textContent = text;
      note.appendChild(paragraph);
    });
    subtitle.appendChild(note);
  }

  /* ------------------------------------------------------------ arranque */
  function start() {
    setScrollbarWidth();
    setScrollPadding();
    initFocusOutline();
    initVideos();
    initAnimaciones();
    initEntradasPropias();
    initTestimonios();
    initSoporteNota();
    initNoticias();
    initPortafolio();
    initNosotros();
    initSoporteDesdePortafolio(0);
    initPhoneCountry();
    initRequiredPhone();
    initSupportExtraFields();
    initLandline();
    initForms();
    initAutoGrowTextareas();
    initMobileMenu();
    initAutoHideHeader();
    initBackToTop();
    initFooterLinks();
    initEdgeFades();
    initSectionSnap();
    initAccounts();
    window.addEventListener("resize", setScrollPadding);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(setScrollPadding);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
