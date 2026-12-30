"""Estimador de llegada de WasiLimpia.

Dos motores, misma entrada y salida:
- MindSpore: red chica entrenada con `entrenar_mindspore.py` (si el
  checkpoint existe y MindSpore está instalado).
- Respaldo: fórmula física calibrada (distancia/velocidad + factores de
  hora, zona y paradas). Es el motor que corre si MindSpore no está.

Entrada: distancia_km, velocidad_kmh, hora (0-23), zona, paradas_restantes.
Salida: minutos estimados de llegada (float >= 1).
"""
from __future__ import annotations

import os

FACTOR_ZONA = {
    "mercado": 1.15,       # zona comercial, más lento
    "centro-este": 1.10,
    "centro-norte": 1.05,
    "ronda-norte": 0.95,   # periferia, más fluido
}
MINUTOS_POR_PARADA = 0.8
CHECKPOINT = os.path.join(os.path.dirname(__file__), "..", "modelo_eta.ckpt")


def factor_hora(hora: int) -> float:
    if hora in (7, 8, 12, 13, 17, 18):
        return 1.25  # hora punta
    if hora in (6, 9, 11, 14, 16, 19):
        return 1.10
    return 1.0


def estimar_respaldo(distancia_km: float, velocidad_kmh: float, hora: int,
                     zona: str, paradas_restantes: int) -> float:
    if distancia_km < 0:
        raise ValueError("distancia_km no puede ser negativa")
    if velocidad_kmh <= 0:
        raise ValueError("velocidad_kmh debe ser mayor que 0")
    if not 0 <= hora <= 23:
        raise ValueError("hora debe estar entre 0 y 23")
    if paradas_restantes < 0:
        raise ValueError("paradas_restantes no puede ser negativo")
    base = distancia_km / velocidad_kmh * 60.0
    minutos = base * factor_hora(hora) * FACTOR_ZONA.get(zona, 1.0)
    minutos += paradas_restantes * MINUTOS_POR_PARADA
    return max(1.0, min(120.0, minutos))


def _estimar_mindspore(distancia_km, velocidad_kmh, hora, zona,
                       paradas_restantes):
    """Devuelve minutos con el modelo MindSpore o None si no está disponible."""
    if not os.path.exists(CHECKPOINT):
        return None
    try:
        import mindspore as ms
        from .red import RedETA, vectorizar
    except Exception:
        return None
    red = RedETA()
    ms.load_param_into_net(red, ms.load_checkpoint(CHECKPOINT))
    red.set_train(False)
    x = ms.Tensor([vectorizar(distancia_km, velocidad_kmh, hora, zona,
                               paradas_restantes)], ms.float32)
    minutos = float(red(x).asnumpy()[0][0])
    return max(1.0, min(120.0, minutos))


def estimar(distancia_km: float, velocidad_kmh: float, hora: int,
            zona: str, paradas_restantes: int) -> dict:
    """Estimación final con el motor que esté disponible."""
    minutos_ms = _estimar_mindspore(distancia_km, velocidad_kmh, hora, zona,
                                    paradas_restantes)
    if minutos_ms is not None:
        return {"minutos": round(minutos_ms, 1), "motor": "mindspore"}
    minutos = estimar_respaldo(distancia_km, velocidad_kmh, hora, zona,
                               paradas_restantes)
    return {"minutos": round(minutos, 1), "motor": "respaldo"}
