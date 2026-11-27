/**
 * Logica.gs — reglas del flujo de solicitudes.
 *
 * JavaScript puro: no usa ningún servicio de Google, así que el mismo archivo
 * corre en Apps Script, en el navegador (demo) y en Node (pruebas).
 *
 * Flujo:  Ingreso → Revisión → Aprobación
 *
 *   Pendiente de revisión ──revisar──▶ Pendiente de aprobación ──aprobar──▶ Aprobada
 *          │  ▲                               │
 *          │  └────reenviar── Devuelta ◀──devolver┘   (también desde revisión)
 *          └──rechazar / cancelar──▶ Rechazada / Cancelada
 */
var Logica = (function () {
  var ROLES = ['Solicitante', 'Revisor', 'Aprobador', 'Admin'];

  var ESTADOS = {
    REVISION: 'Pendiente de revisión',
    APROBACION: 'Pendiente de aprobación',
    APROBADA: 'Aprobada',
    RECHAZADA: 'Rechazada',
    DEVUELTA: 'Devuelta',
    CANCELADA: 'Cancelada'
  };

  var TIPOS = ['Compra de material', 'Reembolso de gastos', 'Viáticos', 'Capacitación', 'Equipo de cómputo'];

  // Quién puede hacer cada acción, desde qué estado y a cuál lleva.
  var ACCIONES = {
    revisar:  { etiqueta: 'Marcar como revisada', desde: [ESTADOS.REVISION], hacia: ESTADOS.APROBACION, roles: ['Revisor', 'Admin'], comentario: false },
    aprobar:  { etiqueta: 'Aprobar', desde: [ESTADOS.APROBACION], hacia: ESTADOS.APROBADA, roles: ['Aprobador', 'Admin'], comentario: false },
    devolver: { etiqueta: 'Devolver para corregir', desde: [ESTADOS.REVISION, ESTADOS.APROBACION], hacia: ESTADOS.DEVUELTA, roles: ['Revisor', 'Aprobador', 'Admin'], comentario: true },
    rechazar: { etiqueta: 'Rechazar', desde: [ESTADOS.REVISION, ESTADOS.APROBACION], hacia: ESTADOS.RECHAZADA, roles: ['Revisor', 'Aprobador', 'Admin'], comentario: true },
    reenviar: { etiqueta: 'Corregir y reenviar', desde: [ESTADOS.DEVUELTA], hacia: ESTADOS.REVISION, roles: ['dueño'], comentario: false },
    cancelar: { etiqueta: 'Cancelar solicitud', desde: [ESTADOS.REVISION, ESTADOS.DEVUELTA], hacia: ESTADOS.CANCELADA, roles: ['dueño'], comentario: false }
  };

  var MONTO_MAXIMO = 100000;
  var ADJUNTO_MAX_BYTES = 5 * 1024 * 1024;
  var ADJUNTOS_MAX = 3;

  // Firmas de archivo: se revisa el contenido, no solo la extensión.
  var FIRMAS = [
    { ext: ['pdf'], tipo: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46] },
    { ext: ['png'], tipo: 'image/png', bytes: [0x89, 0x50, 0x4E, 0x47] },
    { ext: ['jpg', 'jpeg'], tipo: 'image/jpeg', bytes: [0xFF, 0xD8, 0xFF] }
  ];

  function texto(v) { return v == null ? '' : String(v).trim(); }

  function validarNueva(datos) {
    var errores = [];
    if (TIPOS.indexOf(texto(datos.tipo)) < 0) errores.push('Elegí un tipo de solicitud.');
    if (texto(datos.descripcion).length < 10) errores.push('La descripción necesita al menos 10 caracteres.');
    if (texto(datos.descripcion).length > 500) errores.push('La descripción no puede pasar de 500 caracteres.');
    var monto = Number(datos.monto);
    if (!isFinite(monto) || monto <= 0) errores.push('El monto tiene que ser mayor que cero.');
    else if (monto > MONTO_MAXIMO) errores.push('El monto no puede pasar de Q' + MONTO_MAXIMO.toLocaleString('en-US') + '.');
    else if (Math.abs(monto * 100 - Math.round(monto * 100)) > 1e-6) errores.push('El monto lleva como máximo dos decimales.');
    return errores;
  }

  function validarAdjunto(nombre, tamano, primerosBytes) {
    var ext = texto(nombre).split('.').pop().toLowerCase();
    if (!tamano) return 'El archivo "' + nombre + '" está vacío.';
    if (tamano > ADJUNTO_MAX_BYTES) return 'El archivo "' + nombre + '" pasa de 5 MB.';
    for (var i = 0; i < FIRMAS.length; i++) {
      var f = FIRMAS[i];
      if (f.ext.indexOf(ext) < 0) continue;
      var coincide = f.bytes.every(function (b, j) { return ((primerosBytes[j] || 0) & 0xFF) === b; });
      return coincide ? null : 'El contenido de "' + nombre + '" no corresponde a un ' + ext.toUpperCase() + ' real.';
    }
    return 'Solo se aceptan PDF, PNG o JPG ("' + nombre + '").';
  }

  function nuevoId(numero) { return 'SOL-' + ('0000' + numero).slice(-4); }

  function evento(fecha, usuario, id, accion, antes, despues, comentario) {
    return { fecha: fecha, usuario: usuario, id: id, accion: accion, estadoAntes: antes || '', estadoDespues: despues || '', comentario: comentario || '' };
  }

  function crearSolicitud(datos, usuario, numero, ahora) {
    var errores = validarNueva(datos);
    if (errores.length) throw new Error(errores.join(' '));
    var id = nuevoId(numero);
    var solicitud = {
      id: id, fecha: ahora, solicitante: usuario.correo, nombre: usuario.nombre, area: usuario.area || '',
      tipo: texto(datos.tipo), descripcion: texto(datos.descripcion), monto: Math.round(Number(datos.monto) * 100) / 100,
      estado: ESTADOS.REVISION, revisor: '', fechaRevision: '', aprobador: '', fechaAprobacion: '',
      adjuntos: datos.adjuntos || [], actualizado: ahora
    };
    return { solicitud: solicitud, evento: evento(ahora, usuario.correo, id, 'crear', '', ESTADOS.REVISION, '') };
  }

  // Devuelve null si se puede, o el motivo si no.
  function motivoNoPermitido(solicitud, accion, usuario) {
    var regla = ACCIONES[accion];
    if (!regla) return 'Acción desconocida.';
    if (regla.desde.indexOf(solicitud.estado) < 0) return 'No se puede "' + regla.etiqueta.toLowerCase() + '" una solicitud en estado ' + solicitud.estado + '.';
    var esDueno = solicitud.solicitante === usuario.correo;
    if (regla.roles[0] === 'dueño') return esDueno ? null : 'Solo quien la ingresó puede hacer esto.';
    if (regla.roles.indexOf(usuario.rol) < 0) return 'Tu rol (' + usuario.rol + ') no puede hacer esto.';
    // Cada fase es de su rol: el revisor no toca lo que ya está en aprobación ni el aprobador lo que sigue en revisión.
    if (usuario.rol === 'Revisor' && solicitud.estado === ESTADOS.APROBACION) return 'Ya pasó revisión; ahora le toca al aprobador.';
    if (usuario.rol === 'Aprobador' && solicitud.estado === ESTADOS.REVISION) return 'Todavía está en revisión.';
    // Segregación de funciones: nadie revisa ni aprueba lo suyo, y quien revisó no aprueba.
    if (esDueno) return 'No podés revisar ni aprobar tu propia solicitud.';
    if (accion === 'aprobar' && solicitud.revisor === usuario.correo) return 'Quien revisó no puede aprobar la misma solicitud.';
    return null;
  }

  function accionesPermitidas(solicitud, usuario) {
    return Object.keys(ACCIONES).filter(function (a) { return motivoNoPermitido(solicitud, a, usuario) === null; })
      .map(function (a) { return { accion: a, etiqueta: ACCIONES[a].etiqueta, comentario: ACCIONES[a].comentario }; });
  }

  function aplicarAccion(solicitud, accion, usuario, comentario, ahora, cambios) {
    var motivo = motivoNoPermitido(solicitud, accion, usuario);
    if (motivo) throw new Error(motivo);
    var regla = ACCIONES[accion];
    comentario = texto(comentario);
    if (regla.comentario && comentario.length < 5) throw new Error('Escribí el motivo (al menos 5 caracteres).');
    var s = JSON.parse(JSON.stringify(solicitud));
    if (accion === 'reenviar' && cambios) {
      var corregida = { tipo: cambios.tipo || s.tipo, descripcion: cambios.descripcion || s.descripcion, monto: cambios.monto != null && cambios.monto !== '' ? cambios.monto : s.monto };
      var errores = validarNueva(corregida);
      if (errores.length) throw new Error(errores.join(' '));
      s.tipo = texto(corregida.tipo); s.descripcion = texto(corregida.descripcion); s.monto = Math.round(Number(corregida.monto) * 100) / 100;
      s.revisor = ''; s.fechaRevision = ''; s.aprobador = ''; s.fechaAprobacion = '';
    }
    if (accion === 'revisar') { s.revisor = usuario.correo; s.fechaRevision = ahora; }
    if (accion === 'aprobar') { s.aprobador = usuario.correo; s.fechaAprobacion = ahora; }
    var antes = s.estado;
    s.estado = regla.hacia;
    s.actualizado = ahora;
    return { solicitud: s, evento: evento(ahora, usuario.correo, s.id, accion, antes, s.estado, comentario) };
  }

  function puedeVerTodas(usuario) { return usuario.rol !== 'Solicitante'; }

  function bandeja(solicitudes, usuario) {
    return solicitudes.filter(function (s) {
      if (s.solicitante === usuario.correo) return s.estado === ESTADOS.DEVUELTA;
      return accionesPermitidas(s, usuario).length > 0;
    });
  }

  function visibles(solicitudes, usuario) {
    if (puedeVerTodas(usuario)) return solicitudes.slice();
    return solicitudes.filter(function (s) { return s.solicitante === usuario.correo; });
  }

  function dia(fechaIso) { return texto(fechaIso).slice(0, 10); }

  function horasEntre(a, b) { return (new Date(b).getTime() - new Date(a).getTime()) / 36e5; }

  /** Reporte de las solicitudes ingresadas entre dos fechas (AAAA-MM-DD, ambas incluidas). */
  function reporte(solicitudes, desde, hasta) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) throw new Error('Las fechas van en formato AAAA-MM-DD.');
    if (desde > hasta) throw new Error('La fecha inicial es después de la final.');
    var enRango = solicitudes.filter(function (s) { var d = dia(s.fecha); return d >= desde && d <= hasta; });
    var r = { desde: desde, hasta: hasta, total: enRango.length, montoTotal: 0, montoAprobado: 0, porEstado: {}, porTipo: {}, porArea: {}, porDia: {}, porRevisor: {}, horasPromedioAprobacion: null, tasaAprobacion: null };
    Object.keys(ESTADOS).forEach(function (k) { r.porEstado[ESTADOS[k]] = 0; });
    var horas = [], resueltas = 0, aprobadas = 0;
    enRango.forEach(function (s) {
      r.montoTotal += s.monto;
      r.porEstado[s.estado] = (r.porEstado[s.estado] || 0) + 1;
      var t = r.porTipo[s.tipo] || (r.porTipo[s.tipo] = { cantidad: 0, monto: 0 });
      t.cantidad++; t.monto += s.monto;
      r.porArea[s.area || 'Sin área'] = (r.porArea[s.area || 'Sin área'] || 0) + 1;
      r.porDia[dia(s.fecha)] = (r.porDia[dia(s.fecha)] || 0) + 1;
      if (s.revisor) r.porRevisor[s.revisor] = (r.porRevisor[s.revisor] || 0) + 1;
      if (s.estado === ESTADOS.APROBADA) { aprobadas++; r.montoAprobado += s.monto; horas.push(horasEntre(s.fecha, s.fechaAprobacion)); }
      if (s.estado === ESTADOS.APROBADA || s.estado === ESTADOS.RECHAZADA) resueltas++;
    });
    r.montoTotal = Math.round(r.montoTotal * 100) / 100;
    r.montoAprobado = Math.round(r.montoAprobado * 100) / 100;
    Object.keys(r.porTipo).forEach(function (k) { r.porTipo[k].monto = Math.round(r.porTipo[k].monto * 100) / 100; });
    if (horas.length) r.horasPromedioAprobacion = Math.round(horas.reduce(function (a, b) { return a + b; }, 0) / horas.length * 10) / 10;
    if (resueltas) r.tasaAprobacion = Math.round(aprobadas / resueltas * 1000) / 10;
    return r;
  }

  return {
    ROLES: ROLES, ESTADOS: ESTADOS, TIPOS: TIPOS, ACCIONES: ACCIONES,
    validarNueva: validarNueva, validarAdjunto: validarAdjunto, crearSolicitud: crearSolicitud,
    motivoNoPermitido: motivoNoPermitido, accionesPermitidas: accionesPermitidas, aplicarAccion: aplicarAccion,
    bandeja: bandeja, visibles: visibles, puedeVerTodas: puedeVerTodas, reporte: reporte, nuevoId: nuevoId
  };
})();

if (typeof module !== 'undefined') module.exports = Logica;
