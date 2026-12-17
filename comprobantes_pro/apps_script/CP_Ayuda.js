/**
 * ⚡ Kontaflux — CP_Ayuda.js: pestaña 📖 Ayuda (qué hace cada opción, en lenguaje simple).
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
  ['📊 Panel', 'Arriba, 6 cifras del año (empresas, avance, comprobantes, ventas, compras, IGV + renta a pagar). Luego el 🗓️ mapa del año: una fila por empresa y un color por mes ' +
    '(✅ completo y aceptado · 🔁 aceptado con cambios · 🟡 solo propuesta · ⏳ faltan archivos · ⚠️ presentado sin comprobantes · ❌ error · · sin bajar), con barritas de ventas y compras ' +
    'y enlaces a sus libros y a su liquidación. Abajo, una tarjeta por empresa. Pase el mouse por un mes para ver sus números. El año se cambia en la celda de arriba.'],
  ['🗂️ Versiones del SIRE', 'En cada descarga se guardan en Drive (carpeta del mes → «_sire») los archivos tal como los entrega SUNAT: la PROPUESTA y, si el mes ya se presentó, el REGISTRO ACEPTADO. ' +
    'Si SUNAT cambia un archivo, el anterior NO se borra: queda con el nombre «… (hasta fecha)». Se comparan los dos: ✅ aceptado tal cual · 🔁 aceptado con cambios ' +
    '(comprobantes agregados, quitados o con otro importe) · 🟡 solo propuesta (aún no presentado) · ⚠️ presentado sin comprobantes · ⚪ sin movimiento. ' +
    'Se ve en el panel, en la liquidación (pestaña 🗂️ SIRE) y en el consolidado. Se apaga en ⚙️ Opciones.'],
  ['🧮 Liquidación de IGV', 'Un libro por empresa y año («🧮 Liquidación IGV AAAA · Empresa», en la carpeta del año) que se llena solo al descargar. Doce meses con: ventas gravadas y no gravadas, ' +
    'IGV débito. COMPRAS, en este orden: compras gravadas; IGV crédito del mes (facturas emitidas en ese mismo mes); IGV crédito de meses anteriores (emitidas antes, dentro de los 12 meses, y anotadas en este mes; la nota de cada celda dice de qué meses vienen); IGV crédito usado (total) = las dos anteriores, la que entra al cálculo; compras no gravadas; y 🟡 IGV no usado (no anotado): SOLO INFORMATIVO, el IGV de facturas que estuvieron en la propuesta del SIRE y no se anotaron (no cambia el IGV a pagar; la nota dice hasta qué mes aún se pueden anotar). En el detalle [+]: la parte del IGV DGNG según la prorrata (sí entra al cálculo; solo tiene cifra si en el SIRE se anotaron compras DGNG), cuántas facturas son de meses anteriores, cuántas no se anotaron y cuánto del IGV no usado aún está a tiempo o ya venció (12 meses desde el mes siguiente a su emisión). Al pasar el mouse por el título de cada columna se ve qué es. Compras en dólares: el SIRE ya trae sus importes en soles y así se usan (sin volver a multiplicar por el tipo de cambio), igual que en el archivo «Registro aceptado compras» de SUNAT. En el libro de compras, para esas facturas «Total S/» es el monto en soles del SIRE y «Total» el de la factura (soles ÷ tipo de cambio); se puede apagar en ⚙️ Opciones (💱). IGV del mes, saldo a favor que viene y que pasa; percepciones y retenciones ' +
    '(se escriben a mano, celdas amarillas); IGV a pagar; renta a cuenta (ingresos × coeficiente) y TOTAL A PAGAR. Todo es fórmula. El detalle (exportación, exonerado, ' +
    'inafecto, DGNG, DNG, otros cargos, cantidad) se abre con los botones [+] de arriba. ⚙️ Parámetros: saldo a favor inicial, prorrata, ' +
    'percepciones iniciales y coeficiente.'],
  ['🗂️ Compras y ventas del grupo', 'Dos pestañas en esta hoja: 🛒 Compras · Grupo y 💰 Ventas · Grupo, con los comprobantes de TODAS las empresas. Arriba elija Empresa ' +
    '(«Todas», una, o «☑ Varias»: las que marque en las casillas de la fila 5), Año, Mes («Todo el año» o uno) y Registro SIRE (todos, ✅ aceptados, 🟡 no anotados, 🔵 propuesta): la tabla cambia sola y la línea de arriba suma lo que se ve. ' +
    'Para ver varias empresas: elija «☑ Varias» y marque sus casillas en la fila 5 (la línea de totales suma solo esas). Cada fila trae sus productos (columna 📦 Productos: descripción ×cantidad) y enlaces a su PDF, XML y libro. Se pone al día al terminar cada descarga y con el menú ' +
    '🗂️ Compras y ventas del grupo (actualizar). Solo lee los libros. Se apaga en ⚙️ Opciones.'],
  ['📋 Registro SIRE (columna)', 'En 🧾 Comprobantes de cada libro dice si cada comprobante quedó en el registro que la empresa aceptó/presentó en el SIRE: ' +
    '✅ Aceptado · ✅ Aceptado · no estaba en la propuesta (se agregó) · ✅ Aceptado · con otro importe que la propuesta · 🟡 No anotado (estaba en la propuesta y quedó fuera ' +
    'del aceptado: en compras es crédito fiscal no tomado) · 🔵 Propuesta (el mes aún no se presenta). Los 🟡 se muestran pero no suman en el resumen ni en la liquidación. ' +
    'Los libros que ya existían reciben la columna solos (no se pierde nada); se llena al volver a descargar cada mes.'],
  ['🧮 Consolidado IGV', 'Arriba (fila 2) elija: Año · Desde / Hasta (un mes, un trimestre o el año) · Empresas (Todas o Solo marcadas ☑) · Vista (Resumen = lo principal · Completa = todas las columnas de la liquidación · Mes por mes = cada empresa marcada mes a mes con subtotal) · Orden (total a pagar, IGV no usado o nombre). ' +
    'El aviso 🟡 de la fila 3 está SIEMPRE: cuánto IGV no usado (no anotado) hay en el período y en el año, cuánto aún se puede anotar y cuánto ya venció. Las tarjetas suman solo las empresas marcadas ☑. ⚠️ junto al nombre = algo que revisar (p. ej. «Sin movimiento» en un mes presentado; la nota dice qué). Clic en el nombre abre su liquidación.'],
  ['🔎 Buscar ajustes posteriores', 'Tarea «buscar_ajustes» (🔧 Tareas): por cada empresa y mes de COMPRAS ya presentado, pide a SUNAT solo el «Consolidado» (segundos). Si el mes no tiene ajustes, no se toca; si los tiene, se vuelve a bajar SOLO ese mes y se aplican los importes del ajuste. Mucho más rápido que volver a bajar el año.'],
  ['⚡ Actualización de la liquidación', 'La liquidación se arma de una vez por empresa y libro (no mes por mes) y solo escribe lo que cambió: si nada cambió no toca la hoja. Ya no se borra antes de escribir, así las cifras no desaparecen ni «parpadean» mientras se actualiza.'],
  ['✏️ Editar la liquidación', 'Puede escribir encima de cualquier cifra: la celda se pinta de 🟣 FUCSIA (fondo), la fila dice «✏️ editado» y la nota guarda la fórmula original. ' +
    'También se pintan de fucsia las Percepciones y Retenciones escritas a mano (las retenciones que llegan solas de los CRE recibidos siguen amarillas). ' +
    'Se apaga en ⚙️ Opciones («🟣 pintar de fucsia lo escrito a mano»): vuelve el naranja de antes. ' +
    'Lo escrito se respeta aunque se vuelva a descargar. Para deshacer: 🧮 Liquidación IGV → ↩️ Volver a la fórmula (muestra la lista y pide confirmación).'],
  ['🧾 Retención 3%', 'Columna nueva en 🧾 Comprobantes de cada libro: en COMPRAS dice «🟠 Retener S/ x» cuando la empresa es agente de retención y la factura pasa de S/ 700 (o «No · motivo»: el proveedor es agente de retención o buen contribuyente, tiene detracción, es boleta o no llega al mínimo); en VENTAS dice «🔵 El cliente retiene S/ x» cuando el cliente es agente de retención. ' +
    'Usa los padrones públicos de SUNAT (agentes de retención, buenos contribuyentes y agentes de percepción), que se ponen al día solos cada 7 días. La pestaña «🧾 Retención 3%» resume por empresa, por mes y quién retiene a quién. ' +
    'En la 🧮 Liquidación aparece la pestaña «🧾 CRE recibidos» con las constancias de retención que le hicieron a la empresa, y la fila de retenciones se llena sola (si usted escribió un número a mano, se respeta). ' +
    'Menú 🧮 Liquidación IGV → 🧾 Retención 3% → Actualizar. Se apaga y se vuelve a encender en el mismo submenú.'],
  ['🚚 Guías SUNAT', 'Menú ⚡ Kontaflux → 🚚 Guías SUNAT: baja las guías de remisión (XML y PDF oficial) de todas las empresas o de una, por días o por meses, verifica cuáles pasaron a Baja y rehace el reporte «📊 Guías Empresa AAAA». Lo hace el robot de GitHub (en los días con más de 100 guías pide una por una las que faltan; y una vez por semana repasa el mes anterior y el actual completos). Todo queda en Drive → «🚚 Guías de remisión SUNAT». Es el mismo robot que el menú del Panel SIRE: los dos sirven.'],
  ['🧮 Consolidado IGV', 'Pestaña con todas las empresas: ventas, compras, débito, IGV crédito del mes, IGV crédito de meses anteriores, IGV crédito (total), 🟡 IGV no usado (solo informativo; la nota dice cuánto aún está a tiempo), IGV del mes, saldo a favor, IGV a pagar, renta, total y el estado del SIRE, para el mes elegido ' +
    '(o todo el año), con el total del grupo y enlaces. Abajo, el total a pagar de cada empresa por mes, más rojo cuanto mayor. Se pone al día al terminar cada descarga; ' +
    'con 🧮 Liquidación IGV → Consolidado (actualizar) se vuelven a leer las liquidaciones (con lo editado a mano).'],
  ['🧮 Armar liquidaciones con lo ya descargado', 'Arma las liquidaciones del año del panel con los meses que ya estaban bajados, sin volver a SUNAT. Lo bajado antes de esta versión ' +
    'no trae el detalle DG / DGNG / DNG (se toma como gravado DG); para el detalle exacto, vuelva a descargar esos meses.'],
  ['Libro por empresa y año', '📋 Resumen (por mes) · 🧾 Comprobantes (una fila por comprobante, con productos en una celda, enlaces a PDF y XML, validez y SSCO) · ' +
    '📦 Productos (una fila por producto) · 🏷 Por producto (como un almacén: cantidades y montos por producto) · 🔻 Notas (notas de crédito y a qué comprobante restan) · ' +
    '🏦 Detracciones (bien, %, monto y cómo queda después de restar las notas).'],
  ['🟡 Compras No anotadas', 'Kontaflux junta TODAS las propuestas de compras que guardó en Drive (carpeta «_sire» de cada mes: la actual, las anteriores «(hasta …)» y las fotos traídas una vez de la descarga antigua) y TODO lo aceptado del año. Lo que estuvo en alguna propuesta y no quedó en ningún aceptado aparece en 🧾 Comprobantes con «🟡 No anotado», una sola vez (en el último mes en que apareció). No suma en los totales ni en la liquidación, pero Cobranzas sí lo ve como deuda. Se apaga en ⚙️ Opciones («🟡 Agregar las compras No anotadas»).'],
  ['📅 Filtrar por fecha', 'Las fechas se guardan sin hora, así el filtro «Está entre 01/11/2026 y 30/11/2026» incluye las facturas del día 30. (Antes se guardaban a las 12:00 del mediodía y había que poner hasta el 01/12.) Para un mes completo, lo más fácil es el selector MES de Compras · Grupo / Ventas · Grupo. Se apaga en ⚙️ Opciones (📅).'],
  ['🧹 Carpeta «_sire»', 'Guarda la Propuesta y el Registro aceptado del SIRE de cada mes. Si SUNAT entrega un archivo nuevo: con las mismas facturas no se guarda nada; si solo se agregaron facturas, la versión anterior va a la papelera de Drive (se recupera 30 días); si a la anterior le falta algo o cambió un importe, se conserva como «(hasta fecha)», porque de ahí salen las 🟡 No anotadas. Se apaga en ⚙️ Opciones (🧹). Las copias que ya había se revisan con la tarea «sire_limpiar» (primero solo cuenta).'],
  ['✏️ Ajustes posteriores del SIRE', 'En los meses de COMPRAS ya presentados, el robot baja además por la API de SUNAT (sin navegar) lo mismo que los botones de «Descarga de Registros - RCE»: «Ajustes posteriores», «Ajustes periodos anteriores» y «Consolidado» (cada factura original y cada ajuste). Solo si SUNAT los tiene; quedan de respaldo en «_sire» junto a la Propuesta y el Registro aceptado. ' +
    'Las facturas que tuvieron un ajuste dicen «✏️ con ajuste posterior» en 📋 Registro SIRE y en Observaciones va cómo estaban en el original y cómo quedaron. Si el registro que entrega SUNAT todavía trae los importes del ORIGINAL, el robot los REEMPLAZA por los del último ajuste (base, IGV, no gravado, otros y total): así el libro, la liquidación y el grupo usan el dato corregido. Si el registro ya trae el ajuste, no se toca; si no coincide con ninguno, no se cambia y Observaciones dice «revisar». ' +
    'En 🧮 Liquidación, la columna «✏️ IGV por ajustes posteriores» muestra cuánto subió o bajó el IGV de compras del mes por esos ajustes: es SOLO INFORMATIVA, ya está dentro del IGV crédito. Se apaga en ⚙️ Opciones (✏️).'],
  ['📦 Productos: IGV', 'Cada producto trae «Valor venta» (sin IGV), «Tipo IGV» (10 Gravado, 20 Exonerado, 30 Inafecto, gratuito…, del XML), «IGV» y «Total» (con IGV), en la moneda del comprobante. «Valor S/» es el valor venta pasado a soles (solo cambia en comprobantes en dólares). Sin XML se calcula: Total = cantidad × precio con IGV («calculado»). Los libros anteriores se ponen al día con 🧮 Rehacer libros del año.'],
  ['📦 Productos en una celda', 'Cada producto va separado por « ┃ », con colores alternos y la cantidad en gris. Pase el mouse por la celda para ver la lista completa, una línea por producto.'],
  ['Notas de crédito', 'Van restando (en negativo). En el comprobante original se ven «N/C aplicadas S/», «Neto S/» y «Det. neta S/» (la detracción recalculada sobre el neto). ' +
    'Si la nota llega en otro año, se corrige también el libro del año anterior.'],
  ['✔ Validez SUNAT', 'Consulta oficial de SUNAT: ✅ aceptado · ⛔ anulado / no existe / no autorizado, más el estado y la condición del RUC del proveedor (activo, habido). ' +
    'Necesita la credencial de API «Consulta Integrada» (⚙️ Configuración → 🔑 Credencial de validación), la misma de la verificación de liquidaciones; sin ella la columna queda «—».'],
  ['⚠ SSCO', 'Sujetos Sin Capacidad Operativa (padrón público de SUNAT, D. Leg. 1532). ⛔ = el proveedor está en el padrón: el crédito fiscal y el gasto pueden ser objetados. ' +
    '✔️ Validar → ⚠️ Actualizar lista SSCO revisa todos los libros otra vez.'],
  ['Drive', 'Carpeta «⚡ Kontaflux» → empresa → año → «Compras» → «MM · Mes» y año → «Ventas» → «MM · Mes» (lo bajado antes del 04/12/2026 se ordena con ⚙️ Configuración → 📁 Ordenar compras; ↩️ lo deshace): PDF y XML juntos, con el mismo nombre. Los datos (JSON) en la subcarpeta «_datos».'],
  ['Tipos', 'Facturas (01), boletas (03), liquidaciones de compra (04), notas de crédito (07) y débito (08). Los no electrónicos (recibos, servicios públicos, etc.) ' +
    'quedan en el libro marcados «— no electrónico», sin archivos.'],
  ['📤 Exportar a Excel', 'Descarga el libro de una empresa y año como .xlsx.'],
  ['🛡 Sin repetidos', 'Cada comprobante aparece UNA sola vez en el libro del año. Cada bajada reemplaza el mes completo; si el mismo comprobante quedara en dos filas (por ejemplo «🟡 No anotado» en octubre y aceptado en noviembre, o en diciembre y aceptado en enero del año siguiente), queda solo la aceptada / la más reciente y se anota en 🩺 Registro. Las «🟡 No anotadas» nunca suman en los totales (libro, liquidación ni «Compras y ventas del grupo»). Se apaga en ⚙️ Opciones.'],
  ['⏰ Automático', 'Encendido, todos los días a la hora elegida baja el mes en curso (del 1 a hoy). El MES ANTERIOR también se baja cada día del 1 al 7 (facturas que llegan tarde) y se repasa los días 14, 25 y el último del mes (propuesta y aceptado para declarar); ambos se cambian en ⚙️ Opciones. Cada bajada REEMPLAZA el mes en el libro: nunca quedan compras ni ventas repetidas, y lo reemplazado o quitado en SUNAT desaparece. Si GitHub falla, usa Apps Script; y si un día no corrió, GitHub lo lanza a las 3:43 am como respaldo. Se apaga en ⚙️ Configuración → ⏰.'],
  ['↩️ Deshacer un mes', 'Muestra lo que se va a borrar y pide confirmación: la carpeta del mes va a la papelera de Drive (30 días) y sus filas salen del libro.'],
  ['Seguridad', 'Las claves se guardan en Propiedades del script, nunca en la hoja ni en GitHub. El robot de GitHub usa una llave de un solo uso (8 horas) ' +
    'y en su registro solo aparecen cantidades. Los archivos quedan solo en Drive.'],
  ['Si algo falla', '🩺 Estado y registro muestra lo último que pasó. ⚙️ Configuración → 🧪 Probar conexión revisa GitHub, la aplicación web y las claves.'],
  ['🔧 Tareas de mantenimiento', '⚙️ Configuración → 🔧 Tareas de mantenimiento… corre desde la hoja las mismas tareas que el soporte puede correr a distancia: revisar que la puerta responde, 🧮 armar las liquidaciones de un año con lo ya descargado (rehace también el diseño de las pestañas), 🩺 un diagnóstico de la liquidación (solo mira), o ⬇️ descargar un mes con GitHub (empresas activas, con la validez encendida; vacío = mes anterior). No borra ni mueve nada.']
  ['📸 Copiar como imagen', 'Seleccione filas o celdas (también sueltas, con Ctrl) y use el menú → 📸 Copiar selección como imagen. Sale una vista previa con los colores de la hoja, el encabezado y el TOTAL al pie (de las columnas con importes); toque 📋 Copiar imagen y pegue con Ctrl+V en WhatsApp, el correo o Word. Puede quitar columnas, poner un título, una 📝 nota arriba o abajo, una columna 💬 Observación para escribir algo en cada fila (no cambia la hoja), o bajarla como PNG. Con la ventana abierta, seleccione otras filas y toque 🔄. Si el navegador no deja copiar directo: clic derecho sobre la imagen → «Copiar imagen». Está en TODAS las hojas del grupo; se apaga con «🔕 Apagar esta opción» (abajo en la ventana) y se enciende desde el mismo menú. Solo lee: no cambia la hoja.'],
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
