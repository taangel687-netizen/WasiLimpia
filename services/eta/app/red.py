"""Red chica de MindSpore para estimar minutos de llegada.

Solo se importa cuando MindSpore está instalado (entrenamiento o
inferencia con checkpoint). Entradas normalizadas:
[distancia_km/10, velocidad_kmh/60, hora/23, factor_zona, paradas/20]
"""
from __future__ import annotations

from .modelo import FACTOR_ZONA


def vectorizar(distancia_km, velocidad_kmh, hora, zona, paradas_restantes):
    return [
        distancia_km / 10.0,
        velocidad_kmh / 60.0,
        hora / 23.0,
        FACTOR_ZONA.get(zona, 1.0),
        paradas_restantes / 20.0,
    ]


def _crear_red():
    import mindspore.nn as nn

    class RedETA(nn.Cell):
        def __init__(self):
            super().__init__()
            self.red = nn.SequentialCell(
                nn.Dense(5, 32), nn.ReLU(),
                nn.Dense(32, 16), nn.ReLU(),
                nn.Dense(16, 1),
            )

        def construct(self, x):
            return self.red(x)

    return RedETA


try:
    RedETA = _crear_red()
except Exception:  # MindSpore no instalado: la clase no existe todavía
    RedETA = None
