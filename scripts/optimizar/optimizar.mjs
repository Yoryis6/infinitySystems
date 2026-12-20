// Paso de compilación: aligera las páginas exportadas de Wix sin cambiar cómo se ven.
//
// Lo corre scripts/build-site.sh sobre dist/ (nunca sobre los archivos del repositorio):
//   1. Para cada página de Wix, quita de sus hojas de estilo de Wix (public/css/wix-*.css)
//      las reglas que esa página no usa (PurgeCSS) y guarda el resultado con una huella
//      nueva en el nombre. La huella es obligatoria: _headers guarda los wix-* un año
//      («immutable»), así que un archivo recortado nunca puede reutilizar un nombre viejo.
//   2. Comprime el HTML de esas páginas (espacios y comentarios; html-minifier-terser).
//
// Si algo falla en una página, esa página queda como estaba y se avisa sin detener la
// publicación. Uso: node scripts/optimizar/optimizar.mjs dist

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { PurgeCSS } from "purgecss";
import { minify } from "html-minifier-terser";

const dist = process.argv[2] || "dist";

// Solo las páginas que vienen de Wix (o que se generan copiando una de Wix).
// panel.html, mis-solicitudes.html y 404.html no se tocan: son propias, pequeñas, y las
// dos primeras pasan la revisión estricta de HTML en GitHub.
const PAGINAS = [
  "index.html",
  "nosotros.html",
  "soluciones.html",
  "noticias.html",
  "soporte.html",
  "politicas.html",
  "trabaja-con-nosotros.html",
  "testimonios.html",
];

// «Lista segura»: todo el texto de estos archivos se suma al contenido que PurgeCSS
// revisa, así cada clase, id o atributo que nombren se considera usado aunque no esté
// en el HTML exportado. Cubre lo que agregan al vuelo infinity.js, interactions.js,
// auth.js (ventanas de cuenta) y las librerías de animación, y todo lo que nombran
// los estilos propios (site-overrides.css y los de cada página).
const LISTA_SEGURA = [
  "public/js",
  "public/vendor/wix-interact",
  "public/css/site-overrides.css",
  "public/css/auth.css",
  "public/css/trabaja.css",
  "public/css/testimonios.css",
  "public/css/nosotros.css",
];

// Atributos que el JavaScript (de Wix, de las animaciones o propio) pone o cambia
// mientras la página está abierta: sus selectores se conservan con cualquier valor,
// siempre que el resto del selector sí se use.
const ATRIBUTOS_DINAMICOS = [
  "data-interact-enter",
  "data-animation-state",
  "data-animation-name",
  "data-animate-blur",
  "data-motion-part",
  "data-trigger",
  "data-preset",
  "data-selected",
  "data-open",
  "data-load-done",
  "data-prehydration",
  "data-preview",
  "data-interactive",
  "data-placement",
  "data-hook",
  "data-empty-state",
  "data-sending",
  "aria-checked",
  "aria-selected",
  "aria-pressed",
  "aria-expanded",
  "aria-hidden",
  "aria-current",
  "aria-invalid",
  "class",
  "style",
  "dir",
  "tabindex",
  "hidden",
  "disabled",
];

// Clases de estado que se agregan con JavaScript y pueden no aparecer como palabra
// completa en ningún archivo (por ejemplo «is-» + estado).
// «:not» también: en .a:where(:not([x])) PurgeCSS 8 evalúa el :not(…) como un selector
// suelto, no encuentra nada que buscar y borra la regla, aunque .a sí se use (en celular,
// los párrafos del boletín perdían «clear: both»). Así se conserva solo si el resto del
// selector se usa. PurgeCSS 9 lo corrige, pero pide Node 22 y GitHub compila con Node 20.
const CLASES_SEGURAS = [/^is-/, /^has-/, /^tst-/, /^m-/, /^cf-/, /^entrada-/, /^edge-/, ":not"];

// Extractor: las palabras sueltas (como el de PurgeCSS por defecto) más el valor completo
// de cada atributo y sus partes separadas por espacios. Sin esto se borraban reglas que sí
// se usan, porque valores como data-interact-key="c1dmp/Container…/comp-…" llevan barras y
// PurgeCSS los partía en palabras: se perdía la inclinación de las tarjetas al desplazarse.
function extraer(contenido) {
  const salida = contenido.match(/[A-Za-z0-9_-]+/g) || [];
  for (const m of contenido.matchAll(/=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const valor = m[1] ?? m[2];
    salida.push(valor, ...valor.split(/\s+/));
  }
  return salida;
}

function archivosDe(ruta) {
  const completa = join(dist, ruta);
  if (!existsSync(completa)) return [];
  if (statSync(completa).isFile()) return [completa];
  const salida = [];
  for (const nombre of readdirSync(completa)) {
    salida.push(...archivosDe(join(ruta, nombre)));
  }
  return salida.filter((f) => /\.(m?js|css)$/.test(f));
}

const textoSeguro = LISTA_SEGURA.flatMap(archivosDe)
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");

function huella(texto) {
  return createHash("sha256").update(texto).digest("hex").slice(0, 10);
}

function kb(bytes) {
  return (bytes / 1024).toFixed(0).padStart(5) + " KB";
}

function gz(texto) {
  return gzipSync(Buffer.from(texto, "utf8"), { level: 9 }).length;
}

const OPCIONES_HTML = {
  collapseWhitespace: true,
  conservativeCollapse: true, // deja un espacio donde había varios: el texto se ve igual
  removeComments: true,
  caseSensitive: true, // etiquetas propias como <interact-element>
  keepClosingSlash: true,
  minifyCSS: false,
  minifyJS: false,
  removeAttributeQuotes: false,
  removeOptionalTags: false,
  removeRedundantAttributes: false,
  removeEmptyAttributes: false,
  sortAttributes: false,
  sortClassName: false,
};

const enlaceWix = /href="(public\/css\/(wix-[^"?#]+\.css))"/g;

const filas = [];
let avisos = 0;

for (const pagina of PAGINAS) {
  const ruta = join(dist, pagina);
  if (!existsSync(ruta)) continue;
  const original = readFileSync(ruta, "utf8");
  try {
    let html = original;
    const hojas = [...new Set([...original.matchAll(enlaceWix)].map((m) => m[1]))];
    let cssAntes = 0;
    let cssDespues = 0;
    let cssGzAntes = 0;
    let cssGzDespues = 0;

    for (const hoja of hojas) {
      const archivo = join(dist, hoja);
      const css = readFileSync(archivo, "utf8");
      const [resultado] = await new PurgeCSS().purge({
        content: [
          { raw: original, extension: "html" },
          { raw: textoSeguro, extension: "js" },
        ],
        css: [{ raw: css }],
        defaultExtractor: extraer,
        extractors: [{ extractor: extraer, extensions: ["html", "js"] }],
        dynamicAttributes: ATRIBUTOS_DINAMICOS,
        safelist: { standard: CLASES_SEGURAS },
        // Se conservan siempre variables, @font-face y @keyframes (valores por defecto).
        variables: false,
        fontFace: false,
        keyframes: false,
      });
      const recortado = resultado.css;
      const nombre = hoja.replace(/\.css$/, `.${huella(recortado)}.css`);
      writeFileSync(join(dist, nombre), recortado);
      html = html.split(`"${hoja}"`).join(`"${nombre}"`);
      cssAntes += Buffer.byteLength(css);
      cssDespues += Buffer.byteLength(recortado);
      cssGzAntes += gz(css);
      cssGzDespues += gz(recortado);
    }

    html = await minify(html, OPCIONES_HTML);
    writeFileSync(ruta, html);

    filas.push({
      pagina,
      htmlAntes: Buffer.byteLength(original),
      htmlDespues: Buffer.byteLength(html),
      htmlGzAntes: gz(original),
      htmlGzDespues: gz(html),
      cssAntes,
      cssDespues,
      cssGzAntes,
      cssGzDespues,
    });
  } catch (error) {
    avisos += 1;
    writeFileSync(ruta, original);
    console.log(`Aviso: no se pudo optimizar ${pagina}; queda sin cambios (${error.message}).`);
  }
}

console.log("Peso de las páginas de Wix (sin comprimir → con gzip):");
for (const f of filas) {
  console.log(
    `  ${f.pagina.padEnd(26)} HTML ${kb(f.htmlAntes)} → ${kb(f.htmlDespues)}` +
      ` (gzip ${kb(f.htmlGzAntes)} → ${kb(f.htmlGzDespues)})` +
      ` | CSS de Wix ${kb(f.cssAntes)} → ${kb(f.cssDespues)}` +
      ` (gzip ${kb(f.cssGzAntes)} → ${kb(f.cssGzDespues)})`,
  );
}
console.log(`Optimización aplicada a ${filas.length} páginas (${avisos} avisos).`);
