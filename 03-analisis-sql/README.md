# Análisis de transferencias con SQL

Análisis de una base de datos **inventada** de un banco ficticio (clientes, cuentas, bancos destino y 494 transferencias de septiembre a noviembre de 2026) con SQLite. Las consultas van de lo básico (`GROUP BY`) a CTEs y funciones de ventana, y cierran con una revisión de calidad de datos.

> Todos los datos son ficticios: nombres, cuentas, bancos y montos salen de listas inventadas y números aleatorios con semilla fija.

**Tablero:** abrí [`tablero.html`](tablero.html). Cada gráfica sale de una consulta y trae un botón “Ver SQL”.

![Tablero del análisis](../assets/capturas/sql.jpg)

## Cómo correrlo

```bash
python3 correr.py          # corre todas las consultas y escribe resultados.md y tablero-datos.js
sqlite3 -header -column datos/banco_ficticio.db < consultas/04_bancos_destino.sql   # una sola
```

La base se abre en modo solo lectura. No necesita instalar nada aparte de Python 3.

## Modelo de datos

```mermaid
erDiagram
    clientes ||--o{ cuentas : tiene
    cuentas ||--o{ transferencias : origina
    bancos ||--o{ transferencias : recibe
    clientes { int id_cliente text nombre text tipo_cliente text departamento }
    cuentas { int id_cuenta text tipo_cuenta text moneda real saldo text estado }
    transferencias { int id_transferencia real monto text tipo text estado text fecha text hora text agencia }
    bancos { int id_banco text sigla text nombre }
```

| Tabla | Filas |
|---|---:|
| clientes | 80 |
| cuentas | 140 |
| bancos | 9 |
| transferencias | 494 |

## Consultas

| # | Pregunta | Técnica |
|---|---|---|
| [01](consultas/01_resumen_por_estado.sql) | ¿Cómo se reparten por estado? | `GROUP BY`, `SUM() OVER ()` |
| [02](consultas/02_volumen_mensual.sql) | Volumen y tasa de aprobación por mes | `strftime`, `CASE` |
| [03](consultas/03_top_clientes.sql) | Top 10 clientes por monto aprobado | `JOIN` de 3 tablas |
| [04](consultas/04_bancos_destino.sql) | Participación por banco destino | `RANK() OVER` |
| [05](consultas/05_problemas_por_agencia.sql) | Tasa de rechazos y devoluciones por agencia | `COALESCE`, `HAVING` |
| [06](consultas/06_horas_pico.sql) | Carga por hora del día | pivote con `CASE` |
| [07](consultas/07_top3_clientes_por_mes.sql) | Top 3 clientes de cada mes | CTE + `ROW_NUMBER() PARTITION BY` |
| [08](consultas/08_acumulado_semanal.sql) | Acumulado y promedio móvil semanal | `SUM/AVG OVER`, `LAG` |
| [09](consultas/09_calidad_de_datos.sql) | Revisión de calidad de datos | `UNION ALL`, `NOT EXISTS`, `LEFT JOIN` |
| [10](consultas/10_personas_vs_empresas.sql) | Personas contra empresas | subconsulta + `LEFT JOIN` |

Todos los resultados están en [resultados.md](resultados.md).

## Hallazgos

1. **6 de cada 10 se aprueban; 2 de cada 10 terminan con problema.** 59.1 % aprobadas, 11.3 % rechazadas y 9.5 % devueltas. Otro 20 % sigue en proceso (ingresadas o validadas): Q9.2 millones esperando.
2. **Una agencia duplica la tasa de problemas de otra.** Puerto Barrios tiene 31.8 % de rechazos y devoluciones contra 14.5 % de Mixco. Con 44 y 55 casos la muestra es chica, así que lo tomaría como una alerta para revisar (capacitación, tipo de clientes) y no como conclusión.
3. **El destino está repartido.** Los 4 bancos con más monto suman el 51 %; el que menos recibe tiene 6.9 %. No hay dependencia fuerte de un solo destino.
4. **La hora pico en cantidad es a las 9:00** (67 transferencias), pero el monto más alto se mueve a las 14:00. Para planificar turnos importa más la cantidad; para liquidez, el monto.
5. **El volumen semanal varía hasta ±25 %** de una semana a otra; el promedio móvil de 3 semanas se mantiene entre Q2.4 y Q3.0 millones.
6. **Las personas mandan el 81 % del monto.** Las empresas son pocas (13) pero con ticket promedio 12 % más alto.
7. **Calidad de datos:** no hay montos negativos, transferencias desde cuentas cerradas ni anteriores a la apertura de la cuenta. Hay 13 transferencias sin agencia y 11 clientes sin movimiento; ambos casos hay que explicarlos antes de usar la agencia como dimensión.

## Lo que sigue

- El mismo tablero en Power BI.
- El mismo análisis con pandas para comparar.

---

## English

**SQL analysis of a fictional bank's transfers.** SQLite database with made-up data (80 customers, 140 accounts, 9 fictional banks, 494 transfers). Ten queries go from aggregations to CTEs and window functions (`ROW_NUMBER`, `RANK`, running totals, moving averages, `LAG`) plus a data-quality check. `python3 correr.py` runs them all (read-only) and writes [resultados.md](resultados.md) and the data for the [dashboard](tablero.html). Key findings: 59 % approved and 21 % rejected or returned; one branch has twice the problem rate of another (small sample, flagged for review); peak load at 9:00; individuals send 81 % of the amount.
