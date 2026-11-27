-- Monto aprobado por semana, acumulado y promedio móvil de 3 semanas.
-- Técnicas: CTE, SUM() OVER (ORDER BY ...), AVG() OVER (ROWS BETWEEN ...), LAG().
WITH semanal AS (
    SELECT
        strftime('%Y-S%W', fecha) AS semana,
        MIN(fecha)                AS desde,
        SUM(monto)                AS monto
    FROM transferencias
    WHERE estado = 'aprobada'
    GROUP BY semana
)
SELECT
    semana,
    desde,
    ROUND(monto, 2)                                                            AS monto_q,
    ROUND(SUM(monto) OVER (ORDER BY semana), 2)                                AS acumulado_q,
    ROUND(AVG(monto) OVER (ORDER BY semana ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2) AS promedio_movil_3s,
    ROUND(100.0 * (monto - LAG(monto) OVER (ORDER BY semana)) / LAG(monto) OVER (ORDER BY semana), 1) AS var_pct
FROM semanal
ORDER BY semana;
