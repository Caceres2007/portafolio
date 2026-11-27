-- Carga de trabajo por hora del día, por tipo de transferencia.
-- Técnicas: substr sobre texto, pivote con CASE.
SELECT
    substr(hora, 1, 2) || ':00'                                  AS hora,
    COUNT(*)                                                     AS total,
    SUM(CASE WHEN tipo = 'Inmediata' THEN 1 ELSE 0 END)          AS inmediatas,
    SUM(CASE WHEN tipo = 'Diferida'  THEN 1 ELSE 0 END)          AS diferidas,
    ROUND(SUM(monto), 2)                                         AS monto_q
FROM transferencias
GROUP BY substr(hora, 1, 2)
ORDER BY hora;
