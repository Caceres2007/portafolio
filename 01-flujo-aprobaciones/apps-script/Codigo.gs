/**
 * Codigo.gs — capa de Google: Sheets como base de datos, Drive para adjuntos.
 * Las reglas del negocio viven en Logica.gs; aquí solo se lee, se guarda y se registra.
 *
 * Instalación: crear una hoja de cálculo nueva → Extensiones → Apps Script,
 * pegar Logica.gs, Codigo.gs e Index.html, correr instalar() una vez y
 * publicar como aplicación web.
 */
var HOJAS = { SOLICITUDES: 'Solicitudes', BITACORA: 'Bitacora', USUARIOS: 'Usuarios' };

var COLUMNAS = {
  Solicitudes: ['id', 'fecha', 'solicitante', 'nombre', 'area', 'tipo', 'descripcion', 'monto', 'estado',
    'revisor', 'fechaRevision', 'aprobador', 'fechaAprobacion', 'adjuntos', 'actualizado'],
  Bitacora: ['fecha', 'usuario', 'id', 'accion', 'estadoAntes', 'estadoDespues', 'comentario'],
  Usuarios: ['correo', 'nombre', 'rol', 'area', 'activo']
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Flujo de solicitudes')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Se corre una vez desde el editor: crea las hojas, la carpeta de adjuntos y deja a quien instala como Admin. */
function instalar() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(COLUMNAS).forEach(function (nombre) {
    var hoja = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
    if (hoja.getLastRow() === 0) {
      hoja.appendRow(COLUMNAS[nombre]);
      hoja.setFrozenRows(1);
      // Texto plano: así Sheets no convierte las fechas ISO ni los montos por su cuenta.
      hoja.getRange(1, 1, hoja.getMaxRows(), COLUMNAS[nombre].length).setNumberFormat('@');
      hoja.getRange(1, 1, 1, COLUMNAS[nombre].length).setFontWeight('bold');
    }
  });
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CARPETA_ADJUNTOS')) {
    props.setProperty('CARPETA_ADJUNTOS', DriveApp.createFolder('Flujo de solicitudes - adjuntos').getId());
  }
  var yo = Session.getActiveUser().getEmail();
  var usuarios = leer_(HOJAS.USUARIOS);
  if (!usuarios.some(function (u) { return u.correo === yo; })) {
    libro.getSheetByName(HOJAS.USUARIOS).appendRow([yo, 'Administrador', 'Admin', 'General', 'Sí']);
  }
}

// ---------- API que llama la pantalla (google.script.run) ----------

function sesion() {
  var u = usuarioActual_();
  var nombres = leer_(HOJAS.USUARIOS).map(function (x) { return { correo: x.correo, nombre: x.nombre, rol: x.rol }; });
  return { usuario: u, tipos: Logica.TIPOS, estados: Logica.ESTADOS, verTodas: Logica.puedeVerTodas(u), demo: false, usuarios: nombres };
}

function listar(vista) {
  var u = usuarioActual_();
  var todas = leer_(HOJAS.SOLICITUDES).map(desdeFila_);
  var lista = vista === 'bandeja' ? Logica.bandeja(todas, u)
    : vista === 'mias' ? todas.filter(function (s) { return s.solicitante === u.correo; })
    : Logica.visibles(todas, u);
  return lista.sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; })
    .map(function (s) { s.acciones = Logica.accionesPermitidas(s, u); return s; });
}

function crear(datos) {
  var u = usuarioActual_();
  return conCandado_(function () {
    var hoja = hoja_(HOJAS.SOLICITUDES);
    var numero = Math.max(hoja.getLastRow(), 1);
    var ahora = new Date().toISOString();
    var errores = Logica.validarNueva(datos); // antes de subir archivos a Drive
    if (errores.length) throw new Error(errores.join(' '));
    datos.adjuntos = guardarAdjuntos_(datos.archivos || [], Logica.nuevoId(numero));
    var r = Logica.crearSolicitud(datos, u, numero, ahora);
    hoja.appendRow(aFila_(r.solicitud));
    registrar_(r.evento);
    return r.solicitud;
  });
}

function accion(id, nombreAccion, comentario, cambios) {
  var u = usuarioActual_();
  return conCandado_(function () {
    var hoja = hoja_(HOJAS.SOLICITUDES);
    var filas = leer_(HOJAS.SOLICITUDES);
    var i = filas.findIndex(function (f) { return f.id === id; });
    if (i < 0) throw new Error('No existe la solicitud ' + id + '.');
    var r = Logica.aplicarAccion(desdeFila_(filas[i]), nombreAccion, u, comentario, new Date().toISOString(), cambios);
    hoja.getRange(i + 2, 1, 1, COLUMNAS.Solicitudes.length).setValues([aFila_(r.solicitud)]);
    registrar_(r.evento);
    return r.solicitud;
  });
}

function bitacora(id) {
  var u = usuarioActual_();
  var visibles = Logica.visibles(leer_(HOJAS.SOLICITUDES).map(desdeFila_), u).map(function (s) { return s.id; });
  return leer_(HOJAS.BITACORA)
    .filter(function (e) { return (!id || e.id === id) && visibles.indexOf(e.id) >= 0; })
    .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
}

function reporte(desde, hasta) {
  var u = usuarioActual_();
  if (!Logica.puedeVerTodas(u)) throw new Error('El reporte es para revisores, aprobadores y administradores.');
  return Logica.reporte(leer_(HOJAS.SOLICITUDES).map(desdeFila_), desde, hasta);
}

// ---------- Ayudantes ----------

function usuarioActual_() {
  var correo = Session.getActiveUser().getEmail();
  var u = leer_(HOJAS.USUARIOS).filter(function (x) { return x.correo === correo && x.activo === 'Sí'; })[0];
  if (!u) throw new Error('Tu usuario no está registrado o está inactivo. Pedile acceso al administrador.');
  if (Logica.ROLES.indexOf(u.rol) < 0) throw new Error('Rol desconocido: ' + u.rol);
  return u;
}

function hoja_(nombre) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nombre); }

function leer_(nombre) {
  var valores = hoja_(nombre).getDataRange().getDisplayValues();
  var enc = valores.shift();
  return valores.filter(function (f) { return f[0] !== ''; }).map(function (f) {
    var o = {};
    enc.forEach(function (c, j) { o[c] = f[j]; });
    return o;
  });
}

function desdeFila_(f) {
  var s = Object.assign({}, f);
  s.monto = Number(String(f.monto).replace(/,/g, ''));
  s.adjuntos = f.adjuntos ? JSON.parse(f.adjuntos) : [];
  return s;
}

function aFila_(s) {
  return COLUMNAS.Solicitudes.map(function (c) { return c === 'adjuntos' ? JSON.stringify(s.adjuntos || []) : s[c]; });
}

function registrar_(e) {
  hoja_(HOJAS.BITACORA).appendRow(COLUMNAS.Bitacora.map(function (c) { return e[c]; }));
}

function guardarAdjuntos_(archivos, id) {
  if (archivos.length > 3) throw new Error('Máximo 3 adjuntos por solicitud.');
  var carpeta = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('CARPETA_ADJUNTOS'));
  return archivos.map(function (a) {
    var bytes = Utilities.base64Decode(a.base64);
    var error = Logica.validarAdjunto(a.nombre, bytes.length, bytes.slice(0, 8));
    if (error) throw new Error(error);
    var archivo = carpeta.createFile(Utilities.newBlob(bytes, a.tipo, id + ' - ' + a.nombre));
    return { nombre: a.nombre, tamano: bytes.length, url: archivo.getUrl() };
  });
}

function conCandado_(fn) {
  var candado = LockService.getScriptLock();
  candado.waitLock(20000);
  try { return fn(); } finally { candado.releaseLock(); }
}
