"""Genera trabaja-con-nosotros.html a partir de politicas.html (página de Wix).

Por qué: «Trabaja con nosotros» no existe en Wix. Para que se vea como el resto del
sitio (mismo encabezado, menú, pie de página y estilos) se copia politicas.html y se
reemplaza solo su contenido principal (<main>) por el de la página de empleo.
Así, cuando se vuelva a exportar el sitio desde Wix, basta con correr este script
(también lo corre scripts/build-site.sh en cada publicación) y la página queda al día.

No editar trabaja-con-nosotros.html a mano: los cambios van en este script.
Uso: python3 scripts/build_trabaja.py
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "politicas.html"
OUTPUT = ROOT / "trabaja-con-nosotros.html"

TITLE = "Trabaja con nosotros | Infinity Systems"
DESCRIPTION = (
    "Únete como técnico aliado de Infinity Systems en tu ciudad: eliges tus servicios, "
    "manejas tu tiempo y ganas por cada servicio realizado."
)
URL = "https://www.infinitysystems.tech/trabaja-con-nosotros.html"

MAIN = """<main id="trabaja-main" class="jobs-page" data-main-content-parent="true">
  <section class="jobs-hero">
    <p class="jobs-kicker">Técnicos aliados · Toda Colombia</p>
    <h1>Trabaja con nosotros</h1>
    <p class="jobs-lead">Si sabes de soporte técnico, redes, cámaras o software, únete a Infinity Systems como aliado independiente en tu ciudad. Tú decides qué servicios tomas y ganas por cada uno que realizas.</p>
    <div class="jobs-hero-actions">
      <a class="jobs-cta" href="#postulacion">Postularme</a>
      <a class="jobs-link" href="#condiciones">Ver condiciones de la vacante</a>
    </div>
  </section>

  <section class="jobs-benefits" aria-label="Beneficios">
    <article>
      <h2>Trabaja en tu ciudad</h2>
      <p>Te llegan servicios de clientes cerca de ti, según la ciudad y las zonas que cubres.</p>
    </article>
    <article>
      <h2>Tú eliges</h2>
      <p>Aceptas o rechazas cada servicio. Sin horarios fijos ni turnos: manejas tu tiempo.</p>
    </article>
    <article>
      <h2>Ganas por servicio</h2>
      <p>Recibes un porcentaje de cada servicio que realizas, con liquidación clara cada mes.</p>
    </article>
    <article>
      <h2>Todo desde tu celular</h2>
      <p>Desde el Panel Técnico ves tus servicios, avisas «en camino» o «en sitio» y llevas tus resultados.</p>
    </article>
  </section>

  <section class="jobs-steps" aria-label="Cómo funciona">
    <h2>Cómo funciona</h2>
    <ol>
      <li><strong>Crea tu cuenta</strong><span>Con tu correo personal y verifícalo.</span></li>
      <li><strong>Postúlate</strong><span>Llena el formulario y adjunta tu hoja de vida en PDF.</span></li>
      <li><strong>Te contactamos</strong><span>Revisamos tu perfil y te escribimos por WhatsApp o correo.</span></li>
      <li><strong>Recibe servicios</strong><span>Si quedas, entras al Panel Técnico y empiezas a recibir servicios de tu ciudad.</span></li>
    </ol>
  </section>

  <section class="jobs-requirements" aria-label="Requisitos">
    <h2>Lo que necesitas</h2>
    <ul>
      <li>Experiencia en al menos una de nuestras especialidades.</li>
      <li>Celular con WhatsApp e internet.</li>
      <li>Tus propias herramientas de trabajo y forma de transportarte.</li>
      <li>Afiliación a seguridad social como independiente (salud, pensión y ARL).</li>
    </ul>
  </section>

  <section id="condiciones" class="jobs-terms" aria-labelledby="condiciones-titulo">
    <h2 id="condiciones-titulo">Condiciones y políticas de la vacante</h2>
    <p class="jobs-terms-intro">Términos para aliados técnicos de Infinity Systems. Léelos antes de postularte: al enviar tu postulación confirmas que los conoces. Si eres seleccionado, se detallan en el contrato de prestación de servicios que firmamos; si hay alguna diferencia, prevalece el contrato.</p>
    <p class="jobs-terms-date">Última actualización: 27 de noviembre de 2026.</p>

    <details open>
      <summary>1. Tipo de vinculación</summary>
      <ul>
        <li>Te vinculas como <strong>aliado técnico independiente</strong>, mediante un contrato de prestación de servicios. No es un contrato laboral: no hay salario fijo, horario ni subordinación.</li>
        <li>Tienes <strong>autonomía técnica</strong>: decides cómo realizar el trabajo, con las buenas prácticas del oficio.</li>
        <li>No hay exclusividad: puedes prestar servicios a otras personas o empresas.</li>
      </ul>
    </details>

    <details>
      <summary>2. Asignación y aceptación de servicios</summary>
      <ul>
        <li>Los servicios se ofrecen según la <strong>ciudad y las zonas</strong> que atiendes, al aliado disponible con menos servicios abiertos.</li>
        <li><strong>Tú decides</strong> si aceptas o rechazas cada servicio. Rechazar no tiene penalidad; el servicio se ofrece a otro aliado.</li>
        <li>Tú activas o desactivas tu disponibilidad en el Panel Técnico cuando quieras.</li>
      </ul>
    </details>

    <details>
      <summary>3. Compromisos al aceptar un servicio</summary>
      <ul>
        <li>Cumplir los <strong>tiempos de atención</strong> del servicio aceptado, que dependen de su prioridad y se ven en el Panel Técnico.</li>
        <li>Actualizar el avance en el panel: en camino, en sitio, en proceso y solucionado. Si debes detener el trabajo (por ejemplo, esperando un repuesto), registrar la pausa con su motivo.</li>
        <li>Si después de aceptar no puedes atenderlo, avisar de inmediato desde el panel para reasignarlo antes de salir hacia el cliente.</li>
      </ul>
    </details>

    <details>
      <summary>4. Remuneración y pagos</summary>
      <ul>
        <li>Recibes un <strong>porcentaje del valor de cada servicio realizado</strong>. El porcentaje se acuerda por escrito en tu contrato antes de empezar.</li>
        <li>Al cerrar cada servicio registras el valor cobrado. Los materiales o repuestos que compres para el servicio se reconocen aparte, con su soporte de compra.</li>
        <li><strong>Liquidación mensual:</strong> el corte es el último día de cada mes y el pago se hace dentro de los primeros 5 días hábiles siguientes.</li>
        <li>Para liquidar el mes debes presentar tu cuenta de cobro (o factura, si estás obligado a facturar) y tu <strong>planilla de seguridad social (PILA) al día</strong>.</li>
        <li>Se aplican las retenciones que ordene la ley.</li>
        <li>No puedes cobrarle al cliente valores adicionales que no estén autorizados por Infinity Systems.</li>
      </ul>
    </details>

    <details>
      <summary>5. Seguridad social y riesgos laborales</summary>
      <ul>
        <li>Como independiente, debes estar afiliado y pagar cada mes <strong>salud, pensión y riesgos laborales (ARL)</strong>, sobre el 40 % de lo que recibes, como lo exige la ley.</li>
        <li>Cada mes subes tu planilla PILA en el Panel Técnico. <strong>Sin planilla al día no se liquida el mes.</strong></li>
        <li>Usa los elementos de protección personal que requiera cada trabajo (por ejemplo, para trabajos eléctricos o en altura).</li>
      </ul>
    </details>

    <details>
      <summary>6. Herramientas, transporte y presentación</summary>
      <ul>
        <li>Trabajas con <strong>tus propias herramientas</strong> y tu propio medio de transporte.</li>
        <li>Al visitar a un cliente te presentas como aliado de Infinity Systems, con buena presentación personal y trato respetuoso.</li>
      </ul>
    </details>

    <details>
      <summary>7. Calidad y garantía</summary>
      <ul>
        <li>El trabajo tiene <strong>garantía de 30 días</strong> sobre la mano de obra: si la misma falla vuelve por causa del trabajo realizado, se atiende sin costo para el cliente.</li>
        <li>Los clientes pueden calificar el servicio. Las calificaciones y el cumplimiento de los tiempos se tienen en cuenta para seguir trabajando juntos.</li>
      </ul>
    </details>

    <details>
      <summary>8. Confidencialidad y datos personales</summary>
      <ul>
        <li>La información de los clientes (datos personales, equipos, contraseñas, redes) es <strong>confidencial</strong>: solo se usa para el servicio asignado y se protege según la Ley 1581 de 2012.</li>
        <li>No puedes ofrecer directamente a los clientes asignados por Infinity Systems servicios por fuera de la plataforma.</li>
        <li>Tus datos y tu hoja de vida se usan solo para el proceso de selección y la relación de servicios, según nuestra <a href="politicas.html">Política de Privacidad</a>. Puedes pedir que los actualicemos o eliminemos.</li>
      </ul>
    </details>

    <details>
      <summary>9. Proceso de selección</summary>
      <ul>
        <li>Revisamos tu hoja de vida y te contactamos por WhatsApp o correo. Puede haber una entrevista y una prueba técnica.</li>
        <li>Antes de empezar verificamos tu identidad y tus referencias.</li>
        <li>Postularte no garantiza ser seleccionado. Si no quedas, puedes actualizar tu postulación más adelante.</li>
      </ul>
    </details>

    <details>
      <summary>10. Terminación</summary>
      <ul>
        <li>Cualquiera de las partes puede terminar la relación avisando con 15 días de anticipación, después de cerrar o entregar los servicios en curso.</li>
        <li>Se termina de inmediato en casos de fraude, maltrato a clientes, incumplimiento de la confidencialidad, cobros no autorizados o no tener la seguridad social al día.</li>
      </ul>
    </details>
  </section>

  <section id="postulacion" class="jobs-apply" aria-labelledby="postulacion-titulo">
    <h2 id="postulacion-titulo">Postúlate</h2>
    <!-- public/js/auth.js llena este espacio: pide iniciar sesión o muestra el formulario. -->
    <div id="jobs-root" class="jobs-root"><p class="jobs-loading">Cargando el formulario…</p></div>
    <noscript><p>Para postularte necesitas activar JavaScript en tu navegador.</p></noscript>
  </section>
</main>"""


def replace_meta(html: str) -> str:
    html = re.sub(r"<title>.*?</title>", f"<title>{TITLE}</title>", html, count=1, flags=re.S)
    html = re.sub(r'(<meta name="description" content=")[^"]*(")', rf"\g<1>{DESCRIPTION}\2", html, count=1)
    html = re.sub(r'(<meta property="og:description" content=")[^"]*(")', rf"\g<1>{DESCRIPTION}\2", html, count=1)
    html = re.sub(r'(<meta name="twitter:description" content=")[^"]*(")', rf"\g<1>{DESCRIPTION}\2", html, count=1)
    html = re.sub(r'(<meta property="og:title" content=")[^"]*(")', rf"\g<1>{TITLE}\2", html, count=1)
    html = re.sub(r'(<meta name="twitter:title" content=")[^"]*(")', rf"\g<1>{TITLE}\2", html, count=1)
    html = re.sub(r'(<link rel="canonical" href=")[^"]*(")', rf"\g<1>{URL}\2", html, count=1)
    html = re.sub(r'(<meta property="og:url" content=")[^"]*(")', rf"\g<1>{URL}\2", html, count=1)
    # Estilos propios de esta página, después de los de Wix y de site-overrides.css.
    html = html.replace(
        '<link rel="stylesheet" href="public/css/site-overrides.css">',
        '<link rel="stylesheet" href="public/css/site-overrides.css">\n'
        '<link rel="stylesheet" href="public/css/trabaja.css">',
        1,
    )
    return html


def main() -> None:
    html = TEMPLATE.read_text(encoding="utf-8")
    start = html.index("<main")
    end = html.index("</main>") + len("</main>")
    html = html[:start] + MAIN + html[end:]
    html = replace_meta(html)
    if "public/css/trabaja.css" not in html:
        raise SystemExit("No se encontró site-overrides.css en la plantilla: revisa politicas.html")
    OUTPUT.write_text(html, encoding="utf-8")
    print(f"Listo: {OUTPUT.name} ({len(html) // 1024} KB)")


if __name__ == "__main__":
    main()
