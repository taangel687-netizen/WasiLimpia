"""Pruebas del servicio ETA. Correr desde services/eta/:
    python -m unittest discover -s tests -v
"""
import json
import threading
import unittest
import urllib.request
from http.server import HTTPServer

from app.datos_simulados import generar
from app.main import Manejador
from app.modelo import estimar, estimar_respaldo


class TestRespaldo(unittest.TestCase):
    def test_historia_demo_mercado(self):
        # Historia de diseño: Zona Mercado, camión a ~6 cuadras (~0.6 km),
        # 9 a.m., 4 paradas antes de la casa -> llegada corta, no absurda.
        minutos = estimar_respaldo(0.6, 12.0, 9, "mercado", 4)
        self.assertGreater(minutos, 3)
        self.assertLess(minutos, 15)

    def test_mas_distancia_mas_tiempo(self):
        cerca = estimar_respaldo(1.0, 15.0, 10, "centro-este", 2)
        lejos = estimar_respaldo(4.0, 15.0, 10, "centro-este", 2)
        self.assertGreater(lejos, cerca)

    def test_hora_punta_mas_lento(self):
        valle = estimar_respaldo(3.0, 18.0, 10, "mercado", 3)
        punta = estimar_respaldo(3.0, 18.0, 8, "mercado", 3)
        self.assertGreater(punta, valle)

    def test_paradas_suman(self):
        sin = estimar_respaldo(2.0, 15.0, 10, "ronda-norte", 0)
        con = estimar_respaldo(2.0, 15.0, 10, "ronda-norte", 10)
        self.assertAlmostEqual(con - sin, 8.0, places=5)

    def test_entradas_invalidas(self):
        with self.assertRaises(ValueError):
            estimar_respaldo(-1, 15, 10, "mercado", 0)
        with self.assertRaises(ValueError):
            estimar_respaldo(1, 0, 10, "mercado", 0)
        with self.assertRaises(ValueError):
            estimar_respaldo(1, 15, 25, "mercado", 0)

    def test_estimar_reporta_motor(self):
        resultado = estimar(0.6, 12.0, 9, "mercado", 4)
        self.assertIn(resultado["motor"], ("mindspore", "respaldo"))
        self.assertGreaterEqual(resultado["minutos"], 1)


class TestDatosSimulados(unittest.TestCase):
    def test_genera_filas_coherentes(self):
        filas = generar(100)
        self.assertEqual(len(filas), 100)
        for fila in filas:
            self.assertGreater(fila["minutos"], 0)
            self.assertIn(fila["zona"],
                          ("mercado", "centro-este", "centro-norte",
                           "ronda-norte"))


class TestApiHttp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.servidor = HTTPServer(("127.0.0.1", 0), Manejador)
        cls.puerto = cls.servidor.server_address[1]
        cls.hilo = threading.Thread(target=cls.servidor.serve_forever,
                                    daemon=True)
        cls.hilo.start()

    @classmethod
    def tearDownClass(cls):
        cls.servidor.shutdown()

    def test_salud(self):
        with urllib.request.urlopen(
                f"http://127.0.0.1:{self.puerto}/salud") as r:
            self.assertEqual(json.load(r)["estado"], "ok")

    def test_estimar(self):
        cuerpo = json.dumps({
            "distancia_km": 0.6, "velocidad_kmh": 12, "hora": 9,
            "zona": "mercado", "paradas_restantes": 4,
        }).encode()
        peticion = urllib.request.Request(
            f"http://127.0.0.1:{self.puerto}/estimar", data=cuerpo,
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(peticion) as r:
            resultado = json.load(r)
        self.assertGreater(resultado["minutos"], 0)
        self.assertIn("motor", resultado)


if __name__ == "__main__":
    unittest.main()
