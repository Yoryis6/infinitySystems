# Bitácora de posicionamiento

Cada cambio de posicionamiento con su punto de partida y cuándo volver a medirlo. El repositorio es público: aquí no van cifras de visitas ni datos del negocio (esos van en `docs/seo/informes/`, que no se sube).

| Fecha | Página | Punto de partida | Cambio y commit | Volver a medir | Resultado y decisión |
|---|---|---|---|---|---|
| 2026-12-25 | Inicio (`/`) | Ninguna página tenía datos estructurados (0 bloques JSON-LD en `dist/` y en el sitio en vivo). Sin datos de Search Console | JSON-LD `Organization` (nombre, lema, logo, descripción, Colombia, cinco especialidades; sin dirección, teléfono, reseñas ni correo) y `WebSite` (nombre del sitio), agregados al publicar por `datos_estructurados` en `scripts/textos_sitio.py`. Aprobado por el usuario. Commit: ver `git log -- docs/seo/bitacora.md` | 2027-01-22: prueba de resultados enriquecidos de Google sobre la dirección en vivo y, si hay Search Console, el informe «Mejoras» | Pendiente |
