/**
 * conciliador.js — la misma conciliación de conciliador.py, en JavaScript,
 * para correrla en el navegador sin subir los archivos a ningún lado.
 * Los montos se manejan en centavos (enteros) para que la suma sea exacta.
 * Corre en el navegador y en Node (pruebas).
 */
var Conciliador = (function () {
  var LAYOUT = [['guia', 1, 10], ['pedido', 13, 24], ['fecha', 27, 36], ['monto', 39, 52], ['comision', 55, 64], ['estado', 67, 78]];
  var LINEA_DETALLE = /^\d{10}  PED-\d{6}/;
  var LINEA_TOTAL = /^TOTAL GENERAL\s+(\d+)\s+([\d,]+\.\d{2}-?)\s+([\d,]+\.\d{2}-?)/;

  function centavos(texto) {
    var t = String(texto == null ? '' : texto).replace(/[,Q\s]/g, '');
    if (!t) return 0;
    var negativo = /^-|-$/.test(t);
    var valor = Math.round(parseFloat(t.replace(/-/g, '')) * 100);
    if (isNaN(valor)) throw new Error('Monto que no entiendo: ' + texto);
    return negativo ? -valor : valor;
  }

  function fecha(valor) {
    var t = String(valor).trim(), m;
    if (/^\d+(\.\d+)?$/.test(t)) { // número de serie de Excel
      var d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 864e5);
      return d.toISOString().slice(0, 10);
    }
    if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return t;
    if ((m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/))) return m[3] + '-' + m[2] + '-' + m[1];
    throw new Error('Fecha que no entiendo: ' + valor);
  }

  function comisionEsperada(monto, porcentaje, minima) {
    if (monto <= 0) return 0;
    var base = Math.round(porcentaje * 100); // 3.5 % -> 350 (centésimas de punto)
    return Math.max(Math.floor((monto * base + 5000) / 10000), minima);
  }

  // ---------- Lectura ----------
  function decodificar(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
  }

  function parsearCsv(texto) {
    texto = texto.replace(/^﻿/, '');
    var primera = texto.split(/\r?\n/)[0];
    var sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ';' : ',';
    var filas = [], fila = [], campo = '', comillas = false;
    for (var i = 0; i < texto.length; i++) {
      var c = texto[i];
      if (comillas) {
        if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (c === '"') comillas = false;
        else campo += c;
      } else if (c === '"') comillas = true;
      else if (c === sep) { fila.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texto[i + 1] === '\n') i++;
        fila.push(campo); filas.push(fila); fila = []; campo = '';
      } else campo += c;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas;
  }

  function desescapar(x) {
    return x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }

  // Un .xlsx es un zip: se lee el directorio central y se descomprime cada parte con DecompressionStream.
  function leerZip(bytes) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), fin = -1;
    for (var i = bytes.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) throw new Error('El archivo no es un .xlsx válido.');
    var n = dv.getUint16(fin + 10, true), p = dv.getUint32(fin + 16, true), partes = {};
    for (var k = 0; k < n; k++) {
      var metodo = dv.getUint16(p + 10, true), comprimido = dv.getUint32(p + 20, true);
      var largoNombre = dv.getUint16(p + 28, true), extra = dv.getUint16(p + 30, true), comentario = dv.getUint16(p + 32, true);
      var local = dv.getUint32(p + 42, true);
      var nombre = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + largoNombre));
      var inicio = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      partes[nombre] = { metodo: metodo, datos: bytes.subarray(inicio, inicio + comprimido) };
      p += 46 + largoNombre + extra + comentario;
    }
    return partes;
  }

  function descomprimir(parte) {
    if (parte.metodo === 0) return Promise.resolve(new TextDecoder().decode(parte.datos));
    var flujo = new Blob([parte.datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(flujo).text();
  }

  function leerXlsx(bytes) {
    var partes = leerZip(bytes);
    var hoja = Object.keys(partes).filter(function (k) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(k); }).sort()[0];
    if (!hoja) throw new Error('El .xlsx no trae hojas.');
    return Promise.all([partes['xl/sharedStrings.xml'] ? descomprimir(partes['xl/sharedStrings.xml']) : '', descomprimir(partes[hoja])]).then(function (r) {
      var compartidos = (r[0].match(/<si>[\s\S]*?<\/si>/g) || []).map(function (si) {
        return desescapar((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(function (t) { return t.replace(/<[^>]+>/g, ''); }).join(''));
      });
      return (r[1].match(/<row[\s\S]*?<\/row>/g) || []).map(function (row) {
        var valores = [];
        (row.match(/<c [^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).forEach(function (c) {
          var ref = c.match(/r="([A-Z]+)\d+"/)[1], col = 0;
          for (var i = 0; i < ref.length; i++) col = col * 26 + ref.charCodeAt(i) - 64;
          var tipo = (c.match(/ t="(\w+)"/) || [])[1], v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || '';
          if (tipo === 'inlineStr') v = (c.match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1] || '';
          if (tipo === 's') v = compartidos[Number(v)];
          valores[col - 1] = desescapar(String(v));
        });
        for (var j = 0; j < valores.length; j++) if (valores[j] == null) valores[j] = '';
        return valores;
      });
    });
  }

  /** nombre + bytes -> lista de pedidos (promesa). */
  function leerTabla(nombre, bytes) {
    var ext = nombre.split('.').pop().toLowerCase();
    var filas = ext === 'xlsx' ? leerXlsx(bytes) : ext === 'csv' ? Promise.resolve(parsearCsv(decodificar(bytes)))
      : Promise.reject(new Error('El archivo de la tienda tiene que ser .xlsx o .csv.'));
    return filas.then(function (f) {
      var enc = f[0].map(function (c) { return String(c).trim().toLowerCase(); });
      var faltan = ['pedido', 'fecha', 'cliente', 'metodo_pago', 'total', 'estado'].filter(function (c) { return enc.indexOf(c) < 0; });
      if (faltan.length) throw new Error('Al archivo de la tienda le faltan columnas: ' + faltan.join(', '));
      return f.slice(1).filter(function (r) { return r.some(function (c) { return String(c).trim(); }); }).map(function (r, i) {
        var o = {}; enc.forEach(function (c, j) { o[c] = String(r[j] == null ? '' : r[j]).trim(); });
        return { pedido: o.pedido, fecha: fecha(o.fecha), cliente: o.cliente, metodo_pago: o.metodo_pago, total: centavos(o.total), estado: o.estado, fila: i + 2 };
      });
    });
  }

  function leerReporte(bytes) {
    var detalles = [], control = null;
    decodificar(bytes).split(/\r?\n/).forEach(function (linea, i) {
      linea = linea.replace(/^\f+|\f+$/g, '');
      var m;
      if (LINEA_DETALLE.test(linea)) {
        var c = {};
        LAYOUT.forEach(function (l) { c[l[0]] = linea.slice(l[1] - 1, l[2]).trim(); });
        detalles.push({ guia: c.guia, pedido: c.pedido, fecha: fecha(c.fecha), monto: centavos(c.monto), comision: centavos(c.comision), estado: c.estado, linea: i + 1 });
      } else if ((m = linea.match(LINEA_TOTAL))) {
        control = { cantidad: Number(m[1]), monto: centavos(m[2]), comision: centavos(m[3]) };
      }
    });
    return { detalles: detalles, control: control };
  }

  // ---------- Conciliación ----------
  function q(c) { return (c / 100).toFixed(2); }

  function conciliar(pedidos, detalles, control, porcentaje, minima) {
    porcentaje = porcentaje == null ? 3.5 : porcentaje;
    minima = minima == null ? 1000 : minima;
    var diferencias = [];
    var anotar = function (tipo, pedido, tienda, mensajeria, detalle) {
      diferencias.push({ tipo: tipo, pedido: pedido, monto_tienda: tienda || '', monto_mensajeria: mensajeria || '', detalle: detalle || '' });
    };
    var esCE = function (p) { return p.metodo_pago.toLowerCase() === 'contra entrega'; };
    var contraEntrega = {}, todos = {}, veces = {};
    pedidos.forEach(function (p) { todos[p.pedido] = p; veces[p.pedido] = (veces[p.pedido] || 0) + 1; if (esCE(p)) contraEntrega[p.pedido] = p; });
    Object.keys(veces).forEach(function (k) { if (veces[k] > 1) anotar('Duplicado en la tienda', k, '', '', 'El pedido aparece más de una vez en el archivo de la tienda'); });

    var porPedido = {};
    detalles.forEach(function (d) { (porPedido[d.pedido] = porPedido[d.pedido] || []).push(d); });
    var cuadrados = 0;
    Object.keys(porPedido).sort().forEach(function (pedido) {
      var lineas = porPedido[pedido], d = lineas[0];
      if (lineas.length > 1) anotar('Duplicado en la liquidación', pedido, '', q(lineas.reduce(function (a, l) { return a + l.monto; }, 0)),
        'Viene ' + lineas.length + ' veces (líneas ' + lineas.map(function (l) { return l.linea; }).join(', ') + ')');
      var esperada = comisionEsperada(d.monto, porcentaje, minima);
      if (d.comision !== esperada) anotar('Comisión distinta a la tarifa', pedido, '', q(d.comision), 'Cobró Q' + q(d.comision) + ' y por tarifa son Q' + q(esperada));
      var p = contraEntrega[pedido];
      if (!p) {
        var otro = todos[pedido];
        anotar(otro ? 'No es contra entrega' : 'No existe en la tienda', pedido, otro ? q(otro.total) : '', q(d.monto),
          otro ? 'En la tienda se pagó con ' + otro.metodo_pago : 'Guía ' + d.guia);
        return;
      }
      if (d.estado === 'DEVUELTO') {
        if (d.monto !== 0) anotar('Cobro en pedido devuelto', pedido, q(p.total), q(d.monto), 'La mensajería lo marca devuelto pero reporta cobro');
        else if (p.estado.toLowerCase() !== 'devuelto') anotar('Devuelto sin registrar', pedido, q(p.total), '0.00', 'En la tienda sigue como ' + p.estado);
        else cuadrados++;
        return;
      }
      if (d.monto !== p.total) anotar('Monto distinto', pedido, q(p.total), q(d.monto), 'Diferencia Q' + q(d.monto - p.total));
      else cuadrados++;
    });
    Object.keys(contraEntrega).sort().forEach(function (pedido) {
      var p = contraEntrega[pedido];
      if (!porPedido[pedido] && p.estado.toLowerCase() === 'entregado') anotar('No liquidado', pedido, q(p.total), '', 'Entregado el ' + p.fecha + ' y no viene en la liquidación');
    });

    var suma = function (l, f) { return l.reduce(function (a, x) { return a + f(x); }, 0); };
    var entregados = Object.keys(contraEntrega).map(function (k) { return contraEntrega[k]; }).filter(function (p) { return p.estado.toLowerCase() === 'entregado'; });
    var sumaMonto = suma(detalles, function (d) { return d.monto; }), sumaComision = suma(detalles, function (d) { return d.comision; });
    var esperado = suma(entregados, function (p) { return p.total; });
    var comisionTarifa = suma(entregados, function (p) { return comisionEsperada(p.total, porcentaje, minima); });
    var porTipo = {};
    diferencias.forEach(function (d) { porTipo[d.tipo] = (porTipo[d.tipo] || 0) + 1; });
    var r = {
      pedidos_tienda: pedidos.length, pedidos_contra_entrega: Object.keys(contraEntrega).length, lineas_liquidacion: detalles.length,
      cuadrados: cuadrados, diferencias: diferencias.length, diferencias_por_tipo: porTipo,
      cobrado_segun_tienda: esperado, cobrado_segun_mensajeria: sumaMonto, comision_cobrada: sumaComision, comision_segun_tarifa: comisionTarifa,
      deposito_esperado: esperado - comisionTarifa, deposito_reportado: sumaMonto - sumaComision, control_ok: null, control: ''
    };
    if (!control) r.control = 'El reporte no trae línea TOTAL GENERAL: no se pudo revisar que esté completo.';
    else {
      r.control_ok = control.cantidad === detalles.length && control.monto === sumaMonto && control.comision === sumaComision;
      r.control = r.control_ok ? 'Las líneas suman lo mismo que el TOTAL GENERAL del reporte.'
        : 'NO CUADRA el TOTAL GENERAL: dice ' + control.cantidad + ' líneas / Q' + q(control.monto) + ' y el detalle suma ' + detalles.length + ' / Q' + q(sumaMonto) + '.';
    }
    return { diferencias: diferencias, resumen: r };
  }

  return { LAYOUT: LAYOUT, centavos: centavos, fecha: fecha, comisionEsperada: comisionEsperada, leerTabla: leerTabla, leerReporte: leerReporte, conciliar: conciliar, decodificar: decodificar };
})();

if (typeof module !== 'undefined') module.exports = Conciliador;
