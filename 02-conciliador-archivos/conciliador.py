#!/usr/bin/env python3
"""Conciliador de cobros contra entrega.

Cruza los pedidos de la tienda (Excel .xlsx o CSV) contra la liquidación que
manda la empresa de mensajería (reporte de texto de ancho fijo) y saca las
diferencias y un resumen.

Uso:
    python3 conciliador.py datos/pedidos_tienda.xlsx datos/liquidacion_mensajeria.txt --salida salida

Solo usa la biblioteca estándar de Python (3.8+).
"""
import argparse
import csv
import io
import json
import re
import sys
import zipfile
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from xml.etree import ElementTree as ET

CENTAVO = Decimal("0.01")

# ---------------------------------------------------------------------------
# Formato del reporte de ancho fijo (posiciones desde 1, como en la especificación)
# ---------------------------------------------------------------------------
LAYOUT = [
    # campo,      desde, hasta
    ("guia",          1, 10),
    ("pedido",       13, 24),
    ("fecha",        27, 36),
    ("monto",        39, 52),
    ("comision",     55, 64),
    ("estado",       67, 78),
]
LINEA_DETALLE = re.compile(r"^\d{10}  PED-\d{6}")
LINEA_TOTAL = re.compile(r"^TOTAL GENERAL\s+(\d+)\s+([\d,]+\.\d{2}-?)\s+([\d,]+\.\d{2}-?)")

# Tarifa pactada con la mensajería (se puede cambiar por parámetro)
TARIFA_PORCENTAJE = Decimal("3.5")
TARIFA_MINIMA = Decimal("10.00")


def a_decimal(texto):
    """'1,234.50' -> 1234.50 ; '25.00-' -> -25.00 (signo al final, como en reportes viejos)."""
    t = str(texto).strip().replace(",", "").replace("Q", "").strip()
    if not t:
        return Decimal("0")
    negativo = t.endswith("-") or t.startswith("-")
    t = t.strip("-")
    valor = Decimal(t).quantize(CENTAVO, rounding=ROUND_HALF_UP)
    return -valor if negativo else valor


def a_fecha(valor):
    """Acepta AAAA-MM-DD, DD/MM/AAAA o un número de serie de Excel."""
    if isinstance(valor, (int, float)) or re.fullmatch(r"\d+(\.\d+)?", str(valor).strip()):
        return date(1899, 12, 30) + timedelta(days=int(float(valor)))
    t = str(valor).strip()
    for formato in ("%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(t, formato).date()
        except ValueError:
            pass
    raise ValueError("Fecha que no entiendo: %r" % valor)


# ---------------------------------------------------------------------------
# Lectura de la tabla de la tienda (CSV o .xlsx sin librerías)
# ---------------------------------------------------------------------------
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def _columna(ref):
    letras = re.match(r"[A-Z]+", ref).group(0)
    n = 0
    for c in letras:
        n = n * 26 + ord(c) - 64
    return n - 1


def leer_xlsx(ruta):
    """Lee la primera hoja de un .xlsx: un .xlsx es un zip con XML adentro."""
    with zipfile.ZipFile(ruta) as z:
        compartidos = []
        if "xl/sharedStrings.xml" in z.namelist():
            raiz = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in raiz.findall("m:si", NS):
                compartidos.append("".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])))
        hojas = sorted(n for n in z.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n))
        raiz = ET.fromstring(z.read(hojas[0]))
    filas = []
    for fila in raiz.iter("{%s}row" % NS["m"]):
        valores = {}
        for celda in fila.findall("m:c", NS):
            tipo = celda.get("t")
            if tipo == "inlineStr":
                valor = "".join(t.text or "" for t in celda.iter("{%s}t" % NS["m"]))
            else:
                v = celda.find("m:v", NS)
                valor = "" if v is None else v.text
                if tipo == "s":
                    valor = compartidos[int(valor)]
            valores[_columna(celda.get("r"))] = valor
        if valores:
            filas.append([valores.get(i, "") for i in range(max(valores) + 1)])
    return filas


def leer_tabla(ruta):
    ruta = Path(ruta)
    if ruta.suffix.lower() == ".xlsx":
        filas = leer_xlsx(ruta)
    elif ruta.suffix.lower() == ".csv":
        texto = ruta.read_bytes().decode("utf-8-sig")
        separador = ";" if texto.splitlines()[0].count(";") > texto.splitlines()[0].count(",") else ","
        filas = list(csv.reader(io.StringIO(texto), delimiter=separador))
    else:
        raise ValueError("Solo leo .xlsx o .csv (convertí el .xls viejo a .xlsx).")
    encabezado = [str(c).strip().lower() for c in filas[0]]
    faltan = {"pedido", "fecha", "cliente", "metodo_pago", "total", "estado"} - set(encabezado)
    if faltan:
        raise ValueError("Al archivo de la tienda le faltan columnas: " + ", ".join(sorted(faltan)))
    registros = []
    for numero, fila in enumerate(filas[1:], start=2):
        if not any(str(c).strip() for c in fila):
            continue
        r = dict(zip(encabezado, [str(c).strip() for c in fila]))
        registros.append({
            "pedido": r["pedido"], "fecha": a_fecha(r["fecha"]), "cliente": r["cliente"],
            "metodo_pago": r["metodo_pago"], "total": a_decimal(r["total"]), "estado": r["estado"],
            "fila": numero,
        })
    return registros


# ---------------------------------------------------------------------------
# Lectura del reporte de ancho fijo
# ---------------------------------------------------------------------------
def leer_texto(ruta):
    datos = Path(ruta).read_bytes()
    for codificacion in ("utf-8", "latin-1"):
        try:
            return datos.decode(codificacion)
        except UnicodeDecodeError:
            continue


def leer_reporte(ruta):
    """Devuelve (detalles, control). Se salta encabezados, saltos de página y rayas."""
    detalles, control = [], None
    # Ojo: splitlines() también corta en el salto de página (\x0c) y movería los números de línea.
    for numero, linea in enumerate(leer_texto(ruta).replace("\r\n", "\n").split("\n"), start=1):
        linea = linea.strip("\r\x0c")
        if LINEA_DETALLE.match(linea):
            campos = {c: linea[a - 1:b].strip() for c, a, b in LAYOUT}
            detalles.append({
                "guia": campos["guia"], "pedido": campos["pedido"], "fecha": a_fecha(campos["fecha"]),
                "monto": a_decimal(campos["monto"]), "comision": a_decimal(campos["comision"]),
                "estado": campos["estado"], "linea": numero,
            })
        elif LINEA_TOTAL.match(linea):
            m = LINEA_TOTAL.match(linea)
            control = {"cantidad": int(m.group(1)), "monto": a_decimal(m.group(2)), "comision": a_decimal(m.group(3))}
    return detalles, control


# ---------------------------------------------------------------------------
# Conciliación
# ---------------------------------------------------------------------------
def comision_esperada(monto, porcentaje=TARIFA_PORCENTAJE, minima=TARIFA_MINIMA):
    if monto <= 0:
        return Decimal("0.00")
    return max((monto * porcentaje / 100).quantize(CENTAVO, rounding=ROUND_HALF_UP), minima)


def conciliar(pedidos, detalles, control, porcentaje=TARIFA_PORCENTAJE, minima=TARIFA_MINIMA):
    diferencias = []

    def anotar(tipo, pedido, tienda="", mensajeria="", detalle=""):
        diferencias.append({"tipo": tipo, "pedido": pedido, "monto_tienda": tienda,
                            "monto_mensajeria": mensajeria, "detalle": detalle})

    contra_entrega = {p["pedido"]: p for p in pedidos if p["metodo_pago"].lower() == "contra entrega"}
    todos = {p["pedido"]: p for p in pedidos}
    repetidos_tienda = [k for k, n in Counter(p["pedido"] for p in pedidos).items() if n > 1]
    for k in repetidos_tienda:
        anotar("Duplicado en la tienda", k, detalle="El pedido aparece más de una vez en el archivo de la tienda")

    por_pedido = defaultdict(list)
    for d in detalles:
        por_pedido[d["pedido"]].append(d)

    cuadrados = 0
    for pedido, lineas in sorted(por_pedido.items()):
        if len(lineas) > 1:
            anotar("Duplicado en la liquidación", pedido, mensajeria=str(sum(l["monto"] for l in lineas)),
                   detalle="Viene %d veces (líneas %s)" % (len(lineas), ", ".join(str(l["linea"]) for l in lineas)))
        d = lineas[0]
        esperada = comision_esperada(d["monto"], porcentaje, minima)
        if d["comision"] != esperada:
            anotar("Comisión distinta a la tarifa", pedido, mensajeria=str(d["comision"]),
                   detalle="Cobró Q%s y por tarifa son Q%s" % (d["comision"], esperada))
        p = contra_entrega.get(pedido)
        if p is None:
            otro = todos.get(pedido)
            anotar("No es contra entrega" if otro else "No existe en la tienda", pedido,
                   tienda=str(otro["total"]) if otro else "", mensajeria=str(d["monto"]),
                   detalle=("En la tienda se pagó con " + otro["metodo_pago"]) if otro else "Guía " + d["guia"])
            continue
        if d["estado"] == "DEVUELTO":
            if d["monto"] != 0:
                anotar("Cobro en pedido devuelto", pedido, str(p["total"]), str(d["monto"]), "La mensajería lo marca devuelto pero reporta cobro")
            elif p["estado"].lower() != "devuelto":
                anotar("Devuelto sin registrar", pedido, str(p["total"]), "0.00", "En la tienda sigue como " + p["estado"])
            else:
                cuadrados += 1
            continue
        if d["monto"] != p["total"]:
            anotar("Monto distinto", pedido, str(p["total"]), str(d["monto"]), "Diferencia Q%s" % (d["monto"] - p["total"]))
        else:
            cuadrados += 1

    for pedido, p in sorted(contra_entrega.items()):
        if pedido not in por_pedido and p["estado"].lower() == "entregado":
            anotar("No liquidado", pedido, tienda=str(p["total"]), detalle="Entregado el %s y no viene en la liquidación" % p["fecha"])

    suma_monto = sum((d["monto"] for d in detalles), Decimal("0"))
    suma_comision = sum((d["comision"] for d in detalles), Decimal("0"))
    esperado = sum((p["total"] for p in contra_entrega.values() if p["estado"].lower() == "entregado"), Decimal("0"))
    comision_tarifa = sum((comision_esperada(p["total"], porcentaje, minima) for p in contra_entrega.values() if p["estado"].lower() == "entregado"), Decimal("0"))
    resumen = {
        "pedidos_tienda": len(pedidos),
        "pedidos_contra_entrega": len(contra_entrega),
        "lineas_liquidacion": len(detalles),
        "cuadrados": cuadrados,
        "diferencias": len(diferencias),
        "diferencias_por_tipo": dict(Counter(d["tipo"] for d in diferencias)),
        "cobrado_segun_tienda": esperado,
        "cobrado_segun_mensajeria": suma_monto,
        "comision_cobrada": suma_comision,
        "comision_segun_tarifa": comision_tarifa,
        "deposito_esperado": esperado - comision_tarifa,
        "deposito_reportado": suma_monto - suma_comision,
        "control": None,
    }
    if control is None:
        resumen["control"] = "El reporte no trae línea TOTAL GENERAL: no se pudo revisar que esté completo."
    else:
        ok = control["cantidad"] == len(detalles) and control["monto"] == suma_monto and control["comision"] == suma_comision
        resumen["control"] = "OK: las líneas suman lo mismo que el TOTAL GENERAL." if ok else (
            "NO CUADRA el TOTAL GENERAL: dice %d líneas / Q%s / Q%s y el detalle suma %d / Q%s / Q%s"
            % (control["cantidad"], control["monto"], control["comision"], len(detalles), suma_monto, suma_comision))
    return diferencias, resumen


# ---------------------------------------------------------------------------
# Salida
# ---------------------------------------------------------------------------
def q(valor):
    return "Q{:,.2f}".format(valor)


def resumen_markdown(resumen, archivo_tienda, archivo_reporte):
    r = resumen
    lineas = [
        "# Resumen de conciliación", "",
        "- Tienda: `%s`" % Path(archivo_tienda).name,
        "- Liquidación: `%s`" % Path(archivo_reporte).name, "",
        "| Concepto | Valor |", "|---|---:|",
        "| Pedidos en la tienda | %d |" % r["pedidos_tienda"],
        "| Pedidos contra entrega | %d |" % r["pedidos_contra_entrega"],
        "| Líneas en la liquidación | %d |" % r["lineas_liquidacion"],
        "| Cuadran | %d |" % r["cuadrados"],
        "| Con diferencia | %d |" % r["diferencias"],
        "| Cobrado según la tienda | %s |" % q(r["cobrado_segun_tienda"]),
        "| Cobrado según la mensajería | %s |" % q(r["cobrado_segun_mensajeria"]),
        "| Comisión cobrada | %s |" % q(r["comision_cobrada"]),
        "| Comisión según tarifa | %s |" % q(r["comision_segun_tarifa"]),
        "| Depósito esperado | %s |" % q(r["deposito_esperado"]),
        "| Depósito reportado | %s |" % q(r["deposito_reportado"]),
        "| **Diferencia del depósito** | **%s** |" % q(r["deposito_reportado"] - r["deposito_esperado"]),
        "", "**Control del reporte:** " + r["control"], "", "## Diferencias por tipo", "",
        "| Tipo | Cantidad |", "|---|---:|",
    ]
    lineas += ["| %s | %d |" % (k, v) for k, v in sorted(r["diferencias_por_tipo"].items())]
    return "\n".join(lineas) + "\n"


def guardar(diferencias, resumen, carpeta, archivo_tienda, archivo_reporte):
    carpeta = Path(carpeta)
    carpeta.mkdir(parents=True, exist_ok=True)
    with open(carpeta / "diferencias.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=["tipo", "pedido", "monto_tienda", "monto_mensajeria", "detalle"])
        w.writeheader()
        w.writerows(diferencias)
    (carpeta / "resumen.md").write_text(resumen_markdown(resumen, archivo_tienda, archivo_reporte), encoding="utf-8")
    (carpeta / "resumen.json").write_text(json.dumps(resumen, ensure_ascii=False, indent=2, default=str), encoding="utf-8")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Concilia pedidos de la tienda contra la liquidación de la mensajería.")
    parser.add_argument("tienda", help="Pedidos de la tienda (.xlsx o .csv)")
    parser.add_argument("reporte", help="Liquidación de la mensajería (texto de ancho fijo)")
    parser.add_argument("--salida", default="salida", help="Carpeta donde se guardan los resultados")
    parser.add_argument("--porcentaje", type=Decimal, default=TARIFA_PORCENTAJE, help="Comisión pactada en %% (3.5)")
    parser.add_argument("--minima", type=Decimal, default=TARIFA_MINIMA, help="Comisión mínima por envío (10.00)")
    args = parser.parse_args(argv)

    pedidos = leer_tabla(args.tienda)
    detalles, control = leer_reporte(args.reporte)
    diferencias, resumen = conciliar(pedidos, detalles, control, args.porcentaje, args.minima)
    guardar(diferencias, resumen, args.salida, args.tienda, args.reporte)

    print(resumen_markdown(resumen, args.tienda, args.reporte))
    print("Resultados en %s/ (diferencias.csv, resumen.md, resumen.json)" % args.salida)
    return 0


if __name__ == "__main__":
    sys.exit(main())
