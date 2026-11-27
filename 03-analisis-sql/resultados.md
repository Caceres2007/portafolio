# Resultados de las consultas

Generado con `python3 correr.py` sobre `datos/banco_ficticio.db` (datos inventados).

## 01 resumen por estado

_¿Cuántas transferencias hay en cada estado y qué parte del total representan?_ ([consulta](consultas/01_resumen_por_estado.sql))

| estado | cantidad | monto_q | pct_cantidad | pct_monto |
|---|---|---|---|---|
| aprobada | 292 | 29,795,514.16 | 59.1 | 60.4 |
| rechazada | 56 | 6,524,969.69 | 11.3 | 13.2 |
| validada | 51 | 4,359,487.39 | 10.3 | 8.8 |
| ingresada | 48 | 4,837,004.76 | 9.7 | 9.8 |
| devuelta | 47 | 3,810,934.93 | 9.5 | 7.7 |

## 02 volumen mensual

_Volumen por mes: cantidad, monto, ticket promedio y tasa de aprobación._ ([consulta](consultas/02_volumen_mensual.sql))

| mes | transferencias | monto_q | ticket_promedio_q | pct_aprobadas | dias_habiles |
|---|---|---|---|---|---|
| 2026-09 | 207 | 21,908,530.77 | 105,838.31 | 58.9 | 22 |
| 2026-10 | 196 | 19,627,090.45 | 100,138.22 | 59.7 | 22 |
| 2026-11 | 91 | 7,792,289.71 | 85,629.56 | 58.2 | 10 |

## 03 top clientes

_Los 10 clientes con más monto aprobado enviado, con su tipo y departamento._ ([consulta](consultas/03_top_clientes.sql))

| nombre | tipo_cliente | departamento | transferencias | monto_aprobado_q |
|---|---|---|---|---|
| Esteban Fuentes Cifuentes | Persona | Chimaltenango | 8 | 1,367,431.05 |
| Pablo Cifuentes Ajú | Persona | Quetzaltenango | 13 | 1,353,013.95 |
| Rodrigo Ajú Tzoc | Persona | Huehuetenango | 8 | 1,163,034.76 |
| Paola Cifuentes Pérez | Persona | Petén | 6 | 1,158,635.97 |
| Mario Barrios Ajú | Persona | Retalhuleu | 8 | 1,029,585.14 |
| Distribuidora Ceiba | Empresa | Chimaltenango | 6 | 1,017,637.04 |
| Kevin Orellana Castillo | Persona | Guatemala | 11 | 968,451.23 |
| Constructora Tikal | Empresa | Guatemala | 5 | 962,919.73 |
| Andrea Morales Monterroso | Persona | Quetzaltenango | 4 | 886,730.92 |
| Paola García Cifuentes | Persona | Petén | 6 | 884,571.18 |

## 04 bancos destino

_¿A qué bancos (ficticios) se envía más? Participación y ranking por monto._ ([consulta](consultas/04_bancos_destino.sql))

| lugar | sigla | nombre | transferencias | monto_q | pct_monto |
|---|---|---|---|---|---|
| 1 | CRS | Crédito Rural Solidario | 54 | 6,416,714.36 | 13 |
| 2 | BCF | Banco Ceiba Financiero | 50 | 6,384,979.49 | 12.9 |
| 3 | BPT | Banco del Petén | 72 | 6,311,937.41 | 12.8 |
| 4 | BJG | Banco Jade de Guatemala | 55 | 6,211,108.87 | 12.6 |
| 5 | BVA | Banco Volcán de Agua | 50 | 5,691,434.45 | 11.5 |
| 6 | BAT | Banco Atitlán | 56 | 5,009,447.49 | 10.2 |
| 7 | BMY | Banco Maya | 54 | 4,951,000.60 | 10 |
| 8 | BMN | Banco Monja Blanca | 60 | 4,931,507.58 | 10 |
| 9 | BQT | Banco del Quetzal | 43 | 3,419,780.68 | 6.9 |

## 05 problemas por agencia

_Tasa de problemas (rechazadas + devueltas) por agencia, solo agencias con 20 o más._ ([consulta](consultas/05_problemas_por_agencia.sql))

| agencia | transferencias | con_problema | pct_problema |
|---|---|---|---|
| Puerto Barrios | 44 | 14 | 31.8 |
| Central | 53 | 14 | 26.4 |
| Cobán | 51 | 13 | 25.5 |
| Escuintla | 43 | 9 | 20.9 |
| Antigua | 43 | 9 | 20.9 |
| Zona 4 | 50 | 10 | 20 |
| Zona 10 | 54 | 10 | 18.5 |
| Villa Nueva | 48 | 8 | 16.7 |
| Xela | 40 | 6 | 15 |
| Mixco | 55 | 8 | 14.5 |

## 06 horas pico

_Carga de trabajo por hora del día, por tipo de transferencia._ ([consulta](consultas/06_horas_pico.sql))

| hora | total | inmediatas | diferidas | monto_q |
|---|---|---|---|---|
| 08:00 | 51 | 22 | 29 | 3,903,402.38 |
| 09:00 | 67 | 28 | 39 | 5,807,498.63 |
| 10:00 | 51 | 23 | 28 | 4,227,978.52 |
| 11:00 | 46 | 24 | 22 | 5,166,793.78 |
| 12:00 | 44 | 22 | 22 | 4,662,410.28 |
| 13:00 | 43 | 24 | 19 | 4,136,978.74 |
| 14:00 | 48 | 26 | 22 | 5,967,248.28 |
| 15:00 | 44 | 22 | 22 | 5,152,790.48 |
| 16:00 | 50 | 23 | 27 | 5,088,796.41 |
| 17:00 | 50 | 27 | 23 | 5,214,013.43 |

## 07 top3 clientes por mes

_Los 3 clientes con más monto aprobado en cada mes._ ([consulta](consultas/07_top3_clientes_por_mes.sql))

| mes | puesto | nombre | monto_q |
|---|---|---|---|
| 2026-09 | 1 | Esteban Fuentes Cifuentes | 934,477.08 |
| 2026-09 | 2 | Mario Barrios Ajú | 760,153.04 |
| 2026-09 | 3 | Paola García Cifuentes | 706,218.36 |
| 2026-10 | 1 | Andrea Morales Monterroso | 638,912.71 |
| 2026-10 | 2 | Sofía Barrios García | 605,259.90 |
| 2026-10 | 3 | Rodrigo Ajú Tzoc | 600,622.84 |
| 2026-11 | 1 | Distribuidora Ceiba | 620,293.61 |
| 2026-11 | 2 | Camila Xocop Fuentes | 337,284.29 |
| 2026-11 | 3 | Constructora Tikal | 317,906.15 |

## 08 acumulado semanal

_Monto aprobado por semana, acumulado y promedio móvil de 3 semanas._ ([consulta](consultas/08_acumulado_semanal.sql))

| semana | desde | monto_q | acumulado_q | promedio_movil_3s | var_pct |
|---|---|---|---|---|---|
| 2026-S35 | 2026-09-01 | 2,818,317.99 | 2,818,317.99 | 2,818,317.99 | — |
| 2026-S36 | 2026-09-07 | 2,644,665.15 | 5,462,983.14 | 2,731,491.57 | -6.2 |
| 2026-S37 | 2026-09-14 | 2,492,712.94 | 7,955,696.08 | 2,651,898.69 | -5.7 |
| 2026-S38 | 2026-09-21 | 3,634,665.05 | 11,590,361.13 | 2,924,014.38 | 45.8 |
| 2026-S39 | 2026-09-28 | 2,954,058.01 | 14,544,419.14 | 3,027,145.33 | -18.7 |
| 2026-S40 | 2026-10-05 | 2,242,201.38 | 16,786,620.52 | 2,943,641.48 | -24.1 |
| 2026-S41 | 2026-10-12 | 3,065,974.77 | 19,852,595.29 | 2,754,078.05 | 36.7 |
| 2026-S42 | 2026-10-19 | 2,835,371.64 | 22,687,966.93 | 2,714,515.93 | -7.5 |
| 2026-S43 | 2026-10-26 | 2,361,143.93 | 25,049,110.86 | 2,754,163.45 | -16.7 |
| 2026-S44 | 2026-11-02 | 2,706,402.77 | 27,755,513.63 | 2,634,306.11 | 14.6 |
| 2026-S45 | 2026-11-09 | 2,040,000.53 | 29,795,514.16 | 2,369,182.41 | -24.6 |

## 09 calidad de datos

_Revisión de calidad: cosas que no deberían pasar o que hay que explicar._ ([consulta](consultas/09_calidad_de_datos.sql))

| regla | casos |
|---|---|
| Transferencias sin agencia | 13 |
| Desde cuentas cerradas | 0 |
| Antes de que se abriera la cuenta | 0 |
| Fuera de horario (antes de 08:00 o desde 18:00) | 0 |
| Montos de cero o negativos | 0 |
| Cuenta de origen que no existe | 0 |
| Clientes sin ninguna transferencia | 11 |

## 10 personas vs empresas

_Personas contra empresas: cuántos clientes, cuánto mandan y su ticket promedio._ ([consulta](consultas/10_personas_vs_empresas.sql))

| tipo_cliente | clientes | transferencias | monto_q | ticket_promedio_q | transferencias_por_cliente |
|---|---|---|---|---|---|
| Empresa | 13 | 86 | 9,432,371.50 | 109,678.74 | 6.6 |
| Persona | 67 | 408 | 39,895,539.43 | 97,783.18 | 6.1 |
