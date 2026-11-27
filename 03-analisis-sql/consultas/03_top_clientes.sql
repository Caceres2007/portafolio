-- Los 10 clientes con más monto aprobado enviado, con su tipo y departamento.
-- Técnicas: JOIN de tres tablas, GROUP BY, ORDER BY + LIMIT.
SELECT
    c.nombre,
    c.tipo_cliente,
    c.departamento,
    COUNT(*)                 AS transferencias,
    ROUND(SUM(t.monto), 2)   AS monto_aprobado_q
FROM transferencias t
JOIN cuentas  cu ON cu.id_cuenta  = t.id_cuenta_origen
JOIN clientes c  ON c.id_cliente  = cu.id_cliente
WHERE t.estado = 'aprobada'
GROUP BY c.id_cliente
ORDER BY monto_aprobado_q DESC
LIMIT 10;
