-- Personas contra empresas: cuántos clientes, cuánto mandan y su ticket promedio.
-- Técnicas: subconsulta en FROM, LEFT JOIN para no perder clientes sin movimiento.
SELECT
    tipo_cliente,
    COUNT(*)                                  AS clientes,
    SUM(n)                                    AS transferencias,
    ROUND(SUM(total), 2)                      AS monto_q,
    ROUND(SUM(total) / NULLIF(SUM(n), 0), 2)  AS ticket_promedio_q,
    ROUND(AVG(n), 1)                          AS transferencias_por_cliente
FROM (
    SELECT c.id_cliente, c.tipo_cliente, COUNT(t.id_transferencia) AS n, COALESCE(SUM(t.monto), 0) AS total
    FROM clientes c
    LEFT JOIN cuentas cu       ON cu.id_cliente = c.id_cliente
    LEFT JOIN transferencias t ON t.id_cuenta_origen = cu.id_cuenta
    GROUP BY c.id_cliente
) AS por_cliente
GROUP BY tipo_cliente;
