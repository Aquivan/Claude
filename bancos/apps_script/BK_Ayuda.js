/**
 * 🏦 Bancos · Grupo — BK_Ayuda.js: pestaña 📖 Ayuda, en palabras simples.
 * Toda función nueva se explica aquí (regla del proyecto).
 */
var BK_AYUDA_ = [
  ['¿Qué hace esta hoja?', 'Junta los estados de cuenta de TODOS los bancos y empresas del grupo. Un robot lee cada PDF (también los escaneados) o Excel/CSV del banco, ' +
    'comprueba que cuadre como lo haría un contador y deja aquí los movimientos ordenados, con un resumen del año por cuenta.'],
  ['1. ¿Dónde pongo los estados de cuenta?', 'En Drive, carpeta «🏦 Estados de cuenta» (menú 🏦 Bancos → 📁 Abrir la carpeta). Dos formas: ' +
    'a) soltarlos en «📥 Entrada», sin ordenar; b) guardarlos en Empresa / Año / Banco (ej. EMPRESA A / 2026 / BCP). Sirven PDF con texto, PDF escaneados, Excel (.xlsx, .xls), CSV, la página web del banco (.htm) y los .zip que manda el BCP (se lee lo de adentro). ' +
    'Un PDF con varios meses seguidos (enero a agosto en un solo archivo) se separa solo: cada mes sale en su renglón y con su cuadre.'],
  ['2. ¿Cuándo se leen? (todo solo)', 'No hay que hacer nada: suelte los archivos en 📥 Entrada. ⏰ El robot revisa la carpeta cada «cadaHoras» (⚙️ Config: 1, 2, 3, 4, 6, 8, 12 o 24; por defecto 2) ' +
    'dentro del «horario» (por defecto 7-19, hora de Lima; 0-24 = todo el día). 👀 Si guarda el token de GitHub (menú 🔑), además la hoja mira la carpeta cada 15 minutos y, apenas termina de subirse algo nuevo, ' +
    'llama al robot sin esperar las horas (⚙️ Config → vigilar). Si hay muchos archivos, el robot sigue tanda tras tanda hasta terminar. Al terminar, las pestañas se ponen al día y 📂 se ordena solo (ver 7). ' +
    'Al momento: menú 📥 Leer ahora. Solo se leen los archivos nuevos o cambiados; si no hay nada nuevo, no gasta nada. Apagar lo automático: ⚙️ Config → automatico = NO.'],
  ['3. ¿Cómo sabe de qué empresa es?', 'Por la carpeta (Empresa / …). Si está en 📥 Entrada: por el número de cuenta (si ya se leyó antes), por el RUC que trae el estado de cuenta, por la contraseña del PDF (los bancos ponen el RUC del cliente: si se abrió con el RUC de una empresa, es de ella) o, si no trae RUC (BanBif), por el NOMBRE de la empresa en la cabecera (sin fijarse en «E.I.R.L.», «S.A.C.»…; aguanta letras mal escaneadas como «C0MERCIAL» con cero, espacios de más o de menos; si en la cabecera no está, lo busca en el resto de la página pero nunca en los movimientos; si salen dos empresas distintas, no adivina). Las cuentas del Banco de la Nación (detracciones) se reconocen por la «Cuenta BN» que SUNAT tiene en la hoja Detracciones · Grupo. Y si aun así no se sabe, 🤖 la IA lee la primera página, dice quién es el titular y a cuál de sus empresas corresponde (aunque el nombre esté en otro orden o mal escrito); solo vale si esa empresa está en su lista (⚙️ Config → iaEmpresa, necesita la clave de IA del menú 🔑). En 📂 Archivos, los reconocidos por la IA llevan 🤖 y los que siguen sin empresa muestran el titular leído, para que sepa de quién es. Si el titular NO es de su lista (p. ej. la cuenta de detracciones de una persona), la hoja lo anota sola en la pestaña 🏢 Empresas extra con el RUC en amarillo: escriba ahí su RUC y en unos 15 minutos (o al instante con 🔄 Rehacer pestañas) esos estados de cuenta quedan con su empresa y se ordenan a su carpeta, sin volver a leerlos; si no es del grupo, borre la fila. Si alguno queda «⚠️ Sin empresa», arrástrelo UNA vez a la carpeta de su empresa: la hoja lo nota sola en la siguiente puesta al día (sin volver a leerlo) y recuerda esa cuenta para los que vengan. ' +
    'Las cuentas quedan en ⚙️ Config → «🏦 Cuentas conocidas»; si una quedó en otra empresa, corrija ahí y use 🔁 Volver a leer TODO.'],
  ['4. ¿Qué significa ✅ ⚠️ ❓ ❌ ⬜?', '✅ Cuadra: saldo anterior + abonos − cargos = saldo final, el saldo fila por fila coincide y los totales del banco también. ' +
    '⚠️ Diferencia: algo no cuadra (dice cuánto y en qué página): revise el PDF. ❓ Sin saldo: el banco no trae saldos para comprobar. ' +
    '❌ No se pudo leer (por ejemplo, contraseña). ⬜ Falta el estado de cuenta de ese mes. ' +
    '⏭️ No es estado de cuenta: cronogramas, cartas, estados financieros, informes… que estaban en la carpeta. Solo se listan en 📂 Archivos (al final) y no se suman a nada.'],
  ['5. Pestañas', '🏠 Panel: tarjetas y el cuadro del año (qué meses faltan o no cuadran). 🏢 General: saldo final, abonos, cargos o neto de cada cuenta y mes, con subtotal por empresa y total del grupo (por moneda). ' +
    'En 🏢 General, «Detalle = Solo empresas» muestra el CONSOLIDADO: una fila por empresa con todos sus bancos y cuentas juntos. ' +
    'Si a una suma le falta el estado de cuenta de alguna cuenta ese mes, la celda sale en amarillo y al pasar el mouse dice cuál falta. ' +
    '🔎 Movimientos: todos los movimientos con filtros. Las columnas van en 3 bloques de colores: 📄 azul = lo que dice el estado de cuenta (fecha, descripción, N° operación, cargo, abono, saldo, página); 🏷️ gris = lo que agrega la hoja (empresa, banco, cuenta, moneda, tipo, RUC, avisos), que se pliega con ➖/➕ arriba de las columnas; 🔗 verde = el cruce, que se muestra u oculta con el menú 👁️ Mostrar / ocultar la columna 🔗 Cruce (⚙️ Config → verCruces). Los libros de Drive van igual. 📂 Archivos: cada archivo leído con su estado y enlace. 🩺 Registro: qué hizo el robot con cada archivo.'],
  ['6. Libros por empresa y año', 'En la carpeta de cada empresa y año queda el libro «🏦 Bancos EMPRESA AÑO»: 📅 Resumen (arriba el consolidado de todas las cuentas de la empresa, por moneda y en soles; ' +
    'luego cada cuenta: saldo inicial, abonos, cargos, ITF, comisiones y saldo final de enero a diciembre), ' +
    'una pestaña por cuenta con sus movimientos y subtotal de cada mes, y ⚠️ Por revisar. Se rehacen solos (⚙️ Config → libros) o con el menú.'],
  ['7. 📂 Ordenar Entrada y repetidos', 'Se hace SOLO después de cada lectura (⚙️ Config → ordenarAuto = SI): queda anotado en 🩺 Registro con cada archivo y a dónde fue, y «↩️ Deshacer el último ordenar» lo regresa. Con el menú se hace al momento. Mueve lo ya leído de 📥 Entrada a Empresa / Año / Banco. La carpeta de una empresa se crea sola cuando llega su primer estado de cuenta (no se crean de antemano); las carpetas de empresa que están vacías (sin ningún archivo) salen en la lista para ir a la papelera. En la misma lista salen los 📑 repetidos (ver 10): la otra copia del mismo formato va a la papelera de Drive ' +
    'y el de otro formato a la subcarpeta «📑 Otros formatos» junto al principal. Primero muestra la lista y pregunta; «↩️ Deshacer el último ordenar» los regresa (y los saca de la papelera).'],
  ['7b. ¿Por qué un archivo se queda en 📥 Entrada?', 'Solo se mueven los ya leídos con empresa reconocida. Use 📥 Leer ahora: si no hay nada nuevo, ordena al momento lo que falte y dice por qué se queda cada uno: ⏳ aún no se lee · ❌ no se pudo leer · ⏭️ no es estado de cuenta · ⚠️ sin empresa (arrástrelo una vez a la carpeta de su empresa). Las cartas o avisos del banco que vienen pegados al final del estado de cuenta (tarifario, comunicados) ya no cuentan como otro documento: el archivo es un solo estado de cuenta.'],
  ['7c. ✏️ Nombre de cada archivo', 'Cada estado de cuenta se renombra solo con lo que leyó el robot: «2026-03 · BCP · S · 1234 · EMPRESA A.pdf» = año-mes, banco, moneda (S = soles, US$ = dólares; en el Banco de la Nación dice «Detracciones»), los últimos 4 números de la cuenta y la empresa. Si el PDF trae varios meses: «2026-01 a 2026-03 · …». Así, dentro de cada carpeta quedan de enero a diciembre. Se hace al ordenar (lo que sale de 📥 Entrada) y con lo nuevo que llega directo a la carpeta de su empresa; lo que ya estaba ordenado, con el menú «✏️ Renombrar estados de cuenta» (muestra la lista antes). No se renombra lo que no es estado de cuenta, lo que no se pudo leer ni lo que sigue sin empresa. Si dos quedan iguales en la misma carpeta, el segundo lleva «(2)». No se vuelven a leer. El nombre original queda como nota en 📂 Archivos (columna Archivo) y «↩️ Volver a los nombres de antes» los regresa todos (y pone renombrar en NO). ⚙️ Config → renombrar = NO lo apaga.'],
  ['8. PDF con contraseña', 'Menú 🔐 Guardar contraseñas de los PDF. Se prueban todas, además del RUC de cada empresa (los bancos suelen poner el RUC como contraseña: así se abren solos). Se guardan en el proyecto, no en la hoja. ' +
    '🔓 Cuando el robot logra abrir un PDF con contraseña, lo deja SIN contraseña en el mismo archivo de Drive (mismo nombre, misma carpeta, mismos enlaces): ya lo puede abrir directo. Cada uno queda anotado en 🩺 Registro. Drive guarda la versión con contraseña: menú 🔐 Volver a poner la contraseña los deja como los mandó el banco. Apagar: ⚙️ Config → desbloquear = NO.'],
  ['9. ¿Cómo lee el robot?', 'Primero el texto del PDF (exacto). Las páginas escaneadas, con OCR (RapidOCR, modelos PP-OCR de PaddleOCR) y enderezando si están torcidas. ' +
    'Si el PDF trae los títulos de las columnas como imagen (Interbank), solo esos títulos se leen con OCR y los montos siguen saliendo del texto. ' +
    'Si no cuadra, prueba otra forma: OCR de todo, luego Docling (si se enciende) y por último la IA (apagada por defecto). Se queda con la lectura que cuadra. ' +
    'Ya probado con estados de cuenta reales de BCP (PDF y .zip), BBVA, BanBif, Banco de la Nación (también escaneados), Interbank y Scotiabank (escaneado). ' +
    'Un PDF con varios meses se separa solo, un mes por renglón. Los Excel armados a mano juntando meses no son del banco: suba el original.'],
  ['10. Repetidos', 'Si dos estados de cuenta de la misma cuenta se cruzan en fechas, los movimientos repetidos se marcan y no se suman dos veces. ' +
    '📑 Si el MISMO estado de cuenta está en dos archivos (se subió dos veces, o el mismo mes en PDF y en Excel), se usa uno solo: el que ✅ cuadra; si los dos cuadran, el PDF leído con texto. ' +
    'Se reconoce por la empresa, el banco, la moneda, la cuenta (con o sin guiones es la misma) y casi los mismos movimientos. El otro sale en 📂 Archivos como «📑 Repetido» y no se suma en nada. ' +
    'Con 📂 Ordenar (pregunta antes): si es otra copia del mismo formato, a la papelera; si es de otro formato, a «📑 Otros formatos». Nunca se borra nada sin preguntar. Apagar: ⚙️ Config → mismos = NO.'],
  ['11. ¿Es seguro?', 'Los archivos no salen de su Drive salvo hacia el robot mientras los lee. En GitHub (público) solo quedan números como «3 archivos, cuadran 3»: nada de nombres, cuentas ni montos.'],
  ['12. 👥 Grupos de empresas (opcional)', 'Para ver juntas solo algunas empresas: menú 🏦 Bancos → 👥 Grupos de empresas. Escriba el nombre del grupo en la celda amarilla y marque ☑ sus empresas; luego 🔄 Rehacer pestañas. ' +
    'El grupo sale como «👥 Nombre» en el filtro Empresa del 🏠 Panel, del 🏢 General (con su TOTAL) y de 🔎 Movimientos. Una empresa puede estar en varios grupos. ' +
    'Quitar un grupo: borre su nombre. Apagar: ⚙️ Config → grupos = NO. No cambia ningún dato: solo es una forma de mirar.'],
  ['13. 💱 Total en soles', 'Para sumar cuentas en soles y en dólares, en 🏢 General (Ver = Saldo final) y en el 📅 Resumen de cada libro sale una fila «≈ … en S/»: los saldos en dólares se convierten con el tipo de cambio SBS ' +
    'del último día hábil de cada mes (lo publica el BCRP; ⚙️ Config → tcCierre = compra, lo usual para saldos en bancos, o venta). Debajo se ve el tipo de cambio usado. ' +
    'Para corregir uno: menú 💱 Tipo de cambio de cierre. Apagar: tcCierre = NO (se ven soles y dólares por separado, como antes).'],
  ['14. 🔗 Cruces (segunda etapa)', 'Cada movimiento del banco se busca en otras hojas del grupo, que solo se leen: Detracciones · Grupo (lo que nos depositaron y lo que pagamos), ' +
    'Declaraciones · Grupo (pagos a SUNAT, primero por N° de operación) y ⚡ Kontaflux (ventas cobradas y compras pagadas, por el total, el total menos la detracción o menos la retención 3 %). ' +
    'En 🔎 Movimientos la columna «🔗 Cruce» dice ✅ con qué se cruzó, 🟡 si hay varias posibilidades o ⬜ si no tiene pareja (filtro «🔗 Cruce» en B4). ' +
    'En la pestaña 🔗 Cruces: resumen por empresa y año, lo 🟡 por elegir (escoja en la lista «Elija»; se guarda solo) y lo que está en Detracciones o Declaraciones y no apareció en el banco. ' +
    'Corre solo tras cada lectura y con el menú 🔗 Cruzar ahora. Las hojas se buscan solas en su Drive (o ponga su enlace en ⚙️ Config). Deshacer: menú 🗑️ Quitar cruces. Apagar: ⚙️ Config → cruces = NO.'],
  ['15. 🏢 Empresas: agregar o cambiar una empresa (una sola vez, para todas las hojas)', 'Menú 🏢 Empresas → ➕ Agregar o cambiar empresa (está en TODAS las hojas: Bancos, SIRE, Cobranzas, Kontaflux, Detracciones, Guías, Honorarios, Notificaciones, Retenciones y Vouchers). ' +
    'Escriba una sola vez: RUC, usuario y clave SOL, credencial SIRE (client id y secret, si tiene), nombre corto, qué bajar (compras, ventas o ambos) y desde qué mes. La razón social la trae el robot de SUNAT. ' +
    'Al 💾 Guardar, el robot: prueba la clave en SUNAT (si no la acepta, no guarda nada), agrega la empresa a la lista cifrada del grupo (todas las hojas se ponen al día solas en unos minutos), guarda la clave en GitHub (SUNAT_CLAVES y, de respaldo, en el Environment de la empresa) y pone al día la copia que usan Detracciones, Notificaciones y Kontaflux. La ventanita muestra ✅/❌ de cada paso. ' +
    'En los dos sentidos: si cambia una clave directamente en GitHub, la hoja lo nota sola cada hora (o al momento con «🔄 Traer cambios de GitHub ahora») y vale el cambio más reciente. Al elegir una empresa, la ventanita muestra la clave tapada (••••12), cuándo y dónde se cambió por última vez. ' +
    'Para cambiar solo una cosa (p. ej. la clave), deje vacío lo demás. «⏸️ Desactivar» deja de bajarla sin borrarla (y «▶️ Volver a activar» la devuelve). ' +
    'Una sola vez hace falta el permiso EMPRESAS_TOKEN en GitHub (las instrucciones están en el README de bancos). Las claves nunca quedan en una celda ni en el registro de GitHub: viajan cerradas con una llave.'],
  ['16. 🔑 Claves de IA (una vez, para todas las hojas)', 'Menú 🏢 Empresas → 🔑 Claves de IA (en TODAS las hojas). Elija la IA (Gemini, NVIDIA, Groq, OpenRouter, Qwen, Mistral, OpenAI, Claude, DeepSeek, Grok… o «➕ Otra IA», cualquiera compatible con OpenAI: nombre, dirección y modelo), pegue la clave y 💾 Probar y guardar: se prueba antes (si la IA no la acepta, no se guarda) y todas las hojas la toman solas en unos minutos, en el lugar donde cada una ya la buscaba. ' +
    'Las claves que ya tenía en alguna hoja aparecen solas (no hay que volver a escribirlas). Si cambia una clave con el menú 🔑 viejo de una hoja, ese cambio también pasa a todas. Cada clave se ve tapada (••••1234) con fecha y dónde se cambió; ✏️ Cambiar, 🗑️ Quitar (de todas las hojas) y ↩️ Deshacer (vuelve la anterior). ' +
    'Las de pago empiezan ⏸️ apagadas. ⬆️ cambia el orden (la primera encendida es la de por defecto). En Cobranzas y Vouchers se puede elegir la ⭐ IA de esa hoja: la usa la función que no tenga otra elegida. ' +
    'Respaldo en GitHub: secreto IA_CLAVES (una línea por clave, «gemini AIza…»); si lo cambia allá a mano, la revisión de cada hora lo trae. Si la hoja central no responde, cada hoja sigue con la última clave que tenía.'],
  ['Palabras', 'OCR: leer texto de una imagen. ITF: impuesto a las transacciones financieras. Abono: entrada de dinero. Cargo: salida. Saldo final: con cuánto cerró el mes.']
];

function BK_hojaAyuda_() {
  var h = BK_hoja_(BK_.H_AYU);
  h.clear();
  h.getRange(1, 1, 1, 2).merge().setValue('📖 Ayuda — 🏦 Bancos · Grupo').setBackground(BK_.C.titulo).setFontColor('#fff').setFontWeight('bold').setFontSize(14);
  h.getRange(2, 1, BK_AYUDA_.length, 2).setValues(BK_AYUDA_).setWrap(true).setVerticalAlignment('top');
  h.getRange(2, 1, BK_AYUDA_.length, 1).setFontWeight('bold').setFontColor(BK_.C.tinta).setBackground(BK_.C.claro);
  h.setColumnWidth(1, 230); h.setColumnWidth(2, 820);
  h.setHiddenGridlines(true);
}

function BK_menuAyuda() {
  BK_hojaAyuda_();
  BK_ss_().setActiveSheet(BK_ss_().getSheetByName(BK_.H_AYU));
}
