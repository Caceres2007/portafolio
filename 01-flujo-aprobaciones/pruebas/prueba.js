// Pruebas del flujo de solicitudes. Uso: node pruebas/prueba.js
// 1) Reglas de Logica.gs  2) Codigo.gs con Sheets/Drive falsos  3) Simulador  4) demo al día.
// Ojo: los servicios de Google aquí son imitaciones en memoria; no prueban Google de verdad.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const raiz = path.join(__dirname, '..');
const leer = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');
let pasaron = 0;
function prueba(nombre, fn) {
  try { fn(); pasaron++; console.log('  ✓ ' + nombre); }
  catch (e) { console.error('  ✗ ' + nombre + '\n    ' + e.message); process.exitCode = 1; }
}

// ---------- 1. Logica.gs ----------
console.log('Logica.gs');
const L = new Function(leer('apps-script/Logica.gs') + '\nreturn Logica;')();
const E = L.ESTADOS;
const ana = { correo: 'ana@example.com', nombre: 'Ana', rol: 'Solicitante', area: 'Mercadeo' };
const rev = { correo: 'rev@example.com', nombre: 'Revisor', rol: 'Revisor' };
const rev2 = { correo: 'rev2@example.com', nombre: 'Revisor 2', rol: 'Revisor' };
const apr = { correo: 'apr@example.com', nombre: 'Aprobador', rol: 'Aprobador' };
const adm = { correo: 'adm@example.com', nombre: 'Admin', rol: 'Admin' };
const base = { tipo: 'Viáticos', descripcion: 'Viaje de dos días a la sede', monto: 1500 };
const nueva = () => L.crearSolicitud(base, ana, 1, '2026-10-01T15:00:00.000Z').solicitud;

prueba('valida tipo, descripción y monto', () => {
  assert.deepStrictEqual(L.validarNueva(base), []);
  assert.strictEqual(L.validarNueva({ tipo: 'Otro', descripcion: 'corta', monto: -1 }).length, 3);
  assert.strictEqual(L.validarNueva({ ...base, monto: 10.555 }).length, 1);
  assert.strictEqual(L.validarNueva({ ...base, monto: 100001 }).length, 1);
});

prueba('flujo completo: ingreso → revisión → aprobación', () => {
  let s = nueva();
  assert.strictEqual(s.id, 'SOL-0001');
  assert.strictEqual(s.estado, E.REVISION);
  s = L.aplicarAccion(s, 'revisar', rev, '', '2026-10-01T18:00:00.000Z').solicitud;
  assert.strictEqual(s.estado, E.APROBACION);
  assert.strictEqual(s.revisor, rev.correo);
  const r = L.aplicarAccion(s, 'aprobar', apr, '', '2026-10-02T15:00:00.000Z');
  assert.strictEqual(r.solicitud.estado, E.APROBADA);
  assert.strictEqual(r.evento.estadoAntes, E.APROBACION);
  assert.strictEqual(r.evento.usuario, apr.correo);
});

prueba('no se salta pasos ni se usa el rol equivocado', () => {
  const s = nueva();
  assert.throws(() => L.aplicarAccion(s, 'aprobar', apr, '', 'x'), /estado/);
  assert.throws(() => L.aplicarAccion(s, 'revisar', ana, '', 'x'), /rol/);
  assert.throws(() => L.aplicarAccion(s, 'inventada', adm, '', 'x'), /desconocida/);
});

prueba('segregación: nadie aprueba lo suyo y quien revisó no aprueba', () => {
  const deAdmin = L.crearSolicitud(base, adm, 2, 'x').solicitud;
  assert.throws(() => L.aplicarAccion(deAdmin, 'revisar', adm, '', 'x'), /propia/);
  const revisada = L.aplicarAccion(nueva(), 'revisar', adm, '', 'x').solicitud;
  assert.throws(() => L.aplicarAccion(revisada, 'aprobar', adm, '', 'x'), /revisó/);
  assert.strictEqual(L.aplicarAccion(revisada, 'aprobar', apr, '', 'x').solicitud.estado, E.APROBADA);
});

prueba('devolver pide motivo; el dueño corrige y vuelve a revisión', () => {
  const s = nueva();
  assert.throws(() => L.aplicarAccion(s, 'devolver', rev, '', 'x'), /motivo/);
  const dev = L.aplicarAccion(s, 'devolver', rev, 'Falta la factura', 'x').solicitud;
  assert.strictEqual(dev.estado, E.DEVUELTA);
  assert.throws(() => L.aplicarAccion(dev, 'reenviar', rev, '', 'x'), /ingresó/);
  const re = L.aplicarAccion(dev, 'reenviar', ana, '', 'x', { monto: 1200 }).solicitud;
  assert.strictEqual(re.estado, E.REVISION);
  assert.strictEqual(re.monto, 1200);
  assert.strictEqual(re.revisor, '');
});

prueba('bandeja según el rol', () => {
  const s1 = nueva();
  const s2 = L.aplicarAccion(L.crearSolicitud(base, ana, 2, 'x').solicitud, 'revisar', rev, '', 'x').solicitud;
  const todas = [s1, s2];
  assert.deepStrictEqual(L.bandeja(todas, rev2).map((s) => s.id), ['SOL-0001']);
  assert.deepStrictEqual(L.bandeja(todas, apr).map((s) => s.id), ['SOL-0002']);
  assert.deepStrictEqual(L.bandeja(todas, rev).map((s) => s.id), ['SOL-0001']); // la que revisó ya no le toca
  assert.deepStrictEqual(L.bandeja(todas, ana), []);
  assert.strictEqual(L.visibles(todas, { ...ana, correo: 'otro@example.com' }).length, 0);
});

prueba('adjuntos: revisa el contenido, no solo la extensión', () => {
  assert.strictEqual(L.validarAdjunto('a.pdf', 100, [0x25, 0x50, 0x44, 0x46]), null);
  assert.strictEqual(L.validarAdjunto('a.jpg', 100, [-1, -40, -1]), null); // bytes con signo, como en Apps Script
  assert.match(L.validarAdjunto('a.pdf', 100, [0x4D, 0x5A]), /no corresponde/);
  assert.match(L.validarAdjunto('a.exe', 100, [0x4D, 0x5A]), /Solo se aceptan/);
  assert.match(L.validarAdjunto('a.png', 6 * 1024 * 1024, [0x89, 0x50, 0x4E, 0x47]), /5 MB/);
});

prueba('reporte por rango de fechas', () => {
  const a = L.aplicarAccion(L.aplicarAccion(L.crearSolicitud(base, ana, 1, '2026-10-01T15:00:00.000Z').solicitud, 'revisar', rev, '', '2026-10-01T17:00:00.000Z').solicitud, 'aprobar', apr, '', '2026-10-02T15:00:00.000Z').solicitud;
  const b = L.aplicarAccion(L.crearSolicitud({ ...base, monto: 500 }, ana, 2, '2026-10-03T15:00:00.000Z').solicitud, 'rechazar', rev, 'No procede', 'x').solicitud;
  const c = L.crearSolicitud({ ...base, tipo: 'Capacitación', monto: 300 }, ana, 3, '2026-10-20T15:00:00.000Z').solicitud;
  const r = L.reporte([a, b, c], '2026-10-01', '2026-10-05');
  assert.strictEqual(r.total, 2);
  assert.strictEqual(r.montoTotal, 2000);
  assert.strictEqual(r.montoAprobado, 1500);
  assert.strictEqual(r.tasaAprobacion, 50);
  assert.strictEqual(r.horasPromedioAprobacion, 24);
  assert.strictEqual(r.porEstado[E.RECHAZADA], 1);
  assert.strictEqual(L.reporte([a, b, c], '2026-10-01', '2026-10-31').porTipo['Capacitación'].monto, 300);
  assert.throws(() => L.reporte([], '2026-10-05', '2026-10-01'), /después/);
});

// ---------- 2. Codigo.gs con servicios de Google falsos ----------
console.log('Codigo.gs (Google simulado en memoria)');
function googleFalso(correoActivo) {
  const hojas = {};
  const hoja = (nombre) => {
    const filas = [];
    return {
      filas,
      appendRow: (f) => filas.push(f.map((x) => (x == null ? '' : String(x)))),
      getLastRow: () => filas.length,
      getMaxRows: () => 1000,
      setFrozenRows() {},
      getDataRange: () => ({ getDisplayValues: () => filas.map((f) => f.slice()) }),
      getRange: (r, c, nr, nc) => ({
        setValues: (v) => { filas[r - 1] = v[0].map((x) => (x == null ? '' : String(x))); },
        setNumberFormat() { return this; }, setFontWeight() { return this; }
      })
    };
  };
  const archivos = [];
  const ctx = {
    correo: correoActivo,
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => hojas[n], insertSheet: (n) => (hojas[n] = hoja(n)) }) },
    Session: { getActiveUser: () => ({ getEmail: () => ctx.correo }) },
    PropertiesService: { getScriptProperties: () => { const p = ctx._props || (ctx._props = {}); return { getProperty: (k) => p[k] || null, setProperty: (k, v) => { p[k] = v; } }; } },
    DriveApp: {
      createFolder: () => ({ getId: () => 'carpeta1' }),
      getFolderById: () => ({ createFile: (blob) => { archivos.push(blob); return { getUrl: () => 'https://drive.example.com/' + archivos.length }; } })
    },
    Utilities: {
      base64Decode: (b) => Array.from(Buffer.from(b, 'base64')).map((x) => (x > 127 ? x - 256 : x)),
      newBlob: (bytes, tipo, nombre) => ({ bytes, tipo, nombre })
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    HtmlService: {}, hojas, archivos
  };
  vm.createContext(ctx);
  vm.runInContext(leer('apps-script/Logica.gs') + '\n' + leer('apps-script/Codigo.gs'), ctx);
  return ctx;
}

prueba('instalar crea hojas y deja a quien instala como Admin', () => {
  const g = googleFalso('admin@example.com');
  g.instalar();
  assert.deepStrictEqual(Object.keys(g.hojas).sort(), ['Bitacora', 'Solicitudes', 'Usuarios']);
  assert.strictEqual(g.hojas.Usuarios.filas[1][2], 'Admin');
  g.instalar(); // correrlo dos veces no duplica
  assert.strictEqual(g.hojas.Usuarios.filas.length, 2);
});

prueba('flujo completo guardando en las hojas y la bitácora', () => {
  const g = googleFalso('admin@example.com');
  g.instalar();
  g.hojas.Usuarios.appendRow(['sol@example.com', 'Sol', 'Solicitante', 'Ventas', 'Sí']);
  g.hojas.Usuarios.appendRow(['rev@example.com', 'Rev', 'Revisor', 'Finanzas', 'Sí']);
  g.hojas.Usuarios.appendRow(['apr@example.com', 'Apr', 'Aprobador', 'Gerencia', 'Sí']);
  g.hojas.Usuarios.appendRow(['baja@example.com', 'Baja', 'Revisor', 'Finanzas', 'No']);
  const pdf = Buffer.from('%PDF-1.4 inventado').toString('base64');

  g.correo = 'sol@example.com';
  const s = g.crear({ tipo: 'Compra de material', descripcion: 'Papel y tóner para el área', monto: '350.50', archivos: [{ nombre: 'cotizacion.pdf', tipo: 'application/pdf', base64: pdf }] });
  assert.strictEqual(s.id, 'SOL-0001');
  assert.strictEqual(g.archivos.length, 1);
  assert.throws(() => g.crear({ ...base, archivos: [{ nombre: 'x.pdf', tipo: 'application/pdf', base64: Buffer.from('MZ').toString('base64') }] }), /no corresponde/);
  assert.throws(() => g.reporte('2026-01-01', '2026-12-31'), /revisores/);

  g.correo = 'rev@example.com';
  assert.strictEqual(g.listar('bandeja').length, 1);
  g.accion('SOL-0001', 'revisar', '', null);
  g.correo = 'apr@example.com';
  assert.strictEqual(g.listar('bandeja')[0].acciones.map((a) => a.accion).join(','), 'aprobar,devolver,rechazar');
  g.accion('SOL-0001', 'aprobar', '', null);

  const fila = g.listar('todas')[0];
  assert.strictEqual(fila.estado, E.APROBADA);
  assert.strictEqual(fila.monto, 350.5);
  assert.strictEqual(fila.adjuntos[0].nombre, 'cotizacion.pdf');
  assert.deepStrictEqual(g.bitacora('SOL-0001').map((e) => e.accion).sort(), ['aprobar', 'crear', 'revisar']);
  const hoy = new Date().toISOString().slice(0, 10);
  assert.strictEqual(g.reporte(hoy, hoy).montoAprobado, 350.5);

  g.correo = 'baja@example.com';
  assert.throws(() => g.sesion(), /inactivo/);
  g.correo = 'nadie@example.com';
  assert.throws(() => g.listar('todas'), /registrado/);
});

// ---------- 3. Simulador (backend de la demo) ----------
console.log('demo/simulador.js');
const Sim = new Function('Logica', leer('demo/simulador.js') + '\nreturn Simulador;')(L);

prueba('genera datos inventados coherentes con las reglas', () => {
  const s = Sim.cambiarUsuario('fernando.orellana@example.com');
  assert.strictEqual(s.demo, true);
  const todas = Sim.listar('todas');
  assert.ok(todas.length >= 30, 'hay ' + todas.length);
  const estados = new Set(todas.map((x) => x.estado));
  [E.REVISION, E.APROBACION, E.APROBADA, E.RECHAZADA, E.DEVUELTA].forEach((e) => assert.ok(estados.has(e), 'falta ' + e));
  todas.filter((x) => x.estado === E.APROBADA).forEach((x) => {
    assert.ok(x.revisor && x.aprobador && x.revisor !== x.aprobador && x.solicitante !== x.aprobador);
  });
  const bit = Sim.bitacora();
  assert.strictEqual(bit.filter((e) => e.accion === 'crear').length, todas.length);
  assert.ok(JSON.stringify(todas).match(/@[a-z.]+/g).every((d) => d === '@example.com'), 'solo correos @example.com');
});

prueba('flujo completo en la demo cambiando de usuario', () => {
  Sim.reiniciar();
  Sim.cambiarUsuario('ana.lopez@example.com');
  const pdf = Buffer.from('%PDF-1.7').toString('base64');
  const s = Sim.crear({ tipo: 'Capacitación', descripcion: 'Curso de análisis de datos', monto: '900', archivos: [{ nombre: 'temario.pdf', base64: pdf }] });
  assert.strictEqual(Sim.listar('mias')[0].id, s.id);
  assert.throws(() => Sim.reporte('2026-10-01', '2026-11-30'), /revisores/);
  Sim.cambiarUsuario('carla.mendez@example.com');
  assert.ok(Sim.listar('bandeja').some((x) => x.id === s.id));
  Sim.accion(s.id, 'devolver', 'Falta el temario firmado', null);
  Sim.cambiarUsuario('ana.lopez@example.com');
  assert.ok(Sim.listar('bandeja').some((x) => x.id === s.id));
  Sim.accion(s.id, 'reenviar', '', { monto: '850' });
  Sim.cambiarUsuario('diego.fuentes@example.com');
  Sim.accion(s.id, 'revisar', '', null);
  Sim.cambiarUsuario('elena.castillo@example.com');
  const fin = Sim.accion(s.id, 'aprobar', '', null);
  assert.strictEqual(fin.estado, E.APROBADA);
  assert.strictEqual(fin.monto, 850);
  assert.strictEqual(Sim.bitacora(s.id).length, 5);
  const r = Sim.reporte('2026-10-01', '2026-12-31');
  assert.ok(r.total > 30 && r.montoAprobado > 0);
});

// ---------- 4. La demo armada está al día ----------
console.log('demo/index.html');
prueba('demo/index.html coincide con lo que arma construir.js', () => {
  const construir = require(path.join(raiz, 'demo/construir.js'));
  assert.strictEqual(fs.readFileSync(path.join(raiz, 'demo/index.html'), 'utf8'), construir(), 'corré: node demo/construir.js');
});

console.log(process.exitCode ? '\nHay pruebas que fallaron.' : '\nPasaron las ' + pasaron + ' pruebas.');
