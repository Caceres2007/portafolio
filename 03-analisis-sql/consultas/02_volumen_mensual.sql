-- Volumen por mes: cantidad, monto, ticket promedio y tasa de aprobación.
-- Técnicas: strftime, agregación condicional con CASE.
SELECT
    strftime('%Y-%m', fecha)                                         AS mes,
    COUNT(*)                                                         AS transferencias,
    ROUND(SUM(monto), 2)                                             AS monto_q,
    ROUND(AVG(monto), 2)                                             AS ticket_promedio_q,
    ROUND(100.0 * SUM(CASE WHEN estado = 'aprobada' THEN 1 ELSE 0 END) / COUNT(*), 1) AS pct_aprobadas,
    COUNT(DISTINCT fecha)                                            AS dias_habiles
FROM transferencias
GROUP BY mes
ORDER BY mes;
