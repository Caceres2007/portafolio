#!/usr/bin/env python3
"""Corre todas las consultas de consultas/ contra la base y escribe resultados.md
y tablero-datos.js (los datos que usa tablero.html).

La base se abre en modo solo lectura: ninguna consulta la puede cambiar.
Uso: python3 correr.py
"""
import json
import sqlite3
from pathlib import Path

AQUI = Path(__file__).resolve().parent
BASE = AQUI / "datos" / "banco_ficticio.db"


def formato(valor):
    if valor is None:
        return "—"
    if isinstance(valor, float):
        return "{:,.2f}".format(valor) if abs(valor) >= 1000 else "{:g}".format(valor)
    return str(valor)


def tabla_markdown(columnas, filas):
    lineas = ["| " + " | ".join(columnas) + " |", "|" + "|".join("---" for _ in columnas) + "|"]
    lineas += ["| " + " | ".join(formato(v) for v in f) + " |" for f in filas]
    return "\n".join(lineas)


def main():
    con = sqlite3.connect("file:%s?mode=ro" % BASE, uri=True)
    partes = ["# Resultados de las consultas", "",
              "Generado con `python3 correr.py` sobre `datos/banco_ficticio.db` (datos inventados).", ""]
    tablero = {}
    for archivo in sorted((AQUI / "consultas").glob("*.sql")):
        sql = archivo.read_text(encoding="utf-8")
        pregunta = next((l[3:].strip() for l in sql.splitlines() if l.startswith("--")), archivo.stem)
        cursor = con.execute(sql)
        columnas = [d[0] for d in cursor.description]
        filas = cursor.fetchall()
        partes += ["## %s" % archivo.stem.replace("_", " "), "", "_%s_ ([consulta](consultas/%s))" % (pregunta, archivo.name), "",
                   tabla_markdown(columnas, filas), ""]
        tablero[archivo.stem] = {"pregunta": pregunta, "sql": sql, "columnas": columnas, "filas": filas}
        print("✓ %-32s %3d filas" % (archivo.name, len(filas)))
    (AQUI / "resultados.md").write_text("\n".join(partes), encoding="utf-8")
    (AQUI / "tablero-datos.js").write_text(
        "// Generado por correr.py: resultados de las consultas para tablero.html.\nvar DATOS = " +
        json.dumps(tablero, ensure_ascii=False) + ";\n", encoding="utf-8")
    print("Listo: resultados.md y tablero-datos.js")


if __name__ == "__main__":
    main()
