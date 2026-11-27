// Corre la versión web (demo/conciliador.js) y escribe el resultado en JSON.
// Lo usa test_conciliador.py para comprobar que Python y JavaScript dan lo mismo.
// Uso: node pruebas/correr_js.js <pedidos.xlsx|csv> <liquidacion.txt>
const fs = require('fs');
const path = require('path');
const C = require(path.join(__dirname, '..', 'demo', 'conciliador.js'));

(async () => {
  const [tienda, reporte] = process.argv.slice(2);
  const pedidos = await C.leerTabla(tienda, new Uint8Array(fs.readFileSync(tienda)));
  const { detalles, control } = C.leerReporte(new Uint8Array(fs.readFileSync(reporte)));
  console.log(JSON.stringify(C.conciliar(pedidos, detalles, control)));
})().catch((e) => { console.error(e.message); process.exit(1); });
