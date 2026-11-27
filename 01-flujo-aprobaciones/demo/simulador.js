/**
 * simulador.js — reemplaza a Codigo.gs en la demo del navegador.
 * Misma API (sesion, listar, crear, accion, bitacora, reporte) pero con los datos
 * en memoria. Todos los datos son inventados y se generan con semilla fija.
 */
var Simulador = (function () {
  var E = Logica.ESTADOS;

  var USUARIOS = [
    { correo: 'ana.lopez@example.com', nombre: 'Ana López', rol: 'Solicitante', area: 'Mercadeo', activo: 'Sí' },
    { correo: 'bruno.ramirez@example.com', nombre: 'Bruno Ramírez', rol: 'Solicitante', area: 'Operaciones', activo: 'Sí' },
    { correo: 'gaby.monterroso@example.com', nombre: 'Gaby Monterroso', rol: 'Solicitante', area: 'Finanzas', activo: 'Sí' },
    { correo: 'carla.mendez@example.com', nombre: 'Carla Méndez', rol: 'Revisor', area: 'Finanzas', activo: 'Sí' },
    { correo: 'diego.fuentes@example.com', nombre: 'Diego Fuentes', rol: 'Revisor', area: 'Operaciones', activo: 'Sí' },
    { correo: 'elena.castillo@example.com', nombre: 'Elena Castillo', rol: 'Aprobador', area: 'Gerencia', activo: 'Sí' },
    { correo: 'fernando.orellana@example.com', nombre: 'Fernando Orellana', rol: 'Admin', area: 'Tecnología', activo: 'Sí' }
  ];

  var DESCRIPCIONES = {
    'Compra de material': ['Resmas de papel y tóner para la impresora del área', 'Material para la feria de empleo de la universidad', 'Rótulos y banners para el evento de fin de año'],
    'Reembolso de gastos': ['Taxi a reunión con proveedor el martes', 'Almuerzo de trabajo con el equipo de proyecto', 'Parqueo durante la capacitación externa'],
    'Viáticos': ['Visita a la sede de Quetzaltenango por dos días', 'Viaje a Cobán para inventario de bodega', 'Gira de seguimiento a puntos de venta en Escuintla'],
    'Capacitación': ['Curso en línea de Excel avanzado', 'Taller de servicio al cliente para 5 personas', 'Certificación en gestión de proyectos'],
    'Equipo de cómputo': ['Monitor adicional para análisis de datos', 'Teclado y mouse de reemplazo', 'Disco externo para respaldos del área']
  };
  var RANGO_MONTO = { 'Compra de material': [150, 4500], 'Reembolso de gastos': [40, 900], 'Viáticos': [600, 6500], 'Capacitación': [500, 12000], 'Equipo de cómputo': [300, 9000] };

  var estado;

  // Generador pseudoaleatorio con semilla (mulberry32): la demo siempre arranca igual.
  function azar(semilla) {
    return function () {
      semilla |= 0; semilla = semilla + 0x6D2B79F5 | 0;
      var t = Math.imul(semilla ^ semilla >>> 15, 1 | semilla);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function sumarHoras(iso, horas) { return new Date(new Date(iso).getTime() + horas * 36e5).toISOString(); }

  function generar() {
    var r = azar(2026);
    var uno = function (lista) { return lista[Math.floor(r() * lista.length)]; };
    var solicitantes = USUARIOS.filter(function (u) { return u.rol === 'Solicitante'; });
    var revisores = USUARIOS.filter(function (u) { return u.rol === 'Revisor'; });
    var aprobadores = USUARIOS.filter(function (u) { return u.rol === 'Aprobador' || u.rol === 'Admin'; });
    var solicitudes = [], bitacora = [];
    var fin = new Date('2026-11-26T12:00:00Z');
    var guardar = function (res) { bitacora.push(res.evento); return res.solicitud; };

    for (var d = new Date('2026-10-01T14:00:00Z'); d <= fin; d = new Date(d.getTime() + 864e5)) {
      if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
      var cuantas = r() < 0.35 ? 0 : (r() < 0.75 ? 1 : 2);
      for (var k = 0; k < cuantas; k++) {
        var quien = uno(solicitantes), tipo = uno(Logica.TIPOS), rango = RANGO_MONTO[tipo];
        var monto = Math.round((rango[0] + r() * (rango[1] - rango[0])) * 100) / 100;
        var t = sumarHoras(d.toISOString(), Math.floor(r() * 8));
        var adjuntos = r() < 0.7 ? [{ nombre: tipo === 'Reembolso de gastos' ? 'factura.pdf' : 'cotizacion.pdf', tamano: 40000 + Math.floor(r() * 200000), url: '' }] : [];
        var s = guardar(Logica.crearSolicitud({ tipo: tipo, descripcion: uno(DESCRIPCIONES[tipo]), monto: monto, adjuntos: adjuntos }, quien, solicitudes.length + 1, t));
        var edad = (fin - new Date(t)) / 36e5;

        // Avanza por el flujo: lo viejo ya terminó y lo de las últimas dos semanas sigue pendiente.
        var revisor = uno(revisores), aprobador = uno(aprobadores), dado = r();
        if (r() < (edad > 336 ? 1 : 0.6)) {
          t = sumarHoras(t, 2 + r() * 20);
          if (dado < 0.08) s = guardar(Logica.aplicarAccion(s, 'rechazar', revisor, 'No corresponde al presupuesto del área', t));
          else if (dado < 0.2) {
            s = guardar(Logica.aplicarAccion(s, 'devolver', revisor, 'Falta adjuntar la factura o cotización', t));
            if (edad > 400) {
              t = sumarHoras(t, 5 + r() * 20);
              s = guardar(Logica.aplicarAccion(s, 'reenviar', quien, '', t, { monto: Math.round(s.monto * 0.95 * 100) / 100 }));
              t = sumarHoras(t, 2 + r() * 10);
              s = guardar(Logica.aplicarAccion(s, 'revisar', revisor, '', t));
            }
          } else s = guardar(Logica.aplicarAccion(s, 'revisar', revisor, '', t));

          if (s.estado === E.APROBACION && r() < (edad > 336 ? 1 : 0.3)) {
            t = sumarHoras(t, 3 + r() * 40);
            s = guardar(r() < 0.1
              ? Logica.aplicarAccion(s, 'rechazar', aprobador, 'Se pospone para el próximo trimestre', t)
              : Logica.aplicarAccion(s, 'aprobar', aprobador, '', t));
          }
        }
        solicitudes.push(s);
      }
    }
    return { usuarios: USUARIOS, solicitudes: solicitudes, bitacora: bitacora, usuario: USUARIOS[3] };
  }

  function reiniciar() { estado = generar(); }
  reiniciar();

  function ahora() { return new Date().toISOString(); }
  function copia(x) { return JSON.parse(JSON.stringify(x)); }
  function base64ABytes(b64) { var s = atob(b64.slice(0, 16)); return Array.prototype.map.call(s, function (c) { return c.charCodeAt(0); }); }

  var api = {
    sesion: function () {
      return { usuario: estado.usuario, tipos: Logica.TIPOS, estados: Logica.ESTADOS, verTodas: Logica.puedeVerTodas(estado.usuario), demo: true, usuarios: estado.usuarios };
    },
    cambiarUsuario: function (correo) {
      var u = estado.usuarios.filter(function (x) { return x.correo === correo; })[0];
      if (!u) throw new Error('Usuario desconocido.');
      estado.usuario = u;
      return api.sesion();
    },
    reiniciar: function () { var correo = estado.usuario.correo; reiniciar(); return api.cambiarUsuario(correo); },
    listar: function (vista) {
      var u = estado.usuario, todas = copia(estado.solicitudes);
      var lista = vista === 'bandeja' ? Logica.bandeja(todas, u)
        : vista === 'mias' ? todas.filter(function (s) { return s.solicitante === u.correo; })
        : Logica.visibles(todas, u);
      return lista.sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; })
        .map(function (s) { s.acciones = Logica.accionesPermitidas(s, u); return s; });
    },
    crear: function (datos) {
      var errores = Logica.validarNueva(datos);
      if (errores.length) throw new Error(errores.join(' '));
      var archivos = datos.archivos || [];
      if (archivos.length > 3) throw new Error('Máximo 3 adjuntos por solicitud.');
      datos.adjuntos = archivos.map(function (a) {
        var tamano = Math.floor(a.base64.length * 3 / 4) - (a.base64.match(/=*$/)[0].length);
        var error = Logica.validarAdjunto(a.nombre, tamano, base64ABytes(a.base64));
        if (error) throw new Error(error);
        return { nombre: a.nombre, tamano: tamano, url: a.urlLocal || '' };
      });
      var r = Logica.crearSolicitud(datos, estado.usuario, estado.solicitudes.length + 1, ahora());
      estado.solicitudes.push(r.solicitud);
      estado.bitacora.push(r.evento);
      return copia(r.solicitud);
    },
    accion: function (id, nombreAccion, comentario, cambios) {
      var i = estado.solicitudes.findIndex(function (s) { return s.id === id; });
      if (i < 0) throw new Error('No existe la solicitud ' + id + '.');
      var r = Logica.aplicarAccion(estado.solicitudes[i], nombreAccion, estado.usuario, comentario, ahora(), cambios);
      estado.solicitudes[i] = r.solicitud;
      estado.bitacora.push(r.evento);
      return copia(r.solicitud);
    },
    bitacora: function (id) {
      var visibles = Logica.visibles(estado.solicitudes, estado.usuario).map(function (s) { return s.id; });
      return copia(estado.bitacora.filter(function (e) { return (!id || e.id === id) && visibles.indexOf(e.id) >= 0; }))
        .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
    },
    reporte: function (desde, hasta) {
      if (!Logica.puedeVerTodas(estado.usuario)) throw new Error('El reporte es para revisores, aprobadores y administradores.');
      return Logica.reporte(estado.solicitudes, desde, hasta);
    }
  };
  return api;
})();

if (typeof module !== 'undefined') module.exports = Simulador;
