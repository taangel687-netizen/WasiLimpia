#!/usr/bin/env python3
"""Prueba de integración HTTP de alertas contra la API pública de WasiLimpia.

Flujo (sin borrar datos y sin tocar la configuración real):
  1. Login admin demo y GET /configuracion (franjas y umbral de desvío).
  2. Elige un turno demo YA activo/pausado con ruta trazada. Nunca usa un
     turno programado: enviarle una posición lo activaría y eso sí cambia
     el estado. Si ya hay una alerta fuera_de_ruta sin resolver en ese
     turno, aborta sin tocar nada (no es suya para resolverla).
  3. Envía una posición ~2,2 km lejos de la ruta y verifica en
     GET /alertas que aparece la alerta fuera_de_ruta activa del turno,
     con valorMedido > desvioRutaAlertaM.
  4. Restaura enviando una posición sobre la ruta (primer punto del
     trazado) y verifica que esa alerta quedó resuelta. Esto corre en un
     finally: aunque la verificación falle, se intenta restaurar.

Lo que sí queda registrado (no se puede borrar por API): las 2 posiciones
de la prueba en el historial del turno y la alerta ya resuelta. Además,
la posición fresca puede resolver sola una alerta sin_senal previa del
turno; volverá a aparecer si el camión sigue sin enviar señal.

Uso:  python3 integracion-alertas.py
Variables opcionales: WASILIMPIA_API, WASILIMPIA_CORREO, WASILIMPIA_CLAVE.
Salida 0 = prueba OK; 2 = no se pudo probar sin mutar estado; 1 = fallo.
"""

import json
import os
import subprocess
import sys
import time
from datetime import datetime, timezone

BASE = os.environ.get("WASILIMPIA_API", "https://wasilimpia-api.onrender.com").rstrip("/")
CORREO = os.environ.get("WASILIMPIA_CORREO", "admin@wasilimpia.local")
CLAVE = os.environ.get("WASILIMPIA_CLAVE", "demo1234")


def pedir(metodo, ruta, token=None, cuerpo=None, reintentos=3):
    """HTTP JSON vía curl (urllib sufre cortes del proxy en esta máquina).
    Reintentos solo en lecturas y login: reintentar un POST de posición
    podría duplicarla si la respuesta se perdió en el camino."""
    ultimo_error = None
    intentos = reintentos if metodo == "GET" or ruta == "/auth/login" else 1
    for intento in range(intentos):
        cmd = ["curl", "-s", "-m", "90", "-w", "\n%{http_code}",
               "-X", metodo, BASE + ruta,
               "-H", "Content-Type: application/json"]
        if token:
            cmd += ["-H", f"Authorization: Bearer {token}"]
        if cuerpo is not None:
            cmd += ["-d", json.dumps(cuerpo)]
        try:
            salida = subprocess.run(cmd, capture_output=True, text=True, timeout=100)
            texto, _, codigo = salida.stdout.rpartition("\n")
            if not texto.strip():
                raise RuntimeError(salida.stderr.strip() or "respuesta vacía")
            try:
                return int(codigo), json.loads(texto)
            except json.JSONDecodeError:
                return int(codigo), texto
        except Exception as e:
            ultimo_error = e
            if intento + 1 < intentos:
                time.sleep(3)
    raise RuntimeError(f"{metodo} {ruta} sin respuesta tras reintentos: {ultimo_error}")

def ahora_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def enviar_posicion(token, turno_id, lat, lng):
    # Velocidad 10 km/h: ni quieto (alerta de tiempo quieto) ni exceso.
    return pedir(
        "POST",
        f"/turnos/{turno_id}/posiciones",
        token,
        {
            "lat": lat,
            "lng": lng,
            "velocidadKmh": 10,
            "fuente": "telefono",
            "registradaEn": ahora_iso(),
        },
    )


def alertas_de(token, turno_id, tipo="fuera_de_ruta"):
    estado, datos = pedir("GET", "/alertas", token)
    assert estado == 200, f"GET /alertas -> {estado}: {datos}"
    lista = datos if isinstance(datos, list) else datos.get("alertas", [])
    return [a for a in lista if a.get("turnoId") == turno_id and a.get("tipo") == tipo]


def main():
    marca = ahora_iso()
    print(f"[PRUEBA INTEGRACION ALERTAS {marca}] API {BASE}")

    estado, login = pedir(
        "POST", "/auth/login", cuerpo={"correo": CORREO, "clave": CLAVE}
    )
    assert estado in (200, 201) and login.get("token"), f"login -> {estado}: {login}"
    token = login["token"]
    print(f"1) Login OK como {login['usuario']['correo']} rol={login['usuario']['rol']}")

    estado, config = pedir("GET", "/configuracion", token)
    assert estado == 200, f"GET /configuracion -> {estado}: {config}"
    umbral = config["desvioRutaAlertaM"]
    print(
        f"2) Configuración OK: {len(config['franjas'])} franjas "
        f"{[f['etiqueta'] for f in config['franjas']]}, "
        f"desvioRutaAlertaM={umbral}, sinSenalAlertaMin={config['sinSenalAlertaMin']}"
    )

    _, turnos = pedir("GET", "/turnos", token)
    _, rutas = pedir("GET", "/rutas", token)
    rutas_por_id = {r["id"]: r for r in rutas}
    candidatos = [
        t
        for t in turnos
        if t.get("estado") in ("activo", "pausado")
        and len(rutas_por_id.get(t.get("rutaId"), {}).get("trazado") or []) >= 2
    ]
    if not candidatos:
        print(
            "SIN TURNO APTO: no hay turno activo/pausado con trazado; "
            f"turnos={[(t['id'], t.get('estado')) for t in turnos]}. "
            "No se mutó nada (un programado se activaría con la posición)."
        )
        return 2
    turno = candidatos[0]
    trazado = rutas_por_id[turno["rutaId"]]["trazado"]
    sobre_ruta = trazado[0]
    print(
        f"3) Turno demo elegido: {turno['id']} estado={turno['estado']} "
        f"ruta={rutas_por_id[turno['rutaId']]['nombre']} franja={turno.get('franja')}"
    )

    previas = [a for a in alertas_de(token, turno["id"]) if a.get("estado") != "resuelta"]
    if previas:
        print(
            f"ABORTA SIN TOCAR: ya hay alerta fuera_de_ruta sin resolver "
            f"en {turno['id']}: {previas}"
        )
        return 2

    # ~2,2 km al norte del primer punto: muy por encima del umbral (150 m).
    lejos = {"lat": sobre_ruta["lat"] + 0.02, "lng": sobre_ruta["lng"]}
    alerta_prueba = None
    try:
        estado, pos = enviar_posicion(token, turno["id"], lejos["lat"], lejos["lng"])
        assert estado in (200, 201), f"POST posición lejana -> {estado}: {pos}"
        print(f"4) Posición lejana enviada {lejos} -> {estado} id={pos.get('id')}")

        activas = [
            a
            for a in alertas_de(token, turno["id"])
            if a.get("estado") in ("activa", "reconocida")
        ]
        assert activas, "no apareció alerta fuera_de_ruta activa para el turno"
        alerta_prueba = activas[0]
        assert alerta_prueba["valorMedido"] > umbral, alerta_prueba
        print(
            f"5) Alerta verificada para admin: id={alerta_prueba['id']} "
            f"tipo={alerta_prueba['tipo']} estado={alerta_prueba['estado']} "
            f"valorMedido={alerta_prueba['valorMedido']} m > umbral {umbral} m"
        )
    finally:
        # Restaurar siempre: posición sobre la ruta resuelve la alerta sola.
        estado, pos = enviar_posicion(
            token, turno["id"], sobre_ruta["lat"], sobre_ruta["lng"]
        )
        print(
            f"6) Restauración: posición sobre la ruta {sobre_ruta} -> {estado} "
            f"id={pos.get('id') if isinstance(pos, dict) else pos}"
        )

    if alerta_prueba:
        finales = [a for a in alertas_de(token, turno["id"]) if a["id"] == alerta_prueba["id"]]
        assert finales and finales[0]["estado"] == "resuelta", finales
        print(
            f"7) Alerta de la prueba resuelta: resolucion={finales[0].get('resolucion')} "
            f"resueltaEn={finales[0].get('resueltaEn')}"
        )
    print(f"[PRUEBA INTEGRACION ALERTAS {marca}] OK")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except AssertionError as e:
        print(f"FALLO: {e}")
        sys.exit(1)
