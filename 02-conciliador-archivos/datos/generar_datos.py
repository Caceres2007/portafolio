#!/usr/bin/env python3
"""Genera los archivos de ejemplo (100 % inventados, semilla fija):

- pedidos_tienda.csv y pedidos_tienda.xlsx: lo que registró la tienda en línea.
- liquidacion_mensajeria.txt: el reporte de ancho fijo que manda la mensajería.
- casos_esperados.json: las diferencias que se metieron a propósito (para las pruebas).

Uso: python3 datos/generar_datos.py
"""
import base64
import csv
import json
import random
import sys
import zipfile
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from xml.sax.saxutils import escape

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parent))
from conciliador import comision_esperada  # noqa: E402

random.seed(42)
NOMBRES = ["Ana", "Luis", "Sofía", "Carlos", "María", "José", "Lucía", "Diego", "Andrea", "Pablo", "Gabriela", "Rodrigo"]
APELLIDOS = ["Pérez", "López", "García", "Morales", "Castillo", "Méndez", "Ramírez", "Herrera", "Juárez", "Fuentes"]


def generar_pedidos():
    pedidos = []
    dia = date(2026, 11, 2)
    for n in range(1, 131):
        if n % 6 == 0:
            dia += timedelta(days=1)
        metodo = random.choices(["Contra entrega", "Tarjeta", "Transferencia"], [60, 25, 15])[0]
        estado = random.choices(["Entregado", "Devuelto", "Pendiente"], [88, 6, 6])[0]
        total = Decimal(random.randint(4500, 125000)) / 100
        pedidos.append({
            "pedido": "PED-%06d" % (100000 + n), "fecha": dia.isoformat(),
            "cliente": "%s %s" % (random.choice(NOMBRES), random.choice(APELLIDOS)),
            "metodo_pago": metodo, "total": total, "estado": estado,
        })
    return pedidos


def generar_liquidacion(pedidos):
    """Arma las líneas de la mensajería y mete diferencias a propósito."""
    esperados = []
    ce = [p for p in pedidos if p["metodo_pago"] == "Contra entrega"]
    entregados = [p for p in ce if p["estado"] == "Entregado"]
    lineas = []
    for i, p in enumerate(ce):
        if p["estado"] == "Pendiente":
            continue
        devuelto = p["estado"] == "Devuelto"
        monto = Decimal("0.00") if devuelto else p["total"]
        lineas.append({"pedido": p["pedido"], "fecha": p["fecha"], "monto": monto,
                       "comision": comision_esperada(monto), "estado": "DEVUELTO" if devuelto else "ENTREGADO"})

    def linea(pedido):
        return next(l for l in lineas if l["pedido"] == pedido)

    # 1) Montos distintos
    for p, ajuste in ((entregados[3], Decimal("-5.00")), (entregados[10], Decimal("0.50"))):
        linea(p["pedido"])["monto"] += ajuste
        linea(p["pedido"])["comision"] = comision_esperada(linea(p["pedido"])["monto"])
        esperados.append(("Monto distinto", p["pedido"]))
    # 2) Entregados que no vienen en la liquidación
    for p in (entregados[5], entregados[20]):
        lineas.remove(linea(p["pedido"]))
        esperados.append(("No liquidado", p["pedido"]))
    # 3) Una guía de un pedido que no existe en la tienda
    lineas.append({"pedido": "PED-999001", "fecha": "2026-11-12", "monto": Decimal("310.00"),
                   "comision": comision_esperada(Decimal("310.00")), "estado": "ENTREGADO"})
    esperados.append(("No existe en la tienda", "PED-999001"))
    # 4) Un pedido que viene dos veces
    lineas.append(dict(linea(entregados[8]["pedido"])))
    esperados.append(("Duplicado en la liquidación", entregados[8]["pedido"]))
    # 5) Comisiones que no siguen la tarifa
    for p in (entregados[12], entregados[15]):
        linea(p["pedido"])["comision"] += Decimal("2.25")
        esperados.append(("Comisión distinta a la tarifa", p["pedido"]))
    # 6) Devuelto según la mensajería pero con cobro
    devueltos = [p for p in ce if p["estado"] == "Devuelto"]
    l = linea(devueltos[0]["pedido"])
    l["monto"] = devueltos[0]["total"]
    l["comision"] = comision_esperada(l["monto"])
    esperados.append(("Cobro en pedido devuelto", devueltos[0]["pedido"]))
    # 7) La mensajería lo devolvió y la tienda lo tiene como entregado
    l = linea(entregados[25]["pedido"])
    l.update(monto=Decimal("0.00"), comision=Decimal("0.00"), estado="DEVUELTO")
    esperados.append(("Devuelto sin registrar", entregados[25]["pedido"]))
    # 8) Un pedido pagado con tarjeta que la mensajería cobró otra vez
    tarjeta = next(p for p in pedidos if p["metodo_pago"] == "Tarjeta" and p["estado"] == "Entregado")
    lineas.append({"pedido": tarjeta["pedido"], "fecha": tarjeta["fecha"], "monto": tarjeta["total"],
                   "comision": comision_esperada(tarjeta["total"]), "estado": "ENTREGADO"})
    esperados.append(("No es contra entrega", tarjeta["pedido"]))

    lineas.sort(key=lambda x: (x["fecha"], x["pedido"]))
    for n, l in enumerate(lineas, start=1):
        l["guia"] = "%010d" % (7700000000 + n * 37)
    return lineas, esperados


def importe(valor):
    texto = "{:,.2f}".format(abs(valor))
    return texto + "-" if valor < 0 else texto


def escribir_reporte(lineas, ruta, por_pagina=35):
    def encabezado(pagina):
        return [
            "\x0cMENSAJERÍA DE EJEMPLO, S.A.            LIQUIDACIÓN DE COBROS CONTRA ENTREGA          PÁGINA %3d" % pagina,
            "CLIENTE: TIENDA EN LÍNEA DE EJEMPLO      PERÍODO: 01/11/2026 AL 30/11/2026",
            "",
            "GUIA        PEDIDO        FECHA       MONTO COBRADO    COMISION    ESTADO",
            "----------  ------------  ----------  --------------  ----------  ------------",
        ]

    salida = []
    for i, l in enumerate(lineas):
        if i % por_pagina == 0:
            if i:
                salida += ["", "                                         CONTINÚA EN LA SIGUIENTE PÁGINA"]
            salida += encabezado(i // por_pagina + 1)
        fecha = date.fromisoformat(l["fecha"]).strftime("%d/%m/%Y")
        salida.append("%-10s  %-12s  %-10s  %14s  %10s  %-12s" % (l["guia"], l["pedido"], fecha, importe(l["monto"]), importe(l["comision"]), l["estado"]))
    total_monto = sum(l["monto"] for l in lineas)
    total_comision = sum(l["comision"] for l in lineas)
    salida += ["----------  ------------  ----------  --------------  ----------  ------------",
               "TOTAL GENERAL       %6d                %14s  %10s" % (len(lineas), importe(total_monto), importe(total_comision)),
               "", "*** FIN DEL REPORTE ***"]
    # Los sistemas viejos suelen mandar Latin-1 con saltos CRLF
    ruta.write_bytes("\r\n".join(salida).encode("latin-1") + b"\r\n")


def escribir_csv(pedidos, ruta):
    with open(ruta, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["pedido", "fecha", "cliente", "metodo_pago", "total", "estado"])
        for p in pedidos:
            w.writerow([p["pedido"], p["fecha"], p["cliente"], p["metodo_pago"], "%.2f" % p["total"], p["estado"]])


def escribir_xlsx(pedidos, ruta):
    """Escribe un .xlsx mínimo a mano (zip + XML), sin librerías."""
    def celda(ref, valor):
        if isinstance(valor, Decimal):
            return '<c r="%s"><v>%s</v></c>' % (ref, valor)
        return '<c r="%s" t="inlineStr"><is><t>%s</t></is></c>' % (ref, escape(str(valor)))

    columnas = ["pedido", "fecha", "cliente", "metodo_pago", "total", "estado"]
    filas = ['<row r="1">' + "".join(celda("%s1" % chr(65 + j), c) for j, c in enumerate(columnas)) + "</row>"]
    for i, p in enumerate(pedidos, start=2):
        filas.append('<row r="%d">' % i + "".join(celda("%s%d" % (chr(65 + j), i), p[c]) for j, c in enumerate(columnas)) + "</row>")
    hoja = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            "<sheetData>" + "".join(filas) + "</sheetData></worksheet>")
    archivos = {
        "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
        "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Pedidos" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        "xl/worksheets/sheet1.xml": hoja,
    }
    with zipfile.ZipFile(ruta, "w", zipfile.ZIP_DEFLATED) as z:
        for nombre, contenido in archivos.items():
            info = zipfile.ZipInfo(nombre, (2026, 11, 1, 0, 0, 0))  # fecha fija: el archivo sale igualito cada vez
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, contenido)


def escribir_ejemplo_web(ruta):
    """Mete los archivos de ejemplo en la demo web para que funcione con doble clic, sin servidor."""
    archivos = {
        "pedidos": {"nombre": "pedidos_tienda.xlsx", "base64": base64.b64encode((AQUI / "pedidos_tienda.xlsx").read_bytes()).decode()},
        "liquidacion": {"nombre": "liquidacion_mensajeria.txt", "base64": base64.b64encode((AQUI / "liquidacion_mensajeria.txt").read_bytes()).decode()},
    }
    ruta.write_text("// Generado por datos/generar_datos.py: archivos de ejemplo inventados.\nvar EJEMPLO = " + json.dumps(archivos) + ";\n", encoding="utf-8")


def main():
    pedidos = generar_pedidos()
    lineas, esperados = generar_liquidacion(pedidos)
    escribir_csv(pedidos, AQUI / "pedidos_tienda.csv")
    escribir_xlsx(pedidos, AQUI / "pedidos_tienda.xlsx")
    escribir_reporte(lineas, AQUI / "liquidacion_mensajeria.txt")
    escribir_ejemplo_web(AQUI.parent / "demo" / "ejemplo.js")
    (AQUI / "casos_esperados.json").write_text(json.dumps(sorted(esperados), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Listo: %d pedidos, %d líneas en la liquidación, %d diferencias a propósito." % (len(pedidos), len(lineas), len(esperados)))


if __name__ == "__main__":
    main()
