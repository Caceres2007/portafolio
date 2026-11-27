"""Pruebas del conciliador. Uso: python3 -m unittest discover -s pruebas -v"""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
import conciliador as c  # noqa: E402

DATOS = RAIZ / "datos"


class Conversiones(unittest.TestCase):
    def test_montos(self):
        self.assertEqual(c.a_decimal("1,234.50"), Decimal("1234.50"))
        self.assertEqual(c.a_decimal("25.00-"), Decimal("-25.00"))
        self.assertEqual(c.a_decimal("Q 10"), Decimal("10.00"))
        self.assertEqual(c.a_decimal(""), Decimal("0"))

    def test_fechas(self):
        self.assertEqual(str(c.a_fecha("2026-11-03")), "2026-11-03")
        self.assertEqual(str(c.a_fecha("03/11/2026")), "2026-11-03")
        self.assertEqual(str(c.a_fecha(46329)), "2026-11-03")  # número de serie de Excel
        with self.assertRaises(ValueError):
            c.a_fecha("ayer")

    def test_comision(self):
        self.assertEqual(c.comision_esperada(Decimal("100")), Decimal("10.00"))  # mínima
        self.assertEqual(c.comision_esperada(Decimal("1000")), Decimal("35.00"))
        self.assertEqual(c.comision_esperada(Decimal("0")), Decimal("0.00"))


class Lectura(unittest.TestCase):
    def test_xlsx_y_csv_dan_lo_mismo(self):
        quitar_fila = lambda filas: [{k: v for k, v in f.items() if k != "fila"} for f in filas]
        self.assertEqual(quitar_fila(c.leer_tabla(DATOS / "pedidos_tienda.xlsx")), quitar_fila(c.leer_tabla(DATOS / "pedidos_tienda.csv")))

    def test_reporte_se_salta_encabezados_y_lee_el_total(self):
        detalles, control = c.leer_reporte(DATOS / "liquidacion_mensajeria.txt")
        self.assertEqual(len(detalles), control["cantidad"])
        self.assertTrue(all(d["pedido"].startswith("PED-") for d in detalles))
        self.assertIn(detalles[0]["estado"], ("ENTREGADO", "DEVUELTO"))

    def test_csv_con_punto_y_coma_y_columna_faltante(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "t.csv"
            ruta.write_text("pedido;fecha;cliente;metodo_pago;total;estado\nPED-000001;2026-11-02;Ana;Tarjeta;10.00;Entregado\n", encoding="utf-8")
            self.assertEqual(c.leer_tabla(ruta)[0]["total"], Decimal("10.00"))
            ruta.write_text("pedido,fecha,total\nPED-000001,2026-11-02,10\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "faltan columnas"):
                c.leer_tabla(ruta)


class Conciliacion(unittest.TestCase):
    def setUp(self):
        self.pedidos = c.leer_tabla(DATOS / "pedidos_tienda.xlsx")
        self.detalles, self.control = c.leer_reporte(DATOS / "liquidacion_mensajeria.txt")

    def test_encuentra_exactamente_las_diferencias_sembradas(self):
        diferencias, resumen = c.conciliar(self.pedidos, self.detalles, self.control)
        encontradas = sorted([d["tipo"], d["pedido"]] for d in diferencias)
        esperadas = json.loads((DATOS / "casos_esperados.json").read_text(encoding="utf-8"))
        self.assertEqual(encontradas, esperadas)
        self.assertTrue(resumen["control"].startswith("OK"))

    def test_sin_diferencias_si_todo_cuadra(self):
        pedidos = [{"pedido": "PED-000001", "fecha": None, "cliente": "X", "metodo_pago": "Contra entrega", "total": Decimal("500.00"), "estado": "Entregado", "fila": 2}]
        detalles = [{"guia": "1", "pedido": "PED-000001", "fecha": None, "monto": Decimal("500.00"), "comision": Decimal("17.50"), "estado": "ENTREGADO", "linea": 6}]
        diferencias, resumen = c.conciliar(pedidos, detalles, {"cantidad": 1, "monto": Decimal("500.00"), "comision": Decimal("17.50")})
        self.assertEqual(diferencias, [])
        self.assertEqual(resumen["deposito_esperado"], resumen["deposito_reportado"])

    def test_detecta_total_general_alterado_o_faltante(self):
        texto = (DATOS / "liquidacion_mensajeria.txt").read_bytes().decode("latin-1")
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "r.txt"
            sin_ultima = "\r\n".join(l for l in texto.split("\r\n") if not l.startswith("7700001406"))
            ruta.write_bytes(sin_ultima.encode("latin-1"))
            d, ctrl = c.leer_reporte(ruta)
            self.assertIn("NO CUADRA", c.conciliar(self.pedidos, d, ctrl)[1]["control"])
            ruta.write_bytes("\r\n".join(l for l in texto.split("\r\n") if not l.startswith("TOTAL")).encode("latin-1"))
            d, ctrl = c.leer_reporte(ruta)
            self.assertIsNone(ctrl)
            self.assertIn("no trae", c.conciliar(self.pedidos, d, ctrl)[1]["control"])

    def test_linea_de_comandos_guarda_resultados(self):
        with tempfile.TemporaryDirectory() as tmp:
            c.main([str(DATOS / "pedidos_tienda.csv"), str(DATOS / "liquidacion_mensajeria.txt"), "--salida", tmp])
            self.assertEqual(sorted(p.name for p in Path(tmp).iterdir()), ["diferencias.csv", "resumen.json", "resumen.md"])
            self.assertEqual(len((Path(tmp) / "diferencias.csv").read_text(encoding="utf-8-sig").strip().splitlines()), 12)


NODE = shutil.which("node") or next((str(p) for p in Path.home().glob(".local/*/node/bin/node")), None)


@unittest.skipUnless(NODE, "Node no está instalado")
class VersionWeb(unittest.TestCase):
    """La demo web (JavaScript) tiene que dar exactamente lo mismo que el script de Python."""

    def test_python_y_javascript_dan_lo_mismo(self):
        pedidos = c.leer_tabla(DATOS / "pedidos_tienda.xlsx")
        detalles, control = c.leer_reporte(DATOS / "liquidacion_mensajeria.txt")
        diferencias, resumen = c.conciliar(pedidos, detalles, control)
        for tienda in ("pedidos_tienda.xlsx", "pedidos_tienda.csv"):
            salida = subprocess.run([NODE, str(RAIZ / "pruebas" / "correr_js.js"), str(DATOS / tienda), str(DATOS / "liquidacion_mensajeria.txt")],
                                    capture_output=True, text=True, check=True)
            js = json.loads(salida.stdout)
            self.assertEqual(js["diferencias"], diferencias)
            for campo in ("cobrado_segun_tienda", "cobrado_segun_mensajeria", "comision_cobrada", "deposito_esperado", "deposito_reportado"):
                self.assertEqual(Decimal(js["resumen"][campo]) / 100, resumen[campo], campo)
            self.assertEqual(js["resumen"]["cuadrados"], resumen["cuadrados"])
            self.assertTrue(js["resumen"]["control_ok"])


if __name__ == "__main__":
    unittest.main()
