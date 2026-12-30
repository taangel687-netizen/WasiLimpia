"""Entrena el modelo ETA con MindSpore sobre datos SIMULADOS.

Uso (con MindSpore instalado en el entorno):
    python -m app.entrenar_mindspore

Guarda el checkpoint en services/eta/modelo_eta.ckpt y reporta el error
medio absoluto (MAE, en minutos) sobre un conjunto de prueba simulado.
Si MindSpore no está instalado, lo dice claramente y no finge entrenar:
el servicio sigue funcionando con el estimador de respaldo.
"""
from __future__ import annotations

import os
import sys

from .datos_simulados import generar
from .modelo import CHECKPOINT
from .red import vectorizar


def main() -> int:
    try:
        import mindspore as ms
        import mindspore.nn as nn
        import numpy as np
    except ImportError:
        print("MindSpore NO está instalado en este entorno.")
        print("Instálalo con: pip install mindspore  (wheel ~800 MB, CPU)")
        print("Mientras tanto el servicio usa el estimador de respaldo.")
        return 1

    from .red import RedETA

    ms.set_context(mode=ms.GRAPH_MODE, device_target="CPU")
    filas = generar(4000)
    corte = int(len(filas) * 0.85)
    train, prueba = filas[:corte], filas[corte:]

    def tensores(datos):
        x = np.array([vectorizar(f["distancia_km"], f["velocidad_kmh"],
                                 f["hora"], f["zona"],
                                 f["paradas_restantes"]) for f in datos],
                     dtype=np.float32)
        y = np.array([[f["minutos"]] for f in datos], dtype=np.float32)
        return ms.Tensor(x), ms.Tensor(y)

    x_train, y_train = tensores(train)
    x_test, y_test = tensores(prueba)

    red = RedETA()
    perdida = nn.MSELoss()
    optimizador = nn.Adam(red.trainable_params(), learning_rate=0.01)
    paso = nn.TrainOneStepCell(nn.WithLossCell(red, perdida), optimizador)
    paso.set_train()

    # Lotes completos: el conjunto simulado es chico (3400 filas).
    for epoca in range(1500):
        error = paso(x_train, y_train)
        if epoca % 500 == 0:
            print(f"Época {epoca}: pérdida {float(error):.2f}")

    red.set_train(False)
    prediccion = red(x_test).asnumpy()
    mae = float(np.mean(np.abs(prediccion - y_test.asnumpy())))
    print(f"MAE en prueba (datos SIMULADOS): {mae:.2f} minutos")

    os.makedirs(os.path.dirname(CHECKPOINT), exist_ok=True)
    ms.save_checkpoint(red, CHECKPOINT)
    print(f"Checkpoint guardado en {CHECKPOINT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
