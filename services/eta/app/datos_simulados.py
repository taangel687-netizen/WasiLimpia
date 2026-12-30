"""Generador de datos SIMULADOS de entrenamiento para el servicio ETA.

IMPORTANTE: estos datos son simulados, generados por fórmula con ruido.
No son recorridos reales. Sirven para entrenar y demostrar el modelo
hasta tener datos reales de operación; el CSV lo dice en su cabecera.
"""
from __future__ import annotations

import csv
import os
import random

from .modelo import estimar_respaldo

ZONAS = ["mercado", "centro-este", "centro-norte", "ronda-norte"]
RUTA_CSV = os.path.join(os.path.dirname(__file__), "..", "datos",
                        "entrenamiento_simulado.csv")


def generar(n: int = 4000, semilla: int = 42) -> list[dict]:
    rng = random.Random(semilla)
    filas = []
    for _ in range(n):
        distancia = round(rng.uniform(0.2, 8.0), 2)
        velocidad = round(rng.uniform(8.0, 35.0), 1)
        hora = rng.randint(5, 20)
        zona = rng.choice(ZONAS)
        paradas = rng.randint(0, 15)
        # Verdad simulada: la fórmula de respaldo + ruido gaussiano.
        minutos = estimar_respaldo(distancia, velocidad, hora, zona, paradas)
        minutos = max(1.0, minutos * rng.gauss(1.0, 0.08))
        filas.append({
            "distancia_km": distancia,
            "velocidad_kmh": velocidad,
            "hora": hora,
            "zona": zona,
            "paradas_restantes": paradas,
            "minutos": round(minutos, 2),
        })
    return filas


def guardar_csv(filas: list[dict], ruta: str = RUTA_CSV) -> str:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "w", newline="", encoding="utf-8") as f:
        f.write("# DATOS SIMULADOS de WasiLimpia - no son recorridos reales\n")
        f.write("# Generados por app/datos_simulados.py para entrenar el ETA\n")
        escritor = csv.DictWriter(f, fieldnames=list(filas[0].keys()))
        escritor.writeheader()
        escritor.writerows(filas)
    return ruta


if __name__ == "__main__":
    ruta = guardar_csv(generar())
    print(f"Datos SIMULADOS guardados en {ruta}")
