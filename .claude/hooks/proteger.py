"""Impide que Claude Code edite a mano archivos que se generan solos o que son delicados.

Claude Code ejecuta este script antes de cada cambio de archivo (ver .claude/settings.json)
y le pasa por la entrada estándar un JSON con la ruta del archivo. Si el archivo está
protegido, el script responde con el código 2 y el motivo: Claude Code cancela el cambio
y le muestra el motivo a Claude para que lo haga por el camino correcto.
"""
import json
import os
import re
import sys

# Páginas exportadas de Wix: la próxima exportación las sobrescribe.
WIX_PAGES = {
    "index.html", "nosotros.html", "soluciones.html",
    "noticias.html", "soporte.html", "politicas.html",
}
# Páginas que arma un script en cada publicación.
GENERATED_PAGES = {
    "trabaja-con-nosotros.html": "scripts/build_trabaja.py",
    "testimonios.html": "scripts/build_testimonios.py",
}


def reason_for(rel_path, project_dir):
    name = rel_path.lower()
    base = os.path.basename(name)

    if base == ".env" or base.startswith(".env."):
        return "Los archivos .env guardan claves: no se leen ni se cambian desde Claude."
    if name in WIX_PAGES:
        return (f"{rel_path} viene de Wix y la próxima exportación lo sobrescribe. "
                "Los cambios de texto van en scripts/textos_sitio.py, los de diseño en "
                "public/css/site-overrides.css y los de comportamiento en public/js/infinity.js.")
    if name in GENERATED_PAGES:
        return (f"{rel_path} se genera en cada publicación. "
                f"Cambia {GENERATED_PAGES[name]} y vuelve a ejecutarlo.")
    if re.fullmatch(r"public/css/wix-[^/]+\.css", name):
        return f"{rel_path} viene de Wix. Los ajustes van en public/css/site-overrides.css."
    if name == "404.html":
        return "404.html no se modifica (decisión del usuario)."
    if name.startswith("dist/"):
        return "dist/ lo crea scripts/build-site.sh en cada publicación; cambia el archivo original."
    if name.startswith("supabase/migrations/") and os.path.exists(os.path.join(project_dir, rel_path)):
        return (f"{rel_path} ya se aplicó en la base de datos. No se cambia: "
                "crea una migración nueva (y su prueba en supabase/tests/permisos.sql).")
    return None


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return 0
    tool_input = data.get("tool_input") or {}
    path = tool_input.get("file_path") or tool_input.get("notebook_path")
    if not path:
        return 0

    project_dir = os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or os.getcwd()
    full = os.path.normpath(os.path.join(project_dir, path))
    rel_path = os.path.relpath(full, os.path.normpath(project_dir)).replace("\\", "/")
    if rel_path.startswith("../"):
        return 0  # Fuera del proyecto: no es asunto de esta regla.

    reason = reason_for(rel_path, project_dir)
    if reason:
        print("BLOQUEADO: " + reason, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
