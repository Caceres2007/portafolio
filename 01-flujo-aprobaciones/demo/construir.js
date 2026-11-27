// Arma demo/index.html: la misma pantalla de Apps Script (Index.html) con la lógica
// (Logica.gs) y el simulador metidos adentro, para abrirla con doble clic.
// Uso: node demo/construir.js
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');

function construir() {
  const pantalla = leer('apps-script/Index.html');
  const marca = '<!-- DEMO:BACKEND -->';
  if (!pantalla.includes(marca)) throw new Error('Index.html no tiene la marca ' + marca);
  const scripts = '<script>\n// Generado por demo/construir.js — no editar a mano.\n' +
    leer('apps-script/Logica.gs') + '\n' + leer('demo/simulador.js') + '\n</script>';
  return pantalla.replace(marca, scripts).replace('<title>Flujo de solicitudes</title>', '<title>Flujo de solicitudes · Demo</title>');
}

if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, 'index.html'), construir());
  console.log('Listo: demo/index.html');
}
module.exports = construir;
