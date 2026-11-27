-- ¿A qué bancos (ficticios) se envía más? Participación y ranking por monto.
-- Técnicas: JOIN, RANK() OVER, porcentaje con ventana.
SELECT
    RANK() OVER (ORDER BY SUM(t.monto) DESC)                  AS lugar,
    b.sigla,
    b.nombre,
    COUNT(*)                                                  AS transferencias,
    ROUND(SUM(t.monto), 2)                                    AS monto_q,
    ROUND(100.0 * SUM(t.monto) / SUM(SUM(t.monto)) OVER (), 1) AS pct_monto
FROM transferencias t
JOIN bancos b ON b.id_banco = t.id_banco_destino
GROUP BY b.id_banco
ORDER BY lugar;
