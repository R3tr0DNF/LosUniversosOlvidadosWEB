"""Servidor local para ver el sitio y el panel mientras se trabaja: http://localhost:5500

Igual que `python -m http.server`, pero le pide al navegador que no guarde copias viejas
de los archivos, así cada recarga muestra el último cambio.

    python herramientas/servidor.py
"""
import functools
import http.server
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
PUERTO = 5500


class SinCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    manejador = functools.partial(SinCache, directory=str(RAIZ))
    with http.server.ThreadingHTTPServer(("127.0.0.1", PUERTO), manejador) as servidor:
        print(f"Sitio en http://localhost:{PUERTO}  ·  panel en http://localhost:{PUERTO}/admin/")
        servidor.serve_forever()
