# INFINITY SYSTEMS
### Tecnología en buenas manos.

**Tu aliado estratégico en soluciones tecnológicas.**

[🌐 Sitio web](https://www.infinitysystems.tech)

---

## 📌 Acerca del proyecto

**Infinity Systems** es un proyecto de plataforma web corporativa para una empresa colombiana dedicada a ofrecer servicios y soluciones tecnológicas integrales a personas, profesionales, emprendedores y organizaciones.

Su propósito es presentar un portafolio de servicios tecnológicos, fortalecer la presencia digital de la empresa y facilitar el contacto entre los clientes y el equipo de soporte.

La iniciativa busca consolidar una marca profesional, confiable y orientada a la innovación, con proyección de crecimiento en el mercado nacional.

## 🎯 Objetivos del proyecto

- Construir una presencia digital profesional para Infinity Systems.
- Presentar el portafolio de servicios tecnológicos.
- Facilitar la comunicación y captación de nuevos clientes.
- Transmitir confianza, profesionalismo e innovación.
- Establecer una plataforma escalable que permita incorporar nuevas funcionalidades.
- Fortalecer el posicionamiento de la marca en el mercado colombiano.

## 🏢 Identidad corporativa

### ¿Quiénes somos?

En Infinity Systems somos una empresa colombiana dedicada a brindar servicios de soporte técnico, consultoría y soluciones tecnológicas integrales para personas, profesionales y organizaciones.

Trabajamos para ofrecer respuestas eficientes a las necesidades tecnológicas de nuestros clientes, combinando conocimientos técnicos, innovación y compromiso con la calidad del servicio.

Nuestro propósito es convertirnos en un aliado estratégico que contribuya al funcionamiento, crecimiento y evolución tecnológica de quienes confían en nosotros.

### Misión

Proporcionar servicios y soluciones tecnológicas integrales que respondan a las necesidades de personas y organizaciones, mediante el soporte técnico especializado, la gestión de infraestructura informática, la consultoría tecnológica, el desarrollo de software y la implementación de soluciones de ciberseguridad.

Nos comprometemos a ofrecer servicios confiables, eficientes y de calidad, fundamentados en la responsabilidad, la innovación, la transparencia y la mejora continua.

### Visión

Para el año 2030, consolidarnos como una empresa colombiana reconocida en el sector de servicios y soluciones tecnológicas, destacándonos por nuestra calidad, profesionalismo, capacidad de innovación y compromiso con nuestros clientes.

Aspiramos a ampliar nuestra presencia en el territorio nacional, fortalecer nuestras líneas de negocio y desarrollar soluciones tecnológicas que respondan a los desafíos actuales y futuros de personas y empresas.

### Valores corporativos

- **Integridad y transparencia:** actuar con honestidad y responsabilidad.
- **Excelencia y calidad:** ofrecer servicios bajo criterios profesionales.
- **Innovación:** incorporar nuevas tecnologías y metodologías.
- **Compromiso:** responder responsablemente a las necesidades de los clientes.
- **Seguridad y confidencialidad:** promover la protección de la información.
- **Mejora continua:** evolucionar mediante el aprendizaje y la actualización tecnológica.
- **Orientación al cliente:** construir relaciones comerciales basadas en la confianza.

---

## 🛠️ Portafolio de servicios

Infinity Systems contempla cinco líneas principales de negocio:

### 1. Soporte técnico y mantenimiento

- Diagnóstico de equipos de cómputo.
- Mantenimiento preventivo y correctivo.
- Optimización de sistemas operativos.
- Instalación y configuración de software.
- Asistencia y soporte técnico.

### 2. Redes e infraestructura informática

- Instalación y configuración de redes.
- Administración de infraestructura informática.
- Configuración de dispositivos de red.
- Mantenimiento de infraestructura tecnológica.

### 3. Consultoría tecnológica

- Asesoramiento tecnológico.
- Evaluación de infraestructura informática.
- Recomendaciones de optimización.
- Acompañamiento en proyectos tecnológicos.

### 4. Desarrollo de software y aplicaciones

- Análisis de requerimientos.
- Diseño y desarrollo de aplicaciones.
- Desarrollo de soluciones digitales.
- Automatización de procesos.
- Implementación y mantenimiento de software.

### 5. Ciberseguridad

- Evaluación de seguridad informática.
- Recomendaciones de protección tecnológica.
- Buenas prácticas de seguridad.
- Orientación en protección de información y sistemas.

---

## 👥 Público objetivo

La plataforma está orientada a:

- Personas y hogares.
- Profesionales independientes.
- Emprendedores y pequeños negocios.
- Pequeñas y medianas empresas.
- Organizaciones que requieren servicios tecnológicos.

**Alcance geográfico:** Colombia, con proyección de cobertura nacional.

---

## 💡 Propuesta de valor

En Infinity Systems integramos conocimientos, servicios y soluciones tecnológicas para ayudar a personas y empresas a aprovechar mejor sus recursos informáticos.

Nuestro enfoque se basa en comprender las necesidades de cada cliente y ofrecer alternativas tecnológicas funcionales, confiables y adaptadas a sus objetivos.

**Nuestro compromiso: hacer que la tecnología trabaje a favor de las personas y las organizaciones.**

---

## 🌐 Sitio web

**Dominio oficial:** https://www.infinitysystems.tech

La plataforma web tendrá como propósito centralizar la información corporativa, presentar los servicios y facilitar el contacto comercial.

### Estructura general prevista

| Sección | Descripción |
|---|---|
| Inicio | Presentación de la empresa y servicios destacados. |
| Nosotros | Identidad, misión, visión y valores. |
| Servicios | Portafolio de soluciones tecnológicas. |
| Soluciones empresariales | Servicios orientados a organizaciones. |
| Proyectos | Portafolio de trabajos y proyectos realizados. |
| Contacto | Canales de comunicación y solicitudes comerciales. |

---

## 💻 Tecnologías del proyecto

| Componente | Tecnología |
|---|---|
| Frontend | Páginas estáticas (HTML y CSS) exportadas del diseño de Wix Studio, más JavaScript propio |
| Animaciones | @wix/interact y @wix/motion-presets (licencia MIT), alojadas en el propio sitio |
| Formularios | FormSubmit (los mensajes llegan por correo) |
| Noticias | Script en Python + GitHub Actions que actualiza `public/data/noticias.json` a diario |
| Infraestructura | Cloudflare Pages |
| Control de versiones | Git y GitHub |
| Dominio | infinitysystems.tech (DNS en Porkbun) |

---

## ⚙️ Desarrollo y publicación

El sitio ya no depende de los servidores de Wix: estilos, fuentes, imágenes, videos y animaciones se sirven desde este repositorio.

| Archivo o carpeta | Contenido |
|---|---|
| `index.html`, `nosotros.html`, `soluciones.html`, `noticias.html`, `soporte.html`, `politicas.html` | Páginas generadas por `scripts/wix_export.py`. **No editarlas a mano**: la próxima exportación las sobrescribe. |
| `public/css/` | Estilos exportados de Wix (`wix-*.css`) y ajustes propios (`site-overrides.css`). |
| `public/fonts/` | Fuentes con licencia libre (SIL OFL): IBM Plex Mono, Wix Madefor Text, Inter y JetBrains Mono. |
| `public/img/`, `public/assets/` | Imágenes y videos de fondo (MP4 H.264, versiones 1080p y 720p). |
| `public/js/` | `infinity.js` (videos, menú móvil y formularios) e `interactions.js` (animaciones). |
| `public/vendor/` | Librerías de animación con su licencia MIT. |
| `404.html`, `_headers`, `robots.txt`, `sitemap.xml` | Página de error y configuración para Cloudflare Pages. |

### Ver el sitio en local

```bash
python -m http.server 8000
```

Luego abre http://localhost:8000. Abrir los `.html` con doble clic no basta, porque las animaciones usan módulos de JavaScript que el navegador solo carga desde un servidor.

### Actualizar el sitio después de cambiar el diseño en Wix

```bash
pip install pillow          # opcional: optimiza las imágenes a WebP
python scripts/wix_export.py
```

El script descarga las páginas publicadas en Wix y regenera los archivos anteriores. Al final muestra avisos si encuentra algo nuevo que revisar (por ejemplo, una fuente que no está en la lista de licencias libres o un enlace a Wix sin página equivalente).

Si cambias un video de fondo, conviértelo a MP4 H.264 antes de subirlo, por ejemplo:

```bash
ffmpeg -i entrada.mp4 -an -vf "fps=60,scale=1920:1080" -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -movflags +faststart public/assets/fondo2.mp4
```

### Publicación

Cloudflare Pages publica automáticamente cada commit en `main` (también los del bot de noticias).

- Comando de build: `bash scripts/build-site.sh`
- Carpeta de salida: `dist`

---

## 📈 Estado del proyecto

**Estado: En desarrollo.**

El proyecto contempla las siguientes etapas de trabajo:

- [ ] Definición de identidad corporativa.
- [ ] Planificación de arquitectura web.
- [ ] Definición de tecnologías y herramientas.
- [ ] Diseño de interfaz y experiencia de usuario.
- [ ] Desarrollo de la página principal.
- [ ] Implementación de las secciones corporativas.
- [ ] Integración del portafolio de servicios.
- [ ] Implementación de canales de contacto.
- [ ] Pruebas funcionales y de rendimiento.
- [ ] Optimización y publicación.
- [ ] Mantenimiento y evolución continua.

El estado de cada actividad se actualizará conforme se complete y verifique su implementación.

---

## 🤝 Contribuciones

Las contribuciones y propuestas de mejora son bienvenidas.

Para contribuir al proyecto:

1. Realizar un Fork del repositorio.
2. Crear una rama para los cambios.
3. Implementar y documentar las modificaciones.
4. Realizar las pruebas correspondientes.
5. Enviar un Pull Request para su revisión.

---

## 🔐 Seguridad

La seguridad y confidencialidad de la información constituyen principios fundamentales de Infinity Systems.

Si identificas alguna vulnerabilidad relacionada con el proyecto, utiliza un canal privado de comunicación para reportarla.

No publiques credenciales, contraseñas, tokens ni información sensible en el repositorio.

---

## 📄 Licencia

La licencia del proyecto está pendiente de definición.

Hasta que se establezca una licencia, todos los derechos sobre el contenido y los componentes originales del proyecto quedan reservados a sus respectivos titulares.

---

## 📬 Contacto

**INFINITY SYSTEMS**

Tecnología en buenas manos.

- Sitio web: https://www.infinitysystems.tech
- Correo electrónico: diomedesjpp@hotmail.com
- Ubicación: Colombia.
- Cobertura: Nacional.

---

<p align="center">
  <strong>INFINITY SYSTEMS</strong><br>
  Tu aliado estratégico en soluciones tecnológicas.
</p>