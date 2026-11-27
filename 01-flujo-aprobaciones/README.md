# Flujo de solicitudes con aprobación en Google Workspace

Aplicación web en **Google Apps Script** que usa **Google Sheets como base de datos** y **Drive para los adjuntos**. Lleva una solicitud interna (compras, reembolsos, viáticos…) por tres fases con roles, bitácora de auditoría y reporte por rango de fechas.

**Demo:** abrí [`demo/index.html`](demo/index.html) con doble clic (o publicalo con GitHub Pages). Corre en el navegador con datos inventados y un selector para ver la app como cada rol. También se puede abrir directo como alguien: `demo/index.html?como=elena.castillo@example.com&vista=reporte`.

![Todas las solicitudes vistas por la aprobadora](../assets/capturas/flujo.jpg)

![Reporte por rango de fechas](../assets/capturas/flujo-reporte.jpg)

> Todo es inventado: personas, áreas, montos y correos (`@example.com`). Es un proyecto de portafolio, no el sistema de ninguna empresa.

## Flujo

```mermaid
stateDiagram-v2
    [*] --> PendienteRevision: Ingreso (Solicitante)
    PendienteRevision --> PendienteAprobacion: Revisar (Revisor)
    PendienteAprobacion --> Aprobada: Aprobar (Aprobador)
    PendienteRevision --> Devuelta: Devolver con motivo
    PendienteAprobacion --> Devuelta: Devolver con motivo
    Devuelta --> PendienteRevision: Corregir y reenviar (dueño)
    PendienteRevision --> Rechazada: Rechazar con motivo
    PendienteAprobacion --> Rechazada: Rechazar con motivo
    PendienteRevision --> Cancelada: Cancelar (dueño)
    Devuelta --> Cancelada: Cancelar (dueño)
    Aprobada --> [*]
    Rechazada --> [*]
    Cancelada --> [*]
```

## Qué hace

- **Roles:** Solicitante, Revisor, Aprobador y Admin, leídos de la hoja `Usuarios` (con columna de activo/inactivo).
- **Bandeja por rol:** cada quien ve solo lo que le toca hacer; el solicitante ve lo suyo.
- **Segregación de funciones:** nadie revisa ni aprueba su propia solicitud, y quien revisó no puede aprobar la misma.
- **Bitácora:** cada acción se guarda con quién, cuándo, estado antes y después y comentario. Devolver y rechazar piden motivo.
- **Adjuntos:** PDF, PNG o JPG de hasta 5 MB. Se revisa el contenido del archivo (sus primeros bytes), no solo la extensión, y se guardan en una carpeta de Drive.
- **Reporte por rango de fechas:** totales, monto aprobado, tasa de aprobación, horas promedio de ingreso a aprobación, ingresos por día, y desglose por estado, tipo, área y revisor. Se descarga en CSV.
- **Concurrencia:** las escrituras usan `LockService` para que dos personas no choquen.

## Estructura

```
apps-script/
  Logica.gs     reglas del flujo en JavaScript puro (sin servicios de Google)
  Codigo.gs     capa de Google: Sheets, Drive, usuario activo, candado
  Index.html    la pantalla (HTML, CSS y JS sin librerías)
demo/
  simulador.js  reemplaza a Codigo.gs con datos inventados en memoria
  construir.js  arma demo/index.html = Index.html + Logica.gs + simulador.js
  index.html    la demo lista para abrir
pruebas/
  prueba.js     pruebas en Node
```

La idea central: **las reglas viven en un solo archivo (`Logica.gs`) que no depende de Google**. El mismo código corre en Apps Script, en la demo del navegador y en las pruebas. La pantalla llama a una función `api()` que usa `google.script.run` cuando está en Google y el simulador cuando no.

## Pruebas

```bash
node pruebas/prueba.js
```

13 pruebas: reglas del flujo, segregación de funciones, validación de adjuntos y reporte; `Codigo.gs` completo contra imitaciones en memoria de Sheets, Drive y Session (instalar, crear, revisar, aprobar, usuarios inactivos o sin registrar); el simulador; y que `demo/index.html` esté al día con `construir.js`.

Las imitaciones de Google sirven para probar la lógica de `Codigo.gs`, pero no reemplazan probarlo en Apps Script de verdad.

## Instalarlo en Google

1. Crear una hoja de cálculo nueva → **Extensiones → Apps Script**.
2. Crear los archivos `Logica.gs`, `Codigo.gs` e `Index.html` y pegar el contenido de `apps-script/`.
3. Correr `instalar()` una vez (crea las hojas `Solicitudes`, `Bitacora` y `Usuarios`, la carpeta de adjuntos, y te deja como Admin).
4. Agregar a los usuarios en la hoja `Usuarios` (correo, nombre, rol, área, activo = `Sí`).
5. **Implementar → Nueva implementación → Aplicación web**, ejecutar como vos y con acceso solo para tu organización.

Después de cambiar `Index.html`, `Logica.gs` o `simulador.js`, correr `node demo/construir.js` para actualizar la demo.

---

## English

**Approval workflow on Google Workspace.** A Google Apps Script web app that uses Google Sheets as its database and Drive for attachments. Requests go through Intake → Review → Approval with four roles, role-based inboxes, segregation of duties (no one reviews or approves their own request, and the reviewer cannot approve), an append-only audit log, content-checked attachments, and a date-range report with CSV export. The business rules live in a single plain-JavaScript file shared by Apps Script, the browser demo and the Node tests. Open `demo/index.html` to try it with made-up data and switch between roles.
