# 🔗 Cruce Facturas y Guías · Grupo

Proyecto aparte (prefijo `CG_`). Revisa empresa por empresa que cada **factura de compra y de venta** tenga su **guía de
remisión** cuando corresponde, y que todo cuadre. **Solo lee** lo que ya bajan otros proyectos; no los cambia.

## De dónde saca los datos

| Fuente | Qué usa |
|---|---|
| 📒 Comprobantes Pro (`comprobantes_pro/`) | Libros «📊 Compras AAAA · Empresa» y «📊 Ventas AAAA · Empresa» (🧾 Comprobantes y 📦 Productos) y el XML de cada factura (las guías que cita) |
| 🚚 Guías SUNAT (hoja SIRE, `apps_script/GuiasSunat.js`) | Libro «📊 Guías Empresa AAAA» (✔ Control: estado y enlaces) y el XML de cada guía remitente (09) y transportista (31), emitidas y recibidas |

Lo leído de los XML queda en `_indice_cruce.json` (carpeta de la empresa en «🔗 Cruce Facturas y Guías»): cada vuelta solo
lee los nuevos. Trabaja por turnos de ~4.5 min (Apps Script corta a los 6) y sigue sola.

## El reporte de cada empresa y año: «🔗 Cruce Facturas-Guías AAAA · Empresa»

- **📋 Resumen**: semáforo de compras y ventas, por mes, proveedores/clientes con más pendientes y observaciones frecuentes.
- **🛒 Compras / 💰 Ventas**: una fila por comprobante con estado, clase, guías (enlace al PDF), cómo se unieron, motivo,
  modalidad, transportista, guía transportista, factura de flete, placa y conductor, partida → llegada, peso, cantidades,
  % de parecido y observaciones. «✔ Revisado» y «✍️ Nota» son del usuario y se conservan.
- **🚚 Sin factura**: guías de proveedores sin compra registrada y guías emitidas sin venta.
- **📦 Otros traslados** y **📖 Leyenda**.

## Cómo une factura y guía (`CG_Reglas.js`)

1. 🎯 La factura cita la guía en su XML (`DespatchDocumentReference`).
2. 🎯 La guía cita la factura (`AdditionalDocumentReference`, catálogo 61).
3. 🔎 Si no hay referencia: mismo proveedor/cliente, fecha cercana (⚙️) y productos parecidos; cada guía a UNA factura (la
   más parecida); varias guías por factura solo si faltan cantidades (entregas parciales).

Clases: bien (pide guía), servicio, flete (detracción 027 o palabras), anticipo, consumo al paso, nota, otro. Boletas y
tickets sin guía no se marcan como falta (el cliente puede llevarse el bien). 📌 Reglas por RUC gana a lo automático.

Revisa: bienes sin guía · motivo y destinatario · transporte público sin GRE Transportista · privado sin placa o conductor ·
cantidades y peso (con unidades convertidas) · venta facturada días después del traslado · fletes sin guía o sin detracción ·
nota de crédito por devolución sin guía de retorno · guías de baja · guías sin factura.

## Archivos

`CG_Config.js` (hoja, menú, empresas, configuración) · `CG_Fuentes.js` (libros y XML) · `CG_Reglas.js` (el cruce, lógica pura)
· `CG_Cola.js` (turnos y menú) · `CG_Reporte.js` (libro por empresa) · `CG_Ayuda.js`.

## Despliegue

`deploy-cruce-guias.yml`: **crear-proyecto** (una vez) crea la hoja y guarda `.clasp.json`; después cada push con cambios en
`cruce_guias/apps_script/` sube el código. Al abrir la hoja se arma sola (`onOpen`).
