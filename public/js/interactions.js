// Animaciones de entrada y de scroll del diseño original.
// Usa la configuración que Wix dejó en la página (<script id="interactions-config-…">)
// con @wix/interact y @wix/motion-presets, ambas con licencia MIT y alojadas en
// public/vendor. Los efectos "LEGACY_*" de Wix se registran con sus equivalentes MIT.
const configElement = document.querySelector(
  'script[type="application/json"][id^="interactions-config-"]'
);

if (configElement) {
  const entries = JSON.parse(configElement.textContent);

  // Wix guarda la intensidad de "BlurIn" como "power" (soft/medium/hard), pero
  // motion-presets usa "blur" en píxeles (por defecto solo 6 px, casi invisible).
  // Se traduce para que el texto aparezca difuminado como en el diseño original.
  const BLUR_BY_POWER = { soft: 25, medium: 40, hard: 60 };
  for (const entry of entries) {
    for (const interaction of entry.config.interactions || []) {
      for (const effect of interaction.effects || []) {
        const named = effect.namedEffect;
        if (named && named.type === "LEGACY_BlurIn" && named.blur === undefined) {
          named.blur = BLUR_BY_POWER[named.power] || BLUR_BY_POWER.soft;
        }
      }
    }
  }
  // Tarjetas propias (no vienen de Wix) que deben moverse igual que las tarjetas
  // de servicios de Inicio: se inclinan al entrar con el desplazamiento
  // («LEGACY_TiltScroll»). Van dentro de <interact-element data-interact-key=
  // "propio/tilt/<id>">; aquí se les arma la misma interacción que Wix usa.
  const propias = document.querySelectorAll('interact-element[data-interact-key^="propio/tilt/"]');
  if (propias.length && entries[0]) {
    const lista = entries[0].config.interactions || (entries[0].config.interactions = []);
    propias.forEach((wrapper) => {
      const key = wrapper.getAttribute("data-interact-key");
      const id = key.split("/").pop();
      const selector = `#${id}`;
      lista.push({
        key,
        trigger: "viewProgress",
        selector,
        effects: [
          {
            key,
            selector,
            effectId: `effects-propio-${id}`,
            fill: "both",
            iterations: 1,
            rangeStart: { name: "cover", offset: { value: 0, unit: "percentage" } },
            rangeEnd: { name: "cover", offset: { value: 50, unit: "percentage" } },
            namedEffect: { type: "LEGACY_TiltScroll", direction: "clockwise", range: "in", power: "medium" },
          },
        ],
      });
    });
  }

  // Entradas propias copiadas de la página Nosotros, para textos de Wix que no traían
  // efecto. Van dentro de <interact-element data-interact-key="propio/efecto/<id>"
  // data-efecto="titulo|contenido"> (los pone scripts/textos_sitio.py):
  // «titulo» = como el título «Misión» (difuminado, 2 s);
  // «contenido» = como el texto de la misión (se descubre de arriba hacia abajo, 1,2 s).
  const EFECTOS_PROPIOS = {
    titulo: { duration: 2000, namedEffect: { type: "LEGACY_BlurIn", power: "soft", blur: BLUR_BY_POWER.soft } },
    // «from: top»: en Nosotros, Wix fija esa dirección con CSS (--motion-clip-start).
    contenido: { duration: 1200, namedEffect: { type: "LEGACY_RevealIn", from: "top" } },
  };
  const conEfecto = document.querySelectorAll('interact-element[data-interact-key^="propio/efecto/"]');
  if (conEfecto.length && entries[0]) {
    const lista = entries[0].config.interactions || (entries[0].config.interactions = []);
    conEfecto.forEach((wrapper) => {
      const efecto = EFECTOS_PROPIOS[wrapper.getAttribute("data-efecto")];
      if (!efecto) return;
      const key = wrapper.getAttribute("data-interact-key");
      const id = key.split("/").pop();
      const selector = `#${id}`;
      lista.push({
        key,
        trigger: "viewEnter",
        selector,
        params: { threshold: 0.15 },
        effects: [
          {
            key,
            selector,
            effectId: `effects-propio-${id}`,
            duration: efecto.duration,
            delay: 0,
            fill: "backwards",
            iterations: 1,
            namedEffect: { ...efecto.namedEffect },
          },
        ],
      });
    });
  }

  const [{ Interact }, presets] = await Promise.all([
    import("../vendor/wix-interact/interact/dist/es/web.min.js"),
    import("../vendor/wix-interact/motion-presets/dist/browser/motion-presets.min.js"),
  ]);

  const effects = {};
  for (const name of Object.keys(presets)) {
    if (typeof presets[name] !== "function" && typeof presets[name] !== "object") continue;
    effects[name] = presets[name];
    effects[`LEGACY_${name}`] = presets[name];
  }

  // En Wix, durante "BlurIn" el texto se ve borroso casi desde el principio y se va
  // enfocando. El preset de motion-presets lo deja invisible el 70 % del tiempo, así
  // que cuando por fin aparece ya está casi nítido y parece que sale de golpe.
  // Aquí la opacidad sube en el primer 30 % y el desenfoque dura todo el efecto.
  if (presets.BlurIn) {
    const base = presets.BlurIn;
    const tune = (list, options) =>
      list.map((anim) => {
        if (anim.name && anim.name.startsWith("motion-fadeIn")) {
          return { ...anim, duration: options.duration * 0.3, easing: "linear" };
        }
        if (anim.name && anim.name.startsWith("motion-blurIn")) {
          return { ...anim, easing: "sineInOut" };
        }
        return anim;
      });
    effects.LEGACY_BlurIn = {
      ...base,
      web: (options, ...rest) => tune(base.web(options, ...rest), options),
      style: (options, ...rest) => tune(base.style(options, ...rest), options),
    };
  }
  Interact.registerEffects(effects);
  Interact.forceReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  Interact.setup({
    scrollOptionsGetter: () => document.getElementById("site-root"),
    allowA11yTriggers: true,
    viewEnter: { useSafeViewEnter: true },
  });

  entries.forEach((entry, index) => {
    const options = {
      configIndex: entries.length === 1 ? undefined : index,
      reducedMotionPolicy: entry.reducedMotionPolicy,
    };
    if (!entry.disableQuery) {
      Interact.create(entry.config, options);
      return;
    }
    const disabled = window.matchMedia(entry.disableQuery);
    let instance;
    const update = () => {
      if (disabled.matches) {
        if (instance) {
          instance.destroy();
          instance = undefined;
        }
      } else if (!instance) {
        instance = Interact.create(entry.config, options);
      }
    };
    update();
    disabled.addEventListener("change", update);
  });
}
