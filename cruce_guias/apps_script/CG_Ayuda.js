/**
 * 🔗 Cruce Facturas y Guías — CG_Ayuda.js: pestaña 📖 Ayuda (en palabras simples).
 */

var CG_AYUDA_ = [
  ['Qué hace', 'Revisa, empresa por empresa, que cada factura de COMPRA y de VENTA tenga su guía de remisión cuando corresponde, y que todo cuadre ' +
    '(cantidades, motivo, transportista, placa y conductor, fechas). También encuentra guías que no tienen factura. Arma un libro por empresa y año ' +
    '«🔗 Cruce Facturas-Guías AAAA · Empresa» en la carpeta «🔗 Cruce Facturas y Guías» de Drive.'],
  ['De dónde saca los datos', '• Compras y ventas: los libros de ⚡ Kontaflux («📊 Compras AAAA», «📊 Ventas AAAA») y el XML de cada factura.\n' +
    '• Guías: el libro «📊 Guías Empresa AAAA» que arma la descarga de guías de la hoja SIRE (remitente y transportista, emitidas y recibidas) y el XML de cada guía.\n' +
    'Solo LEE: no cambia nada de esos libros ni de sus archivos.'],
  ['Antes de empezar', '1) Que estén bajadas las compras y ventas del año en Kontaflux (con XML).\n' +
    '2) Que estén bajadas las guías del año (hoja SIRE → 🚚 Guías de remisión).\n3) Aquí: 🔗 Cruce → 🔍 Buscar empresas y libros.'],
  ['Cómo se usa', '• ▶️ Cruzar todas las empresas: hace el año actual de las empresas «Activa» de 🏢 Empresas.\n' +
    '• 🏢 Cruzar una empresa y año: para otro año o una sola empresa.\n' +
    '• La primera vez lee todos los XML (puede tardar; sigue sola por turnos). Después solo lee los nuevos.\n' +
    '• ⚡ Solo rehacer los reportes: después de cambiar ⚙️ Configuración o 📌 Reglas (no vuelve a leer XML).\n' +
    '• ⏰ Automático: cada noche cruza todo (se apaga con ⏸).\n' +
    '• 🐙 Leer XML en GitHub o en la hoja: ⚙️ Configuración → leerXml = GITHUB (siempre en GitHub), AUTO (GitHub solo si faltan 300 o más) u HOJA (la hoja .gs). ' +
    'También se elige para una corrida en el menú: «🐙 Cruzar todas · leer XML en GitHub» o «📄 Cruzar todas · leer XML en la hoja (.gs)». GitHub lee todos de golpe ' +
    '(decenas a la vez, sin tope diario; necesita el token en ⚙️ Automático → 🔑) y la hoja sigue sola con el cruce. Si GitHub falla, sigue con la hoja.\n' +
    '• 🔧 Tareas de mantenimiento: ver cómo va, buscar empresas y libros, cruzar, rehacer reportes o detener (las mismas que el soporte corre a distancia; no borran nada).'],
  ['El reporte de cada empresa', '📋 Resumen (semáforo, por mes y dónde empezar) · 🛒 Compras · 💰 Ventas (una fila por comprobante) · ' +
    '🚚 Sin factura (guías de proveedores sin compra y guías emitidas sin venta) · 📦 Otros traslados · 📖 Leyenda.\n' +
    'Las columnas «✔ Revisado» y «✍️ Nota» son suyas y no se borran al rehacer. Las guías tienen enlace a su PDF.'],
  ['Estados', '✅ Conforme · 🔎 Aproximada (unida por fecha y productos: revisar) · ⚠️ Revisar (algo no cuadra: lea Observaciones) · ' +
    '❌ Falta guía · ⏳ Sin guías del mes (ese mes no tiene ninguna guía descargada: descárguela primero) · ➖ No requiere (servicio, anticipo, nota, consumo) · 🚫 Anulado.'],
  ['Cómo une factura y guía', '1) 🎯 La factura cita la guía en su XML.  2) 🎯 La guía cita la factura («Documento relacionado»).  ' +
    '3) 🔎 Si no hay referencia: mismo proveedor o cliente, fecha cercana y productos parecidos; cada guía va a UNA sola factura (la más parecida) ' +
    'y una factura puede tener varias guías si fue entregada por partes.'],
  ['Qué revisa', '• Bienes sin guía (compras y ventas).\n• Motivo de traslado (venta 01, compra 02, entrega a terceros 03, devolución 06).\n' +
    '• Destinatario: en compras, la empresa; en ventas, el cliente.\n• Transporte PÚBLICO: que exista la GRE Transportista; PRIVADO: placa y conductor.\n' +
    '• Cantidades y peso (con tolerancia) y parecido de productos.\n• Ventas: factura emitida muchos días después del traslado.\n' +
    '• Fletes: su GRE Transportista, la factura de flete de cada compra y la detracción de fletes mayores a S/ 400.\n' +
    '• Notas de crédito por DEVOLUCIÓN: su guía de retorno.\n• Guías de baja en SUNAT.'],
  ['⚙️ Configuración', 'Días de tolerancia, % de cantidades y parecido, palabras que deciden si es servicio, flete, anticipo o consumo al paso, ' +
    'y SÍ/NO para unir por aproximación. Cambie el valor de la columna «Valor» y use ⚡ Solo rehacer los reportes.'],
  ['📌 Reglas', 'Para un proveedor o cliente que el sistema clasifica mal: escriba su RUC y elija «Servicio», «Flete», «Requiere guía» o «No requiere». Gana a lo automático.'],
  ['Si algo falla', 'Se anota en 🧾 Registro y sigue con la siguiente empresa. ⏹ Detener vacía la cola. 🧹 Borrar lo leído manda el índice a la papelera (se puede recuperar) ' +
    'y la próxima vez vuelve a leer los XML. Apagar el cruce no cambia nada en otros proyectos.'],
  ['Palabras', 'GRE Remitente (09): la guía de quien envía los bienes. GRE Transportista (31): la del transportista contratado (transporte público). ' +
    'Transporte privado: con vehículo y chofer propios. XML: el archivo oficial del comprobante o la guía. Detracción: pago a la cuenta del Banco de la Nación.']
  ['📸 Copiar como imagen', 'Seleccione filas o celdas (también sueltas, con Ctrl) y use el menú → 📸 Copiar selección como imagen. Sale una vista previa con los colores de la hoja, el encabezado y el TOTAL al pie (de las columnas con importes); toque 📋 Copiar imagen y pegue con Ctrl+V en WhatsApp, el correo o Word. Puede quitar columnas, poner un título, una 📝 nota arriba o abajo, una columna 💬 Observación para escribir algo en cada fila (no cambia la hoja), o bajarla como PNG. Con la ventana abierta, seleccione otras filas y toque 🔄. Si el navegador no deja copiar directo: clic derecho sobre la imagen → «Copiar imagen». Está en TODAS las hojas del grupo; se apaga con «🔕 Apagar esta opción» (abajo en la ventana) y se enciende desde el mismo menú. Solo lee: no cambia la hoja.'],
];

function CG_hojaAyuda_() {
  var ss = CG_ss_(), h = ss.getSheetByName(CG_.H_AYUDA) || ss.insertSheet(CG_.H_AYUDA);
  h.clear();
  h.setColumnWidth(1, 200); h.setColumnWidth(2, 820);
  h.getRange('A1:B1').merge().setValue('📖 Ayuda · ' + CG_.TITULO).setFontSize(14).setFontWeight('bold').setFontColor(CG_.ACENTO);
  h.getRange(3, 1, CG_AYUDA_.length, 2).setValues(CG_AYUDA_).setWrap(true).setVerticalAlignment('top').setFontFamily('Arial');
  h.getRange(3, 1, CG_AYUDA_.length, 1).setFontWeight('bold').setBackground(CG_.SUAVE);
  h.setHiddenGridlines(true);
  return h;
}

function CG_menuAyuda() { var h = CG_hojaAyuda_(); CG_ss_().setActiveSheet(h); }
