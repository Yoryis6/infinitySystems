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
