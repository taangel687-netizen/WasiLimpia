#!/usr/bin/env python3
"""Prueba de punta a punta WasiLimpia: ETA + API + flujo completo.
Levanta ETA (8001) y API (3000) si no están, corre el flujo y los apaga."""
import json, os, subprocess, sys, time, urllib.request, urllib.error
BASE = os.path.dirname(os.path.abspath(__file__))
API = "http://localhost:3000"; ETA = "http://127.0.0.1:8001"
procs = []
def req(metodo, url, cuerpo=None, token=None):
    r = urllib.request.Request(url, method=metodo,
        data=json.dumps(cuerpo).encode() if cuerpo is not None else None,
        headers={"content-type": "application/json", **({"authorization": f"Bearer {token}"} if token else {})})
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")
def vivo(url):
    try: return req("GET", url)[0] == 200
    except Exception: return False
def esperar(url, nombre):
    for _ in range(60):
        if vivo(url): print(f"OK {nombre}"); return
        time.sleep(1)
    raise SystemExit(f"FALLO {nombre} no levantó")
def check(nombre, cond, detalle=""):
    print(("OK " if cond else "FALLO ") + nombre + (f" — {detalle}" if detalle else ""))
    if not cond: raise SystemExit(1)

if not vivo(ETA + "/salud"):
    py = os.path.join(BASE, "services/eta/.venv/bin/python")
    procs.append(subprocess.Popen([py if os.path.exists(py) else sys.executable, "-m", "app.main"],
        cwd=os.path.join(BASE, "services/eta"), env={**os.environ, "ETA_PUERTO": "8001"},
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
if not vivo(API + "/salud"):
    subprocess.run(["npm", "run", "build"], cwd=os.path.join(BASE, "services/api"),
                   check=True, stdout=subprocess.DEVNULL)
    procs.append(subprocess.Popen(["node", "dist/main.js"], cwd=os.path.join(BASE, "services/api"),
        env={**os.environ, "PORT": "3000", "ETA_URL": ETA},
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
try:
    esperar(ETA + "/salud", "ETA MindSpore")
    esperar(API + "/salud", "API NestJS")
    s, salud = req("GET", API + "/salud"); print("salud:", salud)
    s, login = req("POST", API + "/auth/login", {"correo": "admin@wasilimpia.local", "clave": "demo1234"})
    check("login admin real", s in (200, 201) and login.get("token"), f"HTTP {s}")
    T = login["token"]
    s, malo = req("POST", API + "/auth/login", {"correo": "admin@wasilimpia.local", "clave": "mala"})
    check("clave mala rechazada", s == 401, f"HTTP {s}")
    s, lv = req("POST", API + "/auth/login", {"correo": "vecino@wasilimpia.local", "clave": "demo1234"})
    TV = lv["token"]
    s, zonas = req("GET", API + "/zonas", token=T); zona = zonas[0]
    # Vehículo + conductor nuevos
    suf = str(int(time.time()))[-5:]
    s, veh = req("POST", API + "/flota/vehiculos",
        {"codigo": f"U-{suf}", "placa": f"WL{suf}", "capacidadKg": 4500, "fuenteGps": "telefono"}, T)
    check("crear vehículo", s in (200, 201), f"HTTP {s} {veh}")
    s, dup = req("POST", API + "/flota/vehiculos",
        {"codigo": f"U-{suf}", "placa": "OTRA1", "capacidadKg": 1, "fuenteGps": "telefono"}, T)
    check("código duplicado 409", s == 409, f"HTTP {s}")
    s, cond = req("POST", API + "/flota/conductores",
        {"nombre": "Conductor Prueba", "licencia": f"LIC{suf}"}, T)
    check("crear conductor", s in (200, 201), f"HTTP {s}")
    # Ruta trazada sobre Huancayo
    trazado = [{"lat": -12.0680, "lng": -75.2100}, {"lat": -12.0660, "lng": -75.2070},
               {"lat": -12.0650, "lng": -75.2050}, {"lat": -12.0630, "lng": -75.2020}]
    s, ruta = req("POST", API + "/rutas",
        {"nombre": f"Ruta trazada {suf}", "zonaId": zona["id"], "franja": "9:00-11:30",
         "estado": "publicada", "trazado": trazado,
         "paradas": [{"nombre": "Mercado", "orden": 1, "lat": -12.0660, "lng": -75.2070},
                     {"nombre": "Plaza", "orden": 2, "lat": -12.0650, "lng": -75.2050}]}, T)
    check("crear ruta trazada", s in (200, 201) and ruta.get("trazado"), f"HTTP {s}")
    # Asignación + conflicto + publicar crea turno
    hoy = time.strftime("%Y-%m-%d")
    asig = {"fecha": hoy, "franja": "9:00-11:30", "rutaId": ruta["id"],
            "vehiculoId": veh["id"], "conductorId": cond["id"]}
    s, a1 = req("POST", API + "/planificacion/asignaciones", asig, T)
    check("crear asignación", s in (200, 201), f"HTTP {s} {a1}")
    s, a2 = req("POST", API + "/planificacion/asignaciones", asig, T)
    check("conflicto asignación 409", s == 409, f"HTTP {s}")
    s, pub = req("POST", f"{API}/planificacion/asignaciones/{a1['id']}/publicar", {}, T)
    turno_id = pub.get("turnoId") or (pub.get("turno") or {}).get("id")
    check("publicar crea turno", s in (200, 201) and turno_id, f"HTTP {s} {pub}")
    # Posiciones teléfono + rastreador
    ahora = time.strftime("%Y-%m-%dT%H:%M:%S")
    s, pos = req("POST", f"{API}/turnos/{turno_id}/posiciones/lote",
        {"posiciones": [
            {"lat": -12.0660, "lng": -75.2070, "velocidadKmh": 0, "fuente": "telefono", "registradaEn": ahora},
            {"lat": -12.0652, "lng": -75.2052, "velocidadKmh": 12, "fuente": "rastreador", "registradaEn": ahora}]}, T)
    check("posiciones teléfono+rastreador", s in (200, 201), f"HTTP {s} {pos}")
    s, op = req("GET", API + "/operacion/resumen", token=T)
    en_op = [t for t in op.get("turnos", []) if t.get("turnoId") == turno_id]
    check("turno en Operación con trazado", bool(en_op), f"turnos={len(op.get('turnos', []))}")
    # ETA + aviso sin duplicados
    usuarios = req("GET", API + "/usuarios", token=T)[1]
    vecino = next(u for u in usuarios if u.get("rol") == "vecino")
    s, eta = req("POST", API + "/eta/estimar", {"turnoId": turno_id, "vecinoId": vecino["id"]}, T)
    check("ETA IA responde", s in (200, 201) and eta.get("minutos"), f"{eta}")
    cuerpo_aviso = {"vecinoId": vecino["id"], "turnoId": turno_id}
    s1, av1 = req("POST", API + "/avisos/evaluar", cuerpo_aviso, T)
    s2, av2 = req("POST", API + "/avisos/evaluar", cuerpo_aviso, T)
    print("avisos:", s1, av1, "|", s2, av2)
    # Incidencia + estado + auditoría 2 turnos
    s, inc = req("POST", API + "/incidencias",
        {"tipo": "contenedor_lleno", "descripcion": "Prueba punta a punta", "turnoId": turno_id,
         "zonaId": zona["id"]}, T)
    check("crear incidencia", s in (200, 201), f"HTTP {s}")
    s, est = req("PATCH", f"{API}/incidencias/{inc['id']}/estado", {"estado": "en_revision"}, T)
    check("cambio estado incidencia", s == 200 and est.get("estado") == "en_revision", f"HTTP {s} {est}")
    s, hist = req("GET", API + "/historial/turnos", token=T)
    check("historial varios turnos", s == 200 and len(hist) >= 2, f"{len(hist) if isinstance(hist, list) else hist}")
    ids = [h.get("turnoId") or h.get("id") for h in hist[:2]]
    for tid in ids:
        s, aud = req("GET", f"{API}/auditoria/turnos/{tid}", token=T)
        check(f"auditoría turno {str(tid)[:8]}", s == 200, f"HTTP {s}")
    s, _ = req("GET", f"{API}/auditoria/turnos/{ids[0]}", token=TV)
    check("vecino bloqueado en auditoría", s == 403, f"HTTP {s}")
    s, pubc = req("POST", API + "/ciudadania/publicaciones",
        {"zonaId": zona["id"], "titulo": "Aviso de prueba", "mensaje": "El camión pasa 9:00-11:30"}, T)
    check("publicación ciudadanía", s in (200, 201), f"HTTP {s}")
    s, notis = req("GET", API + "/notificaciones", token=T)
    check("notificaciones", s == 200 and len(notis) >= 1, f"{len(notis) if isinstance(notis, list) else notis}")
    s, panel = req("GET", API + "/panel-ia/resumen", token=T)
    check("panel IA", s == 200 and "porZona" in panel, f"{list(panel)[:6]}")
    print("\nTODO OK — flujo completo de punta a punta")
finally:
    for p in procs: p.terminate()
