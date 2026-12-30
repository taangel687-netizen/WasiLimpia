"""API HTTP mínima del servicio ETA de WasiLimpia (solo stdlib).

Sin dependencias: corre con cualquier Python 3.10+.
    python -m app.main            # escucha en http://127.0.0.1:8001
    ETA_PUERTO=9000 python -m app.main

Endpoints:
    GET  /salud    -> {"estado": "ok", "servicio": "eta-wasilimpia"}
    POST /estimar  -> {"minutos": 8.0, "motor": "mindspore"|"respaldo"}
         cuerpo JSON: distancia_km, velocidad_kmh, hora, zona,
                      paradas_restantes
Contrato completo en contracts/openapi/eta.yaml.
"""
from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer

from .modelo import estimar


class Manejador(BaseHTTPRequestHandler):
    def _json(self, codigo: int, cuerpo: dict) -> None:
        datos = json.dumps(cuerpo).encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(datos)))
        self.end_headers()
        self.wfile.write(datos)

    def do_GET(self):  # noqa: N802 (nombre que exige http.server)
        if self.path == "/salud":
            self._json(200, {"estado": "ok", "servicio": "eta-wasilimpia"})
        else:
            self._json(404, {"error": "ruta no encontrada"})

    def do_POST(self):  # noqa: N802
        if self.path != "/estimar":
            self._json(404, {"error": "ruta no encontrada"})
            return
        try:
            largo = int(self.headers.get("Content-Length", 0))
            cuerpo = json.loads(self.rfile.read(largo) or b"{}")
            resultado = estimar(
                distancia_km=float(cuerpo["distancia_km"]),
                velocidad_kmh=float(cuerpo["velocidad_kmh"]),
                hora=int(cuerpo["hora"]),
                zona=str(cuerpo.get("zona", "")),
                paradas_restantes=int(cuerpo["paradas_restantes"]),
            )
        except (KeyError, TypeError, ValueError) as e:
            self._json(400, {"error": f"solicitud inválida: {e}"})
            return
        self._json(200, resultado)

    def log_message(self, *args):  # silencio en consola
        pass


def main() -> None:
    puerto = int(os.environ.get("PORT", os.environ.get("ETA_PUERTO", "8001")))
    servidor = HTTPServer(("0.0.0.0", puerto), Manejador)
    print(f"Servicio ETA de WasiLimpia en http://127.0.0.1:{puerto}")
    servidor.serve_forever()


if __name__ == "__main__":
    main()
