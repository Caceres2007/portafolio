-- ¿Cuántas transferencias hay en cada estado y qué parte del total representan?
-- Técnicas: GROUP BY, función de ventana SUM() OVER () para el porcentaje.
SELECT
    estado,
    COUNT(*)                                              AS cantidad,
    ROUND(SUM(monto), 2)                                  AS monto_q,
    ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1)    AS pct_cantidad,
    ROUND(100.0 * SUM(monto) / SUM(SUM(monto)) OVER (), 1) AS pct_monto
FROM transferencias
GROUP BY estado
ORDER BY cantidad DESC;
