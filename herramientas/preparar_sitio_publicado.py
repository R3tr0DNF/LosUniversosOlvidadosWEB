"""Construye el sitio con la última versión publicada en Supabase para GitHub Pages."""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


RAIZ = Path(__file__).resolve().parent.parent
CONTENIDO = RAIZ / "contenido"
DIST = RAIZ / "dist"
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "")


def leer_version_publicada():
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise RuntimeError("Falta configurar la URL o la clave pública de Supabase en el workflow.")
    req = Request(
        f"{SUPABASE_URL}/rest/v1/rpc/get_published_content",
        data=b"{}",
        headers={
            "apikey": SUPABASE_KEY,
            "Authorization": f"Bearer {SUPABASE_KEY}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urlopen(req, timeout=30) as response:
            filas = json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError) as error:
        raise RuntimeError("No se pudo descargar la versión publicada de Supabase.") from error
    if not isinstance(filas, list):
        raise RuntimeError("Supabase devolvió una versión pública con formato no válido.")
    return {fila["key"]: fila["value"] for fila in filas if isinstance(fila, dict) and isinstance(fila.get("key"), str)}


def validar_libro(libro):
    if not isinstance(libro, dict) or not isinstance(libro.get("partes"), list):
        raise RuntimeError("La versión pública no contiene una lista válida de partes.")
    if not isinstance(libro.get("otros_escritos", []), list):
        raise RuntimeError("La versión pública contiene una lista de escritos no válida.")
    rutas = set()
    for parte in libro["partes"]:
        slug_parte = parte.get("slug") if isinstance(parte, dict) else None
        if not isinstance(slug_parte, str) or not SLUG.fullmatch(slug_parte):
            raise RuntimeError("La versión publicada contiene una parte con identificador no válido.")
        capitulos = parte.get("capitulos", [])
        if not isinstance(capitulos, list):
            raise RuntimeError("La versión publicada contiene una lista de capítulos no válida.")
        for capitulo in capitulos:
            slug_capitulo = capitulo.get("slug") if isinstance(capitulo, dict) else None
            if not isinstance(slug_capitulo, str) or not SLUG.fullmatch(slug_capitulo):
                raise RuntimeError("La versión publicada contiene un capítulo con identificador no válido.")
            rutas.add(f"{slug_parte}/{slug_capitulo}")
    for escrito in libro.get("otros_escritos", []):
        slug_escrito = escrito.get("slug") if isinstance(escrito, dict) else None
        if not isinstance(slug_escrito, str) or not SLUG.fullmatch(slug_escrito):
            raise RuntimeError("La versión publicada contiene un escrito con identificador no válido.")
        rutas.add(f"otros-escritos/{slug_escrito}")
    return rutas


def guardar_contenido_publicado(filas, libro, rutas):
    CONTENIDO.mkdir(parents=True, exist_ok=True)
    (CONTENIDO / "libro.json").write_text(
        json.dumps(libro, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    for clave, valor in filas.items():
        prefijo = "pub:texto:"
        if not clave.startswith(prefijo):
            continue
        ruta = clave[len(prefijo):]
        if ruta not in rutas or not isinstance(valor, str):
            continue
        partes = ruta.split("/")
        if len(partes) != 2 or any(not SLUG.fullmatch(parte) for parte in partes):
            continue
        destino = CONTENIDO.joinpath(*partes).with_suffix(".html")
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_text(valor, encoding="utf-8", newline="\n")


def limpiar_paginas_generadas(libro):
    carpetas = {parte["slug"] for parte in libro["partes"]}
    carpetas.add("otros-escritos")
    for nombre in carpetas:
        carpeta = RAIZ / nombre
        if not carpeta.is_dir() or carpeta.parent != RAIZ:
            continue
        for archivo in carpeta.glob("*.html"):
            archivo.unlink()


def construir():
    subprocess.run([sys.executable, str(RAIZ / "herramientas" / "construir.py")], cwd=RAIZ, check=True)
    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True)
    excluir = {".git", ".github", "node_modules", "supabase", "herramientas", "dist", "__pycache__"}
    for elemento in RAIZ.iterdir():
        if elemento.is_dir():
            if elemento.name.startswith(".") or elemento.name in excluir:
                continue
            shutil.copytree(elemento, DIST / elemento.name)
        elif elemento.name == "CNAME" or elemento.suffix.lower() in {".html", ".json", ".txt", ".xml", ".webmanifest"}:
            shutil.copy2(elemento, DIST / elemento.name)
    nojekyll = RAIZ / ".nojekyll"
    if nojekyll.is_file():
        shutil.copy2(nojekyll, DIST / nojekyll.name)


def main():
    filas = leer_version_publicada()
    libro = filas.get("pub:libro")
    if libro is None:
        raise RuntimeError("Aún no hay un libro publicado en Supabase.")
    libro_anterior = json.loads((CONTENIDO / "libro.json").read_text(encoding="utf-8"))
    rutas = validar_libro(libro)
    carpetas_antiguas = {
        parte["slug"]
        for parte in libro_anterior.get("partes", [])
        if isinstance(parte, dict) and isinstance(parte.get("slug"), str) and SLUG.fullmatch(parte["slug"])
    }
    guardar_contenido_publicado(filas, libro, rutas)
    limpiar_paginas_generadas({"partes": [{"slug": nombre} for nombre in carpetas_antiguas | {p["slug"] for p in libro["partes"]}]})
    construir()


if __name__ == "__main__":
    main()
