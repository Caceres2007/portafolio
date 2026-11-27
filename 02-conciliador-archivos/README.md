# Conciliador de archivos (Excel/CSV contra reporte de ancho fijo)

Script en Python que cruza dos fuentes que deberían decir lo mismo y no siempre lo dicen:

- **Lo que registró la tienda:** pedidos en Excel (`.xlsx`) o CSV.
- **Lo que liquidó la mensajería:** un reporte de texto de ancho fijo, con encabezados de página, rayas, Latin-1 y una línea de total al final, como los que sacan los sistemas viejos.

Saca cada diferencia con su tipo y un resumen con el depósito esperado contra el reportado.

**Demo en el navegador:** abrí [`demo/index.html`](demo/index.html). Trae archivos de ejemplo y también acepta los tuyos; se leen en el navegador sin subirse a ningún lado.

![Demo web del conciliador](../assets/capturas/conciliador.jpg)

> El caso es inventado: una tienda en línea que cobra contra entrega con una empresa de mensajería ficticia. Todos los datos se generan con `datos/generar_datos.py` (semilla fija).

## Cómo correrlo

Solo necesita Python 3.8 o más nuevo, sin instalar librerías.

```bash
python3 datos/generar_datos.py      # vuelve a generar los archivos de ejemplo
python3 conciliador.py datos/pedidos_tienda.xlsx datos/liquidacion_mensajeria.txt --salida salida
python3 -m unittest discover -s pruebas -v
```

Las pruebas también corren la versión web (`demo/conciliador.js`) con Node y revisan que dé **exactamente** lo mismo que Python. Esa prueba encontró un error real: `splitlines()` de Python también corta en el salto de página de los reportes y movía los números de línea.

Deja en `salida/`:

- `diferencias.csv`: una fila por diferencia (tipo, pedido, monto de cada lado, detalle).
- `resumen.md` y `resumen.json`: totales, depósito esperado contra reportado y control del reporte.

## Qué revisa

| Tipo | Qué significa |
|---|---|
| Monto distinto | El cobro de la mensajería no es igual al total del pedido |
| No liquidado | La tienda lo entregó contra entrega y no viene en la liquidación |
| No existe en la tienda | La mensajería reporta un pedido que la tienda no tiene |
| Duplicado en la liquidación | El mismo pedido viene dos veces |
| Comisión distinta a la tarifa | La comisión no es 3.5 % con mínimo de Q10 (se cambia con `--porcentaje` y `--minima`) |
| Cobro en pedido devuelto | Viene como devuelto pero con monto cobrado |
| Devuelto sin registrar | La mensajería lo devolvió y en la tienda sigue como entregado |
| No es contra entrega | Se pagó con tarjeta o transferencia y la mensajería igual lo cobró |
| Control del reporte | La suma de las líneas tiene que dar igual que la línea `TOTAL GENERAL`; si no, el archivo vino incompleto |

## Resultado con los datos de ejemplo

Los datos de ejemplo traen 11 diferencias metidas a propósito, y el conciliador encuentra exactamente esas 11 (las pruebas lo revisan contra `datos/casos_esperados.json`).

| Concepto | Valor |
|---|---:|
| Pedidos en la tienda | 130 |
| Líneas en la liquidación | 77 |
| Cuadran | 70 |
| Con diferencia | 11 |
| Depósito esperado | Q43,248.29 |
| Depósito reportado | Q43,410.53 |
| **Diferencia** | **Q162.24** |

## Formato del reporte de ancho fijo

```
GUIA        PEDIDO        FECHA       MONTO COBRADO    COMISION    ESTADO
----------  ------------  ----------  --------------  ----------  ------------
7700000037  PED-100001    02/11/2026          405.48       14.19  ENTREGADO
```

| Campo | Posiciones |
|---|---|
| Guía | 1–10 |
| Pedido | 13–24 |
| Fecha (DD/MM/AAAA) | 27–36 |
| Monto cobrado | 39–52 |
| Comisión | 55–64 |
| Estado | 67–78 |

Las posiciones están en la constante `LAYOUT` de `conciliador.py`: para otro reporte se cambian ahí. Los montos negativos con el signo al final (`25.00-`) también se leen.

## Decisiones

- **`Decimal` en vez de `float`** para que Q0.10 + Q0.20 dé Q0.30 exacto.
- **Lector de `.xlsx` propio** (un `.xlsx` es un zip con XML): así corre en cualquier compu sin instalar `pandas` ni `openpyxl`. Lee textos compartidos, textos en línea y fechas como número de serie de Excel.
- **Dos versiones, una sola respuesta:** Python para correrlo en lote y JavaScript para usarlo en el navegador; las pruebas comparan las dos.
- **Se identifica la línea de detalle por su forma**, no por su número de línea, para saltarse encabezados y cambios de página sin importar cuántos vengan.

---

## English

**File reconciliation tool.** A dependency-free Python script that reconciles an online store's orders (Excel or CSV) against a courier's cash-on-delivery settlement sent as a fixed-width text report (page headers, Latin-1, control total). It flags amount mismatches, missing or unknown orders, duplicates, wrong fees, refunds charged anyway, and a control-total check, and writes `diferencias.csv` and a summary. A browser version (`demo/`) runs the same logic client-side and is tested to give identical output. All data is synthetic; the sample has 11 seeded discrepancies and the tests check that exactly those 11 are found. Uses `Decimal` for money and a small built-in `.xlsx` reader.
