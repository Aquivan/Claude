/**
 * 📒 Comprobantes Pro — CP_Ayuda.js: pestaña 📖 Ayuda (qué hace cada opción, en lenguaje simple).
 */

var CP_AYUDA_ = [
  ['¿Qué hace?', 'Baja las COMPRAS y las VENTAS de cada empresa desde el SIRE de SUNAT, con el XML, los datos (JSON) y un PDF armado con esos datos de cada comprobante. ' +
    'Lo guarda en Drive y arma un libro por empresa y año con comprobantes, productos, notas de crédito y detracciones. No depende de ninguna otra hoja.'],
  ['Primeros pasos', '1) ⚙️ Configuración → 🔑 Guardar token de GitHub.  2) 🏢 Empresas: cargar las del grupo.  3) ⬇️ Descargar… o ⚡ Mes anterior.'],
  ['⬇️ Descargar…', 'Elija empresas, meses (desde / hasta), libros (🛒 Compras, 💰 Ventas o ambos) y qué guardar: solo XML, solo datos (JSON), sin JSON, PDF, validar. Lo que ya está en Drive no se vuelve a bajar.'],
  ['Motores', '🚀 GitHub: el más rápido (≈1 minuto por mes y empresa, 24 comprobantes a la vez). ⚙️ Apps Script: funciona sin GitHub, por tramos de 4,5 minutos ' +
    'en segundo plano; necesita las claves en la hoja (🔑 Traer claves SUNAT desde GitHub o 🔑 Escribir claves). Ambos dejan el mismo resultado.'],
  ['⚡ Mes anterior', 'Baja el mes pasado de todas las empresas activas, con las opciones guardadas.'],
  ['🔁 Completar lo que falta', 'Vuelve a pedir los meses del año del panel que quedaron incompletos o con error.'],
  ['💰 Ventas', 'Igual que compras, pero el emisor es la propia empresa: la columna dice «Cliente». Libro aparte «📊 Ventas AAAA · Empresa» en la subcarpeta ' +
    '«Ventas» del año. Detracciones y notas de crédito salen del XML. No lleva SSCO (es para proveedores). Para abrir o deshacer, agregue « v »: «2 2026 v».'],
  ['📊 Panel', 'Dos cuadros (🛒 Compras y 💰 Ventas) de empresas × meses del año elegido en la celda de arriba: ✅ completo · ⏳ hechos/total · ❌ error · · sin bajar. Pase el mouse por un mes para ver sus números. Abajo, los totales del año.'],
  ['Libro por empresa y año', '📋 Resumen (por mes) · 🧾 Comprobantes (una fila por comprobante, con productos en una celda, enlaces a PDF y XML, validez y SSCO) · ' +
    '📦 Productos (una fila por producto) · 🏷 Por producto (como un almacén: cantidades y montos por producto) · 🔻 Notas (notas de crédito y a qué comprobante restan) · ' +
    '🏦 Detracciones (bien, %, monto y cómo queda después de restar las notas).'],
  ['📦 Productos: IGV', 'Cada producto trae «Valor venta» (sin IGV), «Tipo IGV» (10 Gravado, 20 Exonerado, 30 Inafecto, gratuito…, del XML), «IGV» y «Total» (con IGV), en la moneda del comprobante. «Valor S/» es el valor venta pasado a soles (solo cambia en comprobantes en dólares). Sin XML se calcula: Total = cantidad × precio con IGV («calculado»). Los libros anteriores se ponen al día con 🧮 Rehacer libros del año.'],
  ['📦 Productos en una celda', 'Cada producto va separado por « ┃ », con colores alternos y la cantidad en gris. Pase el mouse por la celda para ver la lista completa, una línea por producto.'],
  ['Notas de crédito', 'Van restando (en negativo). En el comprobante original se ven «N/C aplicadas S/», «Neto S/» y «Det. neta S/» (la detracción recalculada sobre el neto). ' +
    'Si la nota llega en otro año, se corrige también el libro del año anterior.'],
  ['✔ Validez SUNAT', 'Consulta oficial de SUNAT: ✅ aceptado · ⛔ anulado / no existe / no autorizado, más el estado y la condición del RUC del proveedor (activo, habido). ' +
    'Necesita la credencial de API «Consulta Integrada» (⚙️ Configuración → 🔑 Credencial de validación), la misma de la verificación de liquidaciones; sin ella la columna queda «—».'],
  ['⚠ SSCO', 'Sujetos Sin Capacidad Operativa (padrón público de SUNAT, D. Leg. 1532). ⛔ = el proveedor está en el padrón: el crédito fiscal y el gasto pueden ser objetados. ' +
    '✔️ Validar → ⚠️ Actualizar lista SSCO revisa todos los libros otra vez.'],
  ['Drive', 'Carpeta «📒 Comprobantes SUNAT · Pro» → empresa → año → «Compras» → «MM · Mes» y año → «Ventas» → «MM · Mes» (lo bajado antes del 04/12/2026 se ordena con ⚙️ Configuración → 📁 Ordenar compras; ↩️ lo deshace): PDF y XML juntos, con el mismo nombre. Los datos (JSON) en la subcarpeta «_datos».'],
  ['Tipos', 'Facturas (01), boletas (03), liquidaciones de compra (04), notas de crédito (07) y débito (08). Los no electrónicos (recibos, servicios públicos, etc.) ' +
    'quedan en el libro marcados «— no electrónico», sin archivos.'],
  ['📤 Exportar a Excel', 'Descarga el libro de una empresa y año como .xlsx.'],
  ['⏰ Automático', 'Encendido, todos los días a la hora elegida baja el mes en curso y los anteriores configurados. Si GitHub falla, usa Apps Script. Se apaga igual.'],
  ['↩️ Deshacer un mes', 'Muestra lo que se va a borrar y pide confirmación: la carpeta del mes va a la papelera de Drive (30 días) y sus filas salen del libro.'],
  ['Seguridad', 'Las claves se guardan en Propiedades del script, nunca en la hoja ni en GitHub. El robot de GitHub usa una llave de un solo uso (8 horas) ' +
    'y en su registro solo aparecen cantidades. Los archivos quedan solo en Drive.'],
  ['Si algo falla', '🩺 Estado y registro muestra lo último que pasó. ⚙️ Configuración → 🧪 Probar conexión revisa GitHub, la aplicación web y las claves.']
];

function CP_menuAyuda() {
  var ss = CP_ss_(), h = ss.getSheetByName(CP_.H_AYUDA) || ss.insertSheet(CP_.H_AYUDA);
  h.clear();
  CP_recortar_(h, CP_AYUDA_.length + 2, 2);
  h.getRange('A1:B1').merge().setValue('📖 Ayuda · ' + CP_.TITULO).setFontSize(14).setFontWeight('bold').setFontColor(CP_.ACENTO);
  h.getRange(2, 1, CP_AYUDA_.length, 2).setValues(CP_AYUDA_).setWrap(true).setVerticalAlignment('top').setFontFamily('Arial').setFontSize(10);
  h.getRange(2, 1, CP_AYUDA_.length, 1).setFontWeight('bold').setFontColor(CP_.ACENTO);
  h.getRange(2, 1, CP_AYUDA_.length, 2).setBorder(true, true, true, true, false, true, CP_.LINEA, SpreadsheetApp.BorderStyle.SOLID);
  h.setColumnWidth(1, 190); h.setColumnWidth(2, 760);
  h.setHiddenGridlines(true);
  h.setRowHeight(1, 32);
  ss.setActiveSheet(h);
}
