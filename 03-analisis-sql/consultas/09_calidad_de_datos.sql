-- Revisión de calidad: cosas que no deberían pasar o que hay que explicar.
-- Técnicas: UNION ALL de varias reglas, subconsultas, LEFT JOIN.
SELECT 'Transferencias sin agencia' AS regla, COUNT(*) AS casos
FROM transferencias WHERE agencia IS NULL
UNION ALL
SELECT 'Desde cuentas cerradas', COUNT(*)
FROM transferencias t JOIN cuentas cu ON cu.id_cuenta = t.id_cuenta_origen
WHERE cu.estado = 'cerrada'
UNION ALL
SELECT 'Antes de que se abriera la cuenta', COUNT(*)
FROM transferencias t JOIN cuentas cu ON cu.id_cuenta = t.id_cuenta_origen
WHERE t.fecha < cu.fecha_apertura
UNION ALL
SELECT 'Fuera de horario (antes de 08:00 o desde 18:00)', COUNT(*)
FROM transferencias WHERE hora < '08:00' OR hora >= '18:00'
UNION ALL
SELECT 'Montos de cero o negativos', COUNT(*)
FROM transferencias WHERE monto <= 0
UNION ALL
SELECT 'Cuenta de origen que no existe', COUNT(*)
FROM transferencias t LEFT JOIN cuentas cu ON cu.id_cuenta = t.id_cuenta_origen
WHERE cu.id_cuenta IS NULL
UNION ALL
SELECT 'Clientes sin ninguna transferencia', COUNT(*)
FROM clientes c
WHERE NOT EXISTS (
    SELECT 1 FROM cuentas cu JOIN transferencias t ON t.id_cuenta_origen = cu.id_cuenta
    WHERE cu.id_cliente = c.id_cliente
);
