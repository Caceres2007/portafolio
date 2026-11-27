-- Tasa de problemas (rechazadas + devueltas) por agencia, solo agencias con 20 o más.
-- Técnicas: COALESCE para los NULL, agregación condicional, HAVING.
SELECT
    COALESCE(agencia, '(sin agencia)')                                         AS agencia,
    COUNT(*)                                                                   AS transferencias,
    SUM(CASE WHEN estado IN ('rechazada', 'devuelta') THEN 1 ELSE 0 END)       AS con_problema,
    ROUND(100.0 * SUM(CASE WHEN estado IN ('rechazada', 'devuelta') THEN 1 ELSE 0 END) / COUNT(*), 1) AS pct_problema
FROM transferencias
GROUP BY COALESCE(agencia, '(sin agencia)')
HAVING COUNT(*) >= 20
ORDER BY pct_problema DESC;
