-- Los 3 clientes con más monto aprobado en cada mes.
-- Técnicas: CTE (WITH), ROW_NUMBER() OVER (PARTITION BY ...).
WITH por_mes AS (
    SELECT
        strftime('%Y-%m', t.fecha) AS mes,
        c.nombre,
        SUM(t.monto)               AS monto
    FROM transferencias t
    JOIN cuentas  cu ON cu.id_cuenta = t.id_cuenta_origen
    JOIN clientes c  ON c.id_cliente = cu.id_cliente
    WHERE t.estado = 'aprobada'
    GROUP BY mes, c.id_cliente
),
ordenado AS (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY mes ORDER BY monto DESC) AS puesto
    FROM por_mes
)
SELECT mes, puesto, nombre, ROUND(monto, 2) AS monto_q
FROM ordenado
WHERE puesto <= 3
ORDER BY mes, puesto;
