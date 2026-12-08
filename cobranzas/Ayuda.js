/**
 * ❓ Centro de ayuda — el MISMO contenido, ordenado por temas, en tres lugares:
 *   • la hoja (menú 💼 Cobranzas / 🧠 Asistente IA → ❓ Ayuda): ventana con índice y buscador (AyudaVista.html);
 *   • Telegram: /ayuda (botones por tema) y /ayuda <tema>;
 *   • WhatsApp: «ayuda temas» (lista numerada) y «ayuda 3» o «ayuda guías».
 * Escrito para alguien que NUNCA usó el sistema: qué hace cada cosa, cómo se usa paso a paso y qué significan las
 * palabras técnicas. ⚠️ Cada función nueva que se agregue al sistema debe sumarse aquí (ver PROYECTOS.md).
 * Formato del texto: **negrita**, líneas que empiezan con «• » son viñetas, «1. » pasos. Prefijo AYU_.
 */

var AYU_SECCIONES_ = [
  { id: 'inicio', e: '👋', t: 'Empiece aquí: qué es este sistema', p: [
    'Es un conjunto de **hojas de Google** y **asistentes** que trabajan juntos para el grupo de empresas. Usted pregunta o manda documentos; el sistema busca, cruza y propone. **Nada importante se hace sin su ✅**.',
    '**Las hojas** (cada una en su propio archivo de Google Sheets):',
    '• 💼 **Cuentas por Cobrar y Pagar**: qué nos deben, qué debemos y con qué voucher se pagó cada factura.',
    '• 🧾 **Sistema de Vouchers**: cada constancia de depósito o transferencia, con su imagen y sus datos (los lee la IA).',
    '• 🚚 **Guías de Remisión**: arma y emite las guías de traslado (en Quesito o en SUNAT).',
    '• 🧾 **Retenciones**, 🏦 **Detracciones**, 🧑‍💼 **Honorarios**, 📬 **Notificaciones SUNAT** y ⚡ **Panel SIRE**: lo que se baja de SUNAT, ordenado por empresa.',
    '**Los asistentes**:',
    '• 🤖 **Telegram** y 📲 **WhatsApp**: pregunte con sus palabras (o con voz), mande fotos y PDF, pida guías y retenciones.',
    '• 🧠 **Asistente IA** dentro de las hojas: chat, auditoría y conciliación con inteligencia artificial.',
    '• ⚙️ **Robots** (en GitHub): entran a SUNAT, SIRE y Quesito a bajar o llenar datos, solos o cuando usted los pide.',
    'Si no sabe por dónde empezar: escriba su pregunta en Telegram o WhatsApp tal como se la diría a una persona.'
  ] },
  { id: 'cobranzas', e: '💼', t: 'Cuentas por Cobrar y Pagar (la hoja)', p: [
    'Muestra, por empresa, **cada factura** de ventas (por cobrar) y de compras (por pagar), cuánto se pagó, con qué voucher y cuánto falta. Los datos vienen del SIRE de SUNAT y del Sistema de Vouchers.',
    '**Menú 💼 Cobranzas**:',
    '• 🔄 **Actualizar ahora**: vuelve a calcular todo con los datos más recientes. También corre solo.',
    '• 🎚 **Modo de cruce**: cómo se juntan facturas y pagos. 🟢 **Solo referenciados** = solo lo que el voucher dice claramente (lo más seguro) · 🔵 **Estricto** = además los montos exactos · 🟡 **Inteligente** = además sugerencias que usted revisa.',
    '• 🔁 **Cambiar Original ↔ Foto**: escriba «cambia el último a foto» o «pasa Originales 2705 a fotos» (y confirme). Si aún no se procesó, el archivo pasa a la otra carpeta de entrada; si ya se procesó, se vuelve a procesar en la otra pestaña y lo escrito a mano (RUC, facturas, empresa, revisado) se repone solo. También en el menú 🧠 Asistente IA y en el portal (visor y 📥 Pendientes).',
    '• 📌 **Tablero fijo**: /tablero (o 📌 Tablero fijo en el Menú) deja arriba del chat una tarjeta con lo que vence en los próximos 7 días; se actualiza sola cada hora.',
    '• 📨 **Estado de cuenta de un proveedor o cliente (Telegram)**: escriba «estado de cuenta empresa e» (o /cuenta y el nombre o RUC; o 📋 Menú → 💰 Cobranzas → 📨 Estado de cuenta). Si hay varios con ese nombre, elija con un botón. Verá el saldo, los totales por tipo (facturas, notas de crédito y débito, retenciones, detracciones, pagos, devoluciones…) y las facturas pendientes, con filtros en botones: 🏢 empresa, 📅 periodo (todo, este año, últimos 3 meses, mes anterior, este mes), 👁 vista (📋 Resumen, 📑 Por tipo, 🔎 Detallado por fecha) y 💱 moneda. Y se lo mando como 📄 PDF (formal, para enviar), 🖼 Imagen (1.ª página, para reenviar por WhatsApp), 📋 Texto (para copiar) o 📊 Excel. Es el mismo estado de cuenta de la 🧩 Mesa de conciliación (lo guardado). Con **🪟 Ver en Mini App** se abre la Mesa dentro de Telegram, directo en el estado de cuenta de ese proveedor (con ⬇ PDF, 🖼 Imagen, 🖨 Imprimir y copiar); ✖ Cerrar la cierra.',
    '• 📚 **Escaneo de varios vouchers en 🧾 Procesar documento**: «Un voucher con su factura» registra solo la página del voucher. Si el PDF trae varios vouchers (o la IA solo pudo leer la 1.ª página), el resumen ofrece **📚 Son varios vouchers** (Telegram y WhatsApp): el PDF va entero a la hoja de Vouchers, que lee cada página.',
    '• ⏰ **Aviso de hojas sin actualizar** (aviso 🩺 Fallas): cada hora se revisa la «Última actualización» de Honorarios, Retenciones, Detracciones, Notificaciones y SIRE (más de 2 días) y Declaraciones (más de 40); si alguna se quedó, le llega una vez al día por Telegram con el enlace y cómo reactivarla (⏰ Activar actualización diaria).',
    '• ✖ **/cancelar** (o *detener*, *parar*; en WhatsApp: *cancelar*): detiene TODO lo pendiente suyo: la pregunta «¿De quién son?» (no se registra), el resumen de 🧾 Procesar documento, el robot que baja un archivo grande y los archivos suyos que siguen en la cola de Vouchers (van a la papelera de Drive, 30 días; también si el robot les está reduciendo el peso). Lo que ya se registró en la hoja se quita con ↩️ Deshacer. La tarjeta «¿De quién son?» también tiene ✖ Cancelar, y 🧹 /olvidar cancela lo pendiente.',
    '• ⏳ **Avance en vivo**: al registrar vouchers por Telegram sale UN mensaje que se actualiza solo (🕐 en cola → 🗜 reduciendo peso → ✍️ reversos → 📖 leyendo pág. x de N con los vouchers nuevos → ✅) y al terminar se convierte en el 📋 Resultado, con ↩️ Deshacer, 💬 ¿A qué facturas corresponden? y 🔎 Identificar RUC. Los archivos grandes muestran los MB que se van bajando. En WhatsApp (no deja editar mensajes) llegan avisos solo en los pasos importantes. Lo que ya vio en su resultado no se repite en el aviso de cada hora.',
    '• ⚡ **SIRE rápido directo** (Telegram y WhatsApp): el «⚡ SIRE rápido» ya no espera a GitHub: el bot se lo pide a la hoja «Descarga Sire completa», igual que su menú «⚡ Actualizar SIRE directo de SUNAT (sin GitHub)» (segundos), todas las empresas a la vez. Usa las credenciales del SIRE directo guardadas en esa hoja; la empresa que no las tenga, o el mes que SUNAT tarde más de ~4 min, se pide por GitHub como antes y el bot lo dice. Apagar: «sire directo: no» · encender: «sire directo: sí».',
    '• 🧾 **Comprobantes rápido (prueba, aparte de la descarga diaria)**: un robot de GitHub («Comprobantes rápido») baja el **XML** y los **datos (JSON)** de las facturas de COMPRA de un mes por la vía rápida de SUNAT (la misma que usa Darwin IA, con las credenciales API de cada empresa), **arma el PDF solo con los datos (JSON)**: bases, IGV (calculado cuando SUNAT lo deja en 0, y lo dice), ítems, guías relacionadas y su código QR (opción «mixto»: con los montos, QR y valor resumen del XML), y lo guarda en su Drive: «🧾 Comprobantes SUNAT (XML · JSON · PDF)» / empresa / año / «Compras AAAAMM», con un resumen.csv. No repite lo que ya está. El PDF lo arma el robot con los datos de SUNAT (no es el PDF del emisor); su código QR lleva RUC del emisor, tipo, serie, número, IGV, total, fecha y documento del cliente. Nada queda en GitHub. Para borrarlo: mandar esa carpeta a la papelera.',
    '• ⬇ **Menú de descargas** (Telegram: /descargar o el botón ⬇ Descargar; WhatsApp: «descargar»): SIRE completo, SIRE rápido, Retenciones, Honorarios, Detracciones, Buzón y 🔎 un comprobante; abajo ⏳ En curso (con 👁 Seguir y ⏹ Cancelar), 🔁 Reintentar fallidas (las de las últimas 48 h, vuelve a correr solo lo que falló) y 🕘 Últimas 10. El periodo se elige en un **📅 calendario**: ◀ ▶ cambian de año, un mes o «Varios meses» (toque el primero y el último); ✅ = mes ya bajado desde el bot. El avance muestra barra, %, lo que falta (según cuánto tardaron las últimas) y los botones 🔄 Actualizar y ⏹ Cancelar. En WhatsApp va con números. Volver al menú de antes: «menú de descargas: no» (y «sí» para el nuevo).',
    '• ⏳ **Avance en vivo de 🧾 Procesar documento y de los robots**: en Telegram, el mensaje «🧾 Leyendo…» muestra cada paso con su tiempo (leer con IA, buscar en las hojas, releer el N° de operación). Las descargas de SUNAT pedidas por Telegram (y sus reintentos) editan el mensaje «Descarga pedida» cada minuto: cada empresa con ✅ / ⏳ (y el paso en que va) / ❌, y una barra de avance. 🔎 Analizar ya mostraba sus pasos.',
    '• 🗜 **Reducir peso (Telegram y WhatsApp)**: al registrar un voucher, en «¿De quién son?» toque **🗜 Reducir peso** (WhatsApp: en la lista, o escriba *reducir*). Antes de leerlo, el robot de la hoja de Vouchers recorta los bordes y comprime. Si lo toca otra vez queda «🗜✂️ + blancos ✅»: además recorta los espacios en blanco alrededor de lo impreso o escrito (WhatsApp: escriba *recortar*). Una tercera vez lo apaga. Los PDF de más de 45 MB se comprimen solos.',
    '• 📝 **Libreta dentro de Telegram** (/libreta): botón «📝 Abrir libreta» que abre una tabla de celdas aquí mismo en Telegram, sin salir del chat ni iniciar sesión (el botón lleva una llave de su chat). Escriba, pulse 💾 Guardar y ciérrela: al volver a abrirla sigue igual. Se guarda en una pestaña «📝 Libreta <nombre>» de la hoja de Cobranzas; no se descarga nada. Por WhatsApp, «libreta» manda el mismo enlace (se abre en el navegador).',
    '• 🤔 **Si su mensaje puede ser dos cosas, el bot le pregunta** (Telegram y WhatsApp): por ejemplo «Excel de vouchers procesados…» puede ser el 📊 reporte en Excel o la 📋 lista de procesados; el bot muestra las opciones (botones en Telegram, números en WhatsApp) y hace la que usted elija. Los mensajes claros van directo. Apagar: «preguntar si hay duda: no» · encender: «preguntar si hay duda: sí».',
    '• 📊 **Reporte de vouchers en Excel con imágenes** (Telegram y WhatsApp): pídalo escribiendo normal, por ejemplo «mándame los vouchers del 01/11 al 30/11», «vouchers de REQUINA de octubre, columnas A hasta O» o «todo el bloque del archivo 27-11-26 Kathy». Filtros: fechas, proveedor o beneficiario (nombre o RUC), empresa, nombre del archivo, pestaña (Originales / Fotos) y columnas (A:O, «hasta Anotación» o todas). Un robot arma el Excel con la foto de cada voucher dentro de su celda (de la foto o la página del PDF original) y lo manda al chat en unos minutos; queda en Drive «Reportes de vouchers» 30 días. Hasta 5000 vouchers por reporte; si el Excel pasa de 45 MB, el robot lo manda por la vía de la app de Telegram (hasta 2 GB); por WhatsApp, si pasa de 30 MB, llega el enlace de Drive. La hoja de Vouchers solo se lee. El bot siempre confirma «📊 Pedido enviado al robot» (o el motivo si no pudo); si no llega esa confirmación, el pedido no salió. Si un voucher no trae imagen, su celda dice por qué (por ejemplo «no encontré el archivo en Drive»: el archivo se borró o cambió de nombre).',
    '• 📥 **Archivos de más de 20 MB por Telegram**: Telegram no deja a los bots bajar más de 20 MB, así que un robot de GitHub lo baja por la vía de la app (hasta 2 GB) con las claves de my.telegram.org (secretos TG_API_ID y TG_API_HASH). Le respondo «📥 lo baja un robot» y en unos minutos aparece la tarjeta de siempre «📎 Recibí… ¿Qué hago?». Como voucher, si pasa de 45 MB la hoja de Vouchers lo comprime sola. «Procesar documento» y «Analizar» solo funcionan hasta ~45 MB. Si el robot falla, se lo digo: mándelo por WhatsApp o Drive. Si olvida las claves: my.telegram.org → Development Tools.',
    '• ⏱ **Última ejecución y 🗑 deshacer una tanda (Telegram)**: **/ultima** (o 📋 Menú → ⏱ Última ejecución) muestra la última vuelta de la hoja de Vouchers: hora, duración, si terminó, se pausó por tiempo o Google la cortó, qué archivo, cuántos vouchers, qué IA leyó y el desglose de tiempos, y las vueltas anteriores. Los administradores tienen **🗑 Deshacer una tanda** (en 📋 Menú, en el resultado de «Procesados», dentro de ⏱ Última ejecución, escribiendo «deshacer tanda», o en la hoja: 💼 Cobranzas → 📋 Vouchers procesados → 🗑 Deshacer una tanda): elige una tanda (las filas seguidas de un mismo archivo; si un PDF se procesó dos veces, salen las dos por separado), ve qué se va a borrar y confirma. Se borran sus filas con las imágenes y, si no queda otra tanda con ese nombre, el archivo va a la papelera de Drive (30 días). No se hace mientras la hoja de Vouchers está procesando.',
    '• 🩺 **Avisos de fallas del sistema (Telegram)**: cada hora el bot revisa el 🩺 Registro técnico y le avisa solo lo que necesita atención: un proceso que terminó con error, uno que Google cortó (empezó y no terminó), vouchers con error o que ninguna IA pudo leer, «procesar al instante» de WhatsApp que falló y disparadores acumulados. No avisa lo normal (Gemini saturado cuando el respaldo sí leyó). Viene prendido para los administradores; se apaga o prende en **🔔 Mis avisos → 🩺 Fallas del sistema** o con el botón **🔕 No avisarme fallas** del mismo aviso. De noche no avisa: llega a la mañana.',
    '• 📥 **Saldos iniciales y facturas fuera de SIRE**: 🧩 Mesa → 📥 Saldos iniciales (o 💼 Cobranzas → 📥 Saldos iniciales). Para las facturas que quedaron PENDIENTES antes del corte (año anterior) y las que no están en el SIRE. Pegue o suba el Excel del análisis de cuenta de Contasis (u otro programa): reconoce las columnas solo y deja fuera lo cancelado; o elija del SIRE lo de antes del corte; o escriba una. Siempre muestra la vista previa antes de guardar. Entran como cualquier factura (Cobranzas, Mesa, Estado de cuenta, Telegram) con la marca 📥; lo pagado antes del corte va como «Pagado antes del corte» y no se descuenta dos veces. Si después llega en el SIRE, no se duplica.',
    '• 🔎 **Consultar un comprobante en SUNAT**: diga o escriba en Telegram «consulta en SUNAT la factura F001-10892 de LACTEOS SUR para EMPRESA E» (o /comprobante RUC F001-10892 EMPRESA E; también con audio 🎤). El robot entra a SUNAT con la clave SOL de esa empresa, trae fecha, moneda, total y detalle, y le pregunta si la agrega a 📥 Saldos iniciales. En la Mesa: 📥 Saldos iniciales → ✍️ Una factura → 🔎 Buscar en SUNAT y llenar. Solo facturas, notas de crédito y de débito. Varias de una vez (un solo ingreso a SUNAT): en la Mesa → 📥 Saldos iniciales → 🔎 Varias de SUNAT, o en Telegram una por línea en el mismo mensaje.',
    '• 🔎 **RUC del beneficiario solo, por nombre** (encendido; 💼 Cobranzas → 🔎 RUC por nombre): en cada actualización, donde «RUC beneficiario» está vacío se pone el RUC SOLO si el nombre del voucher coincide casi al 100 % (en los dos sentidos) con el de ese RUC en sus facturas del SIRE y ningún otro se le parece; un alias guardado solo vale si también coincide. Nota en la celda con de dónde salió. ↩️ Deshacer el último completado lo quita y apaga el automático.',
    '• 🔎 **Posible retención sin factura**: en los vouchers «⏳ Sin comprobante», «Resultado» avisa «🔎 Posible retención 3% (≈ monto)» si el beneficiario (por su RUC, un alias confirmado o el mismo nombre en sus facturas del SIRE) no es buen contribuyente ni agente, el pago pasa de S/ 700 y su Empresa es agente; si no se sabe el RUC dice «🔎 Revisar retención (sin RUC del beneficiario)» y si falta la Empresa, «(falta Empresa)». Es aproximado: sin la factura no hay monto exacto.',
    '• 🧾 **Retención a mano (opcional)**: en la hoja de Vouchers, columna **Retención** (🟡 Por retener · ✅ Retenido · 🚫 No corresponde). «Resultado» lo junta con lo automático (padrón SUNAT y CRE, que se bajan una vez al día): «🟡 Por retener (marcado)», «🧾 Retenido (marcado) · CRE de SUNAT pendiente» (⚠️ si pasan 7 días sin CRE), o aviso si su marca y el sistema no coinciden. La llena solo usted (al inicio se pusieron una vez los casos claros: con CRE → Retenido, sin retención → No corresponde); el sistema no la vuelve a escribir ni la saca de otra columna. Si la borra, todo sigue automático. Para ver el cambio al instante: menú Cobranzas → 🔄 Actualizar ahora.',
    '• 🚫 **Excluir una factura o un voucher de los reportes**: en la Mesa toque el 🔍 (ficha) de la factura o del voucher → 🚫 Excluir, y elija el motivo (anulada, cancelada antes del sistema, duplicada, no es un pago…). Deja de salir en Cobranzas, la Mesa, el Estado de cuenta, Para enviar y Telegram. Para volver a incluirla: 📥 Saldos iniciales → 🚫 Excluidas → ↩️, o borre su fila en la hoja «🚫 Facturas excluidas». Para TODO lo antiguo use la fecha «Controlar documentos emitidos desde» de ⚙️ Configuración.',
    '• 🏢 **Asignar la empresa del grupo a varios vouchers**: 🧩 Mesa → ⚙ Más filtros → 🏢 Asignar empresa (o el botón del resumen de vouchers). Toma los vouchers sin empresa que se ven (o los marcados con Ctrl+clic), sugiere la empresa (💡) y la escribe en la hoja de Vouchers con su nota. Uno solo: toque el voucher → ✏️ Completar datos.',
    '• 🧮 **Al cruzar, la Mesa le pregunta**: si cruza un voucher que ya paga otra factura (o una factura que ya tiene otros pagos), le muestra 2 opciones con los montos: 🔒 «Solo lo libre del voucher» (no les quita nada a otros vouchers; lo que sobra queda a favor; se escribe en la hoja de Vouchers con el monto, ej. 01_F001-13468=276.80; también lo puede escribir usted a mano así) o ⬆ «Pagar esta primero» (por fecha; le dice a qué voucher le quita y cuánto; se escribe sin monto). Si no choca con nada, cruza directo. Para no preguntar: ⚙ Más filtros → 🧮 Al cruzar → siempre solo lo libre / siempre por fecha.',
    '• ✏️ **Cambiar un cruce desde la ficha 🔍**: en la ficha de una factura (pagos con voucher → «✏️ cambiar monto / quitar») o de un voucher (botón ✏️ en cada factura) puede fijar cuánto paga ese voucher a esa factura, ponerlo en automático (lo que alcance) o quitar el cruce. En una retención: «🔁 pasar a otra factura» la muestra en la Mesa para moverla. Nada se escribe hasta 💾 Guardar.',
    '• 🪪 **Menú en un solo mensaje (Telegram)**: /menu o el botón 📋 Menú abre una tarjeta con los botones adentro, por secciones (💰 Cobranzas, 🏛 SUNAT, 🤖 IA y lectores, 🔔 Avisos); al tocar una sección el MISMO mensaje cambia, con **← Atrás** para volver. Las respuestas (por cobrar, buzón, etc.) llegan en un mensaje aparte y el menú queda para seguir eligiendo. /lectores, /ia y /modelos funcionan igual: todo en un mensaje, con ← Atrás y 📋 Menú. Botones verdes = confirmar, rojos = borrar/cancelar, azules = principal o elegido. Si su Telegram es antiguo y no muestra estas tarjetas, verá los botones de siempre debajo del mensaje.',
    '• 🧾 **Portal de Vouchers dentro de Telegram**: en el 📋 Menú del bot, botón **🧾 Portal de Vouchers** (o escriba **/portal**): se abre dentro de Telegram, sin ir al navegador (buscar, subir con la cámara, corregir, 🔎 Identificar RUC, 🧠 IA). Entra con su usuario y PIN del portal. En WhatsApp escriba **portal** y le llega el enlace.',
    '• 🧩 **Mesa de conciliación** (también en 🧠 Asistente IA, aquí y en la hoja de Vouchers; en Telegram/WhatsApp escriba **mesa** y le llega el enlace): a la izquierda las **facturas** (una empresa o todo el grupo, por pagar o por cobrar; con saldo, todas o canceladas) y a la derecha los **vouchers** (sin aplicar, todos, aplicados o sin RUC). Toque un voucher y luego la(s) factura(s) que paga, o arrástrelo encima: aparece una **línea** (🟢 cuadra, 🟠 al voucher le sobra, 🔴 la factura ya no tiene saldo o el RUC no calza; punteada = sugerencia del sistema o de la 🤖 IA). Toque una línea para quitarla. 🖼 ve el voucher y 📄 la factura; 🧮 busca qué facturas suman exacto el voucher; 🔎 busca el RUC del beneficiario. Con **💾 Guardar** escribe en la hoja de Vouchers lo mismo que usted escribiría a mano («Tipo y Nº Doc.» y, si están vacíos, ID Beneficiario / ID Usuario, con nota en la celda) y Cobranzas se recalcula solo. Varias personas pueden usarla a la vez: si otra cambió el mismo voucher, no se pisa y se avisa. **↩️ Deshacer último guardado** vuelve atrás lo suyo (uno tras otro).',
    '• En la Mesa también: **ordenar** facturas por fecha o número y vouchers por fecha, monto u operación (en ambos sentidos); **💲 monto por línea** (toque la línea y escriba cuánto de ese voucher va a esa factura; queda como «01_F001-12=1500.00» en «Tipo y Nº Doc.»; sin monto el voucher llena las facturas en orden; si **dos vouchers pagan la misma factura**, el **más antiguo** paga primero y el siguiente solo lo que falta —también cuando uno tiene montos por línea—, y para decidirlo usted se pone el monto en la línea o se toca la línea → **💯 Que este voucher pague completo esta factura**); **📒 Análisis** (en 📊 Estado de cuenta, junto a Detallado): análisis de cuenta como el de Contasis —por proveedor o cliente, cada documento con su compromiso, sus amortizaciones (pago, retención, detracción, N/C, efectivo) con su documento y fecha, el saldo que va quedando y el mes en que se canceló; total por proveedor y total general—; «Detalle» o «Resumir» (una línea por documento); moneda: soles y dólares, solo soles o solo dólares (convierte con el tipo de cambio del documento del SIRE o, si no lo tiene, el del día más cercano); ⬇ Excel, 📋 Copiar y 🖨 Imprimir / PDF; respeta los filtros (empresa, proveedor, fechas, con saldo/todas); cada **pago va por el total de la operación** bajo la factura que pagó (si sobró, esa factura queda «pagada de más», con saldo negativo) y debajo la **devolución** del proveedor que la regulariza; «A cuenta» solo para depósitos que no pagaron ninguna factura; también en **📨 Para enviar** (botón «📒 Análisis»: con encabezado formal, conformidad, 🖨 PDF horizontal, 🖼 imagen, 📋 copiar y ⬇ Excel del proveedor).; **📨 Estado de cuenta para enviar** (en 📊 Estado de cuenta: «📨 Para enviar» o el botón de cada proveedor): formato de sistema contable con resumen del periodo, saldo inicial y final, antigüedad de saldos, facturas pendientes, movimientos con saldo acumulado y conformidad; desde/hasta, resumido o detallado; 🖨 PDF, 🖼 imagen o 📋 copiar; **📄 ver comprobante de retención / constancia de detracción** (en la 🔍 ficha de la factura y en 🧾 Retenciones; se abren en el visor con sus datos); **✏️ Completar datos** (abajo, en el voucher: empresa que paga, RUC y nombre del beneficiario y una nota, escritos en la hoja de Vouchers; se deshace con «Deshacer último guardado»); filtros **Con RUC / Sin RUC / Con empresa / Sin empresa** (y en los reportes el selector «Vouchers con y sin empresa / Solo con empresa / Solo sin empresa», para decidir qué pagos se suman al saldo a favor) y **🔎 Buscar RUC de los N sin RUC** (o de los marcados con Ctrl+clic) para buscarlos todos juntos; **colores**: línea verde = voucher usado completo, anaranjada = le sobra dinero, roja = no aplica o RUC/moneda distinta, rosada = devolución, punteada = sugerencia; franja morada en la fila = cambio sin guardar (la leyenda está arriba en la Mesa); **🧾 Retenciones** (botón arriba): cada comprobante de retención con su factura, y si esa factura se anuló con N/C se toca el comprobante y luego la otra factura del mismo proveedor para pasarle el monto (se escribe en «🔁 Reasignar retenciones»; «Ret. de más» muestra las facturas con retención mayor al 3%); y **Únicos / Con copias de Fotos** (un voucher que está en Originales y en Fotos se cuenta una vez y manda Originales; con copias se ve debajo, en gris, la de Fotos con su 🖼); **📊 Estado de cuenta** (botón arriba, junto a Vouchers y Retenciones): reporte por proveedor o cliente y por empresa del grupo (o empresa → proveedor), con «Con saldo / Todas / Canceladas / Vencidas», tres niveles de detalle —**📋 Resumen** (una línea por proveedor y empresa con total, N/C, retención, detracción, pagado, saldo, vencido, saldo a favor y último pago; tocando una fila se ven sus facturas), **🧾 Por factura** (cada concepto en su columna y el total al final) y **🔎 Detallado** (como la 🔎 Consulta: cada factura con sus movimientos y el saldo que va quedando, un cuadro «Cómo se canceló» y los vouchers del proveedor con a qué facturas se aplicó cada uno)—, totales (facturado, N/C·retención·detracción, pagado, saldo, vencido, 💰 saldo a favor) y en cada factura **cómo se canceló** (cada voucher con su color —el mismo color es el mismo voucher, ⧉2 = paga 2 facturas—, retención, N/C, detracción, efectivo o compensación); buscador por factura, n° de operación, proveedor o monto; 📋 Copiar a Excel y 🖨 Imprimir / PDF. En el estado de cuenta, **💾 Guardado / ✏️ Con mis cambios / ⚖️ Comparar**: ver lo guardado, cómo quedará con los cruces hechos en la Mesa que aún no se guardaron (saldo antes tachado → después, líneas 🆕) o solo las facturas que cambian; se puede 💾 Guardar desde ahí. **↩️ Devoluciones en la Mesa**: toque la devolución y luego el depósito que le devuelven (marcados con borde café punteado; o arrastre un voucher sobre el otro), la factura pagada de más o elija la N/C; se guarda como «DEVOLUCION op 5344», «DEVOLUCION 01_FN01-19» o «DEVOLUCION 07_FC01-12», y un voucher sin facturas se puede marcar «↩️ Es una devolución del proveedor». **🧹 Quitar cruces** (abajo en la Mesa): quita de una vez los cruces del proveedor / empresa filtrados —vouchers con facturas y, si lo marca, reasignaciones de retención y destinos de devoluciones— para volver a cruzar desde cero; no se escribe nada hasta 💾 Guardar y ↶ lo vuelve todo. **⚡ Recalcular ahora** (arriba en la Mesa): si sus datos todavía se están escribiendo (💾 Guardar, retenciones, pago sin voucher o ↩️ Deshacer, suyos o de otra persona), primero **espera a que terminen** y recién recalcula —nunca a medias—; luego recalcula Cobranzas en ese momento, sin esperar el arranque de Google ni la actualización de cada 10 minutos; al terminar la Mesa se recarga con los saldos reales. **⚡ Traer de SUNAT** (arriba en la Mesa): pide a SUNAT solo el registro de compras y/o ventas del SIRE (rápido, sin PDF/XML) de la empresa del filtro «Empresa» (o de todas) y del mes que elija; en unos minutos la Liquidación IGV y Cobranzas se actualizan y, con 🔁 Actualizar sola, aparece en la Mesa. **👤 Beneficiario** (en la lista de vouchers, como el filtro de la columna F «Proveedor (Beneficiario)» de la hoja de Vouchers): elija un nombre de la lista —cada uno dice cuántos vouchers tiene y cuántos están sin RUC o sin empresa— y se ven todos sus vouchers; ✖ lo quita. **🆕 Sin datos** (junto a Sin RUC / Sin empresa): los vouchers que no tienen nada —ni RUC, ni empresa, ni factura—, típico de los recién procesados. **🔎 Identificar RUC** (al lado): abre aquí mismo la ventana del 🧠 Asistente IA con esos vouchers agrupados por nombre (buscar en lo conocido, SUNAT e internet o leyendo el voucher con IA, alias, escribir varios de una vez); al cerrarla, si se escribió algún RUC, la Mesa se recarga. **🔁 Actualizar sola** (casilla arriba, junto a 🔄 Recargar; se recuerda en ese navegador): cada 3 minutos revisa, con una consulta liviana, si Cobranzas se recalculó o cambiaron los vouchers; si hay algo nuevo recarga en silencio manteniendo filtros, proveedor y el 📨 estado de cuenta abierto (que se rehace con los datos nuevos). Nunca recarga mientras tenga cambios sin guardar, un voucher o factura elegidos, una ventana abierta o esté tocando la pantalla (espera y lo hace después); al lado dice «actualizado hace X min». Ojo: las facturas nuevas llegan con la descarga SIRE diaria (1 AM) o la que se pida en la hoja SIRE; la Mesa solo muestra lo que ya está en Cobranzas. **🧮 Calculadora** flotante (botón o F2; Alt+clic en un monto lo trae; IGV, retención 3%, detracción, memoria e historial). **🔍 Ficha** (tocando una factura o el 🔍 de cada fila): de Total a Saldo paso a paso con cada pago, retención y N/C, y qué otras facturas pagó ese mismo voucher; o, de un voucher, a qué facturas se aplicó, cuánto a cada una y cuánto sobra; y **✍️ pago sin voucher** en cada factura (efectivo, compensación, retención o detracción manual: fecha, modalidad y monto) que se escribe en «✍️ Registro manual».',
    '• 🔗 **Completar Originales con lo trabajado en Fotos** (menú 💼 Cobranzas y 🧠 Asistente IA, aquí y en la hoja de Vouchers): cuando un voucher llegó primero como foto, se trabajó en **Fotos** y después llegó el **original**, copia a la fila de Originales lo que se completó en la foto: ID Usuario, Empresa, ID Beneficiario, Tipo y Nº Doc., Por retener, Retenido, Revisado y Nota. Mismo voucher = mismo banco, operación y monto (fechas a 5 días o menos). **Solo celdas vacías**; lo que leyó la IA no se toca; cada celda queda con la nota «🔗 Copiado de Fotos!…». La ventana muestra antes qué se copiaría y las **diferencias** (si Original y Foto dicen distinto no copia nada: usted decide); ↩️ Deshacer. Además se hace **solo** en cada actualización para los Originales que llegan desde que se activó; las diferencias salen en ✅ Conciliar → Avisos («Original ≠ Foto»).',
    '• ⏱ **Minutos de GitHub**: escriba **minutos** en Telegram o WhatsApp y le dice cuántos minutos de GitHub van este mes, el porcentaje del plan gratis (2,000), cuánto se proyecta a fin de mes y qué robots gastan más. Además avisa solo por Telegram al pasar 50%, 75%, 90% y 100% (cuando el repositorio sea privado) y manda un resumen los lunes.',
    '• 🖼 **Abrir visor de vouchers**: ve la imagen del voucher de la fila.',
    '• ✍️ **Registrar cobro/pago manual**: para pagos sin voucher (efectivo, compensación).',
    '• 🔁 **Reasignar una retención** a otra factura.',
    '• ↩️ **Devolución de un proveedor** (le devuelve dinero a una empresa del grupo): se procesa como cualquier voucher. El sistema la reconoce sola (entra dinero desde un proveedor de esa empresa, sin venta pendiente con él y con saldo a favor) y la marca en el voucher, en «Tipo y Nº Doc.», como «↩️ DEVOLUCIÓN · op …». También puede marcarla usted escribiendo **DEVOLUCIÓN** ahí (y opcionalmente la operación o la N/C: «DEVOLUCIÓN op 5344», «DEVOLUCIÓN FFF1-155»). No es un cobro: se descuenta del **saldo a favor** con ese proveedor. Se ve en 🔎 Consulta (↩️ Devoluciones del proveedor y el saldo a favor que queda) y en el 🎯 Panel (↩️ Devuelto por proveedores). Lo que quede a favor se cierra con otra devolución o compensándolo con una factura (✍️ Registro manual → Compensación).',
    '• 🧾 **Actualizar padrones SUNAT**: agentes de retención, buenos contribuyentes y SSCO (sirven para saber si corresponde retener).',
    '• 📋 **Vouchers procesados**: ver lo que entró (por día o por tanda), buscar el RUC que falta (padrón SUNAT e internet), escribirlo en Vouchers y analizar con IA a qué factura corresponde.',
    '• 🔎 **Identificar RUC de los proveedores (vouchers sin RUC)**: es **la misma ventana** en la hoja de Vouchers, en esta hoja (🧠 Asistente IA → 🔎 Identificar RUC) y dentro de la 🧩 Mesa (botón **🔎 Identificar RUC**, con los vouchers sin RUC que se ven o los marcados). En la hoja de Vouchers puede seleccionar filas de Originales o Fotos; sin filas (o desde Cobranzas) se abre **📋 Elegir vouchers sin RUC** (últimos procesados, 7 o 30 días, todos; por empresa, responsable, moneda o nombre). Busca el RUC (alias, SIRE, otros vouchers, honorarios, retenciones) y con Sí lo escribe en ID Beneficiario (solo celdas vacías; ↩️ Deshacer últimos cambios de la IA). En Cobranzas el mismo menú pide las filas («Originales 2656-2666»).',
    '• 🔁 **Volver a leer una página con IA**: «volver a leer Originales 2666» o «releer Fotos 382» (Telegram y WhatsApp). Usa la versión más nueva del archivo, muestra ANTES/AHORA y con ✅ reemplaza los datos del voucher (no toca lo que usted agregó; ↩️ Deshacer). También en la hoja de Vouchers: menú ✨ Vouchers → 🔁 Volver a leer.',
    '• En Telegram, el aviso **💳 voucher(s) nuevo(s)** trae el botón **🔎 Identificar RUC de los proveedores**: busca el RUC de ESOS vouchers (alias, SIRE, otros vouchers, padrón SUNAT e internet) y ofrece escribirlo con ✅ (se puede deshacer).',
    '• 🔎 **RUC por nombre**: encuentra el RUC de un nombre (en sus facturas y en el padrón) y lo recuerda como alias.',
    '• ♻️ **Respaldos**: guarda o restaura lo que se escribió a mano.',
    '• ⚙️ **Instalar / reparar**: si algo se ve raro, vuelve a armar la hoja sin borrar datos.'
  ] },
  { id: 'ia', e: '🧠', t: 'Asistente IA en la hoja (inteligencia artificial)', p: [
    'La **IA** (inteligencia artificial, Gemini de Google) lee textos, fotos y PDF, entiende preguntas en español y **propone**. La hoja revisa con reglas fijas lo que la IA dice antes de mostrarlo, y **nada se escribe sin que usted lo apruebe**.',
    '**Menú 🧠 Asistente IA**:',
    '• 💬 **Chat con la IA**: un panel para preguntar sobre sus datos y adjuntar fotos, PDF o Excel.',
    '• 📰 **Resumen** de cobranzas y pagos en palabras.',
    '• 🔍 **Auditor IA**: revisa compras y pagos de todas las empresas según los filtros, marca en amarillo lo dudoso. Puede **preguntar** sobre una celda amarilla, **aplicar** los cambios que marque ✔, **deshacer** los últimos o **detener** una revisión larga.',
    '• 📋 **Conciliación por proveedor o cliente**: carga sus facturas y vouchers, la IA propone qué pago va con qué factura; usted acepta y **aplica**. También puede **listar** facturas y vouchers de la selección.',
    '• 📥 **Importar su análisis** (Excel, foto o PDF, o una carpeta de Drive): la IA lo lee y completa los vouchers marcados. Se puede **deshacer**.',
    '• 🔑 **Guardar clave de IA** y 🧪 **Probar conexión**: solo la primera vez o si la IA deja de responder.',
    '**Consejo**: la IA puede equivocarse. Revise siempre lo propuesto (sobre todo montos y RUC) antes de aplicar.'
  ] },
  { id: 'telegram', e: '🤖', t: 'Asistente de Telegram', p: [
    '**Pregunte con sus palabras** (escrito o 🎤 nota de voz). Busca en todas las hojas. Ejemplos:',
    '• ¿Cuánto nos debe EMPRESA E y desde cuándo?',
    '• Facturas de ALIF por pagar con su detracción',
    '• ¿Qué notificaciones llegaron esta semana?',
    '• Mándame la constancia de la detracción de la F002-6757',
    '**Fotos y PDF**: mande un voucher, factura, estado de cuenta o notificación. Si escribe algo junto, responde eso; si no, le pregunta qué hacer: 🧾 procesar el documento, 🔎 analizar y cruzar, 📥 registrarlo como voucher o 🚚 armar una guía.',
    '**Comandos útiles** (también en el botón ☰ Menú):',
    '• /resumen · /cobrar · /pagar · /vencidas · /detracciones · /retenciones · /honorarios',
    '• /emitir (comprobantes de retención) · /descargar · /estado · /sire · /tc (tipo de cambio)',
    '• /ruc (RUC por nombre) · /voucher (foto de un voucher) · /actualizar',
    '• /avisos (qué le aviso solo) · /recordatorios · /olvidar (empezar de cero) · **deshacer** (la última acción)',
    '**/resumen**, **/cobrar** y **/pagar** llegan en **tablas** (saldo, documentos y vencido por empresa y por cliente o proveedor). Si su Telegram es antiguo, llegan como texto: actualice la app para verlas.',
    'Las listas largas llegan también en **Excel**. Si responde citando un mensaje, el asistente entiende de qué habla.',
    '**/ayuda** llega en un solo mensaje con títulos y listas: toque un tema y se abre ahí mismo. **En un grupo**, la ayuda le llega 👻 **solo a usted** (los demás no la ven), al tocar un botón o si usa /ayuda como comando privado (aparece marcado en el ☰ Menú).'
  ] },
  { id: 'whatsapp', e: '📲', t: 'WhatsApp', p: [
    '**Vouchers por WhatsApp**: reenvíe las fotos o PDF (puede marcar varios). Se registran en la hoja de Vouchers y le avisa el resultado.',
    '• Fotos van a la pestaña **Fotos** y los PDF a **Originales**. Escriba «original» o «foto» en el comentario para cambiarlo esa vez, o **modo original / modo foto / modo auto**.',
    '• **estado**: lo que está en cola · **deshacer**: anula la última acción.',
    '• Al terminar cada tanda le pregunta **de quién son** (un toque). Elija **Revisar con IA** para que lea cada página y complete la factura.',
    '• Si la IA **duda** si un voucher ya está registrado (sin N° de operación, otra fecha, varios parecidos), le muestra las alternativas y **usted elige**: «Es A)…», «Es un pago nuevo» o «No tocarlo».',
    '• Si el pago lleva **retención** (la empresa del grupo es agente y pagó el total menos el 3 %), al terminar le ofrece **emitir el comprobante de retención (CRE)** con 👁 Vista previa / ✅ Emitir (siempre pide confirmar).',
    '**Preguntas**: lo mismo que en Telegram (la misma IA): escriba o mande nota de voz.',
    '**Guías y retenciones**: igual que en Telegram, con botones. Para emitir siempre le pide confirmar.',
    '**Ayuda**: escriba **ayuda temas** para esta guía, o **ayuda 3** / **ayuda guías** para un tema.'
  ] },
  { id: 'vouchers', e: '🖼', t: 'Sistema de Vouchers (cómo entran y se revisan)', p: [
    'Cada voucher (constancia bancaria) se guarda como una fila con su **imagen**, banco, número de operación, monto, fecha y beneficiario. Esos datos los **lee la IA** de la foto o del PDF.',
    '**Cómo entran**: por Telegram o WhatsApp (reenviando), o dejándolos en la carpeta de Drive de entrada. El sistema los procesa cada pocos minutos.',
    '**En la hoja de Vouchers** (menú ✨ Vouchers):',
    '• 🪟 **Visor de voucher**: clic en una fila y ve el voucher **original** en grande (la página exacta del PDF), con los datos al lado para **corregirlos**; 📋 copiar imagen; 🗗 ventana aparte que se agranda.',
    '• 🔧 **Reparar imágenes**: rehace las que quedaron como «Ver PDF» o vacías.',
    '• 🧠 **Asistente IA**: sugiere el ID del beneficiario y la factura de los vouchers sin RUC; usted marca ✔ y pasa.',
    '**🤖 IA de cada tarea (respaldo automático)**: además de los vouchers, ahora tienen respaldo 🎤 **audios** (notas de voz en Telegram, WhatsApp, guías y entregas: Gemini → si falla, **Groq Whisper**) y 🔎 **RUC por internet** (Gemini con búsqueda de Google → si falla, **Groq con su búsqueda web**). En Telegram **/ia** (administradores) muestra cada tarea con su orden, modelo y cuántas veces se usó hoy, con botones ⬆️ subir, ⏸ apagar / ▶ prender y 🔧 elegir modelo; en la hoja: 🧠 Asistente IA → **🤖 IA de cada tarea**. Los vouchers siguen en /lectores. También tienen respaldo 📄 **documentos** (guías GRE, procesar, importar: NVIDIA y Groq reciben las fotos y la 1.ª página de cada PDF), 📊 **análisis** (auditor, conciliación, elección de RUC, resúmenes) y 💬 **chat** (Telegram, WhatsApp y hoja): Gemini o la IA principal → NVIDIA → Groq. En el chat, si respondió el respaldo, se avisa al final de la respuesta. Si la principal falla, por 5 minutos se va directo al respaldo para no perder tiempo. En /ia toque ⚙️ en cada tarea para cambiarla.',
    '**⚡ Vouchers más rápidos**: por WhatsApp la tanda se procesa 10 segundos después del último archivo (antes esperaba la revisión de cada minuto, 1 a 3 min); la hoja de Vouchers escribe cada fila de una sola vez y, si estaba ocupada, espera unos segundos en vez de dejarlo para el minuto siguiente. El resultado (Telegram y WhatsApp) dice **⏱ en qué se fue el tiempo**: leer con IA, guardar y el resto.',
    '**🔭 Vigía de modelos de IA**: cada lunes el sistema revisa si Gemini, NVIDIA o Groq sacaron modelos nuevos que leen imágenes; si hay, los prueba con sus **📌 vouchers de prueba** (vouchers cuya lectura correcta usted confirmó) y avisa por Telegram a los administradores con un ranking (% de datos correctos y segundos por voucher) y botones **⭐ Usar**. Nunca cambia de modelo solo. Avisa también si el modelo en uso desaparece, y una vez al mes re-prueba todo. Para guardar un voucher de prueba: mande la foto con «comparar» y en el resultado toque **📌 Guardar como prueba** en la lectura correcta (conviene 3 a 5 distintos). A mano: **/modelos** en Telegram (🔭 buscar nuevos, 🧪 probar todos —Gemini, NVIDIA y Groq—, 🧪 solo Gemini —o escriba «/modelos gemini»— o solo los que usa, 📌 ver/quitar pruebas; si no hay 📌 vouchers de prueba, usa los 4 últimos procesados —3 fotos y 1 PDF— y gana lo que lee la mayoría; el ranking también queda en el 🩺 Registro técnico; corregir un dato: «prueba 1 nOperacion=D00005004567-1»), o en la hoja: 🧠 Asistente IA → 🧾 Lectores de vouchers → 🔭 / 🧪. Por WhatsApp no llegan estos avisos (WhatsApp no deja que el bot escriba primero sin plantillas pagadas).',
    '**🧾 Qué IA lee los vouchers (respaldo automático)**: los lee **Gemini 4 Hydrogen** (el mejor Gemini gratis; si se satura pasa solo a 3.6 Flash, 3.8 Flash y Flash-Lite); si falla (saturado, sin cupo o caído), pasa al momento a **NVIDIA** y luego a **Groq**, sin esperar. En la hoja (Cobranzas o Vouchers): menú 🧠 Asistente IA → **🧾 Lectores de vouchers** (▲▼ para el orden, casilla Prendido, 🔧 Ver para elegir el modelo y 💾 Guardar). En Telegram toque **/lectores** en el botón Menú, o 📋 Menú → 🤖 IA y lectores → 🧾 Lectores de vouchers (solo administradores) para ver el orden y cuántos leyó cada una hoy, y cambiarlo con botones: ⬆️ subir, ⏸ apagar / ▶ prender, 🔧 Modelo —toque VARIOS modelos en el orden que quiere (1️⃣, 2️⃣, 3️⃣…, hasta 6): lee el 1.º y, si falla, el 2.º, luego el 3.º; tocar uno con número lo quita; 🤖 Automático vuelve a lo de siempre—, 🧠 Razonar (NVIDIA y Groq piensan antes de responder: más precisos con números difíciles como muchos ceros, pero tardan 10 a 40 s; NVIDIA viene con 🧠 Razonar prendido). NVIDIA recibe siempre la imagen en detalle alto y las páginas de PDF a 2048 px. También por texto: «lectores nvidia gemini groq» o «lectores modelo gemini <1.º> <2.º> <3.º>» (varios en orden) y en la ventana de la hoja escriba o toque varios separados por coma. Los **PDF** también: a NVIDIA y Groq se les manda cada página convertida en imagen (un PDF de varias páginas lo lee Gemini de una vez y, si falla, página por página con los de respaldo). Si un voucher no lo leyó Gemini, la celda del N° de operación tiene una **nota** con quién lo leyó: revíselo con el 🪟 Visor. **➕ Agregar otra IA** (cualquier servicio «compatible con OpenAI»: OpenRouter, Mistral, DeepSeek, Together, Cerebras…): en /lectores toque **➕ Agregar IA** y mande en UN mensaje «nombre: … / url: … / modelo: … / clave: …» (o en la ventana de la hoja: ➕ Agregar otra IA). El bot la prueba (que responda y que lea imágenes), borra su mensaje para que la clave no quede en el chat y la deja como un lector más (⬆️ orden, ⏸ apagar, 🔧 modelos, 🗑 quitar). Si su modelo no lee imágenes queda apagada. Para probar un modelo antes de usarlo, mande la foto al bot con la palabra «comparar» (Gemini de la hoja vs NVIDIA vs Groq) o «comparar gemini» (todos los Gemini gratis: 4 Hydrogen, 3.8 Flash, 3.6 Flash, Flash-Lite…, con ✅ cuando coincide con la mayoría y el tiempo de cada uno).',
    'La hoja de Vouchers tiene su propio ❓ Ayuda con el detalle.'
  ] },
  { id: 'retenciones', e: '🧾', t: 'Retenciones (emitir comprobantes CRE)', p: [
    'Cuando la empresa es **agente de retención**, al pagar ciertas facturas retiene un 3 % y debe emitir un **Comprobante de Retención Electrónico (CRE)** en SUNAT.',
    '1. Escriba **/emitir** (o «emite la retención de F001-215»).',
    '2. El asistente muestra lo pendiente con la regla **¿Retener?** (revisa padrones, montos y si el proveedor es buen contribuyente).',
    '3. Toque ✅ y **confirme**: recién ahí el robot lo emite en SUNAT y le manda el PDF.',
    '• «envíame la constancia de retención de …» le reenvía el PDF de una ya emitida.',
    '• Si un voucher **ya registrado tiene otra factura** y entre lo que mandó está la factura del proveedor al que realmente se pagó (el beneficiario del voucher), lo marca 🔴 y con ✅ Hacerlo la **corrige** (empresa, proveedor y factura; queda la nota «Antes: …» y se puede deshacer).',
    '• **Pagos parciales:** si la factura ya tiene comprobantes de retención de pagos anteriores, el robot revisa en SUNAT si ESTE pago ya tiene el suyo. Si es otro pago (y no pasa el total de la factura) sigue y pone el **número correlativo de pago** (2, 3…); si ya está cubierto, se detiene y lo dice.',
    '🔒 Nunca se emite nada sin su confirmación de ESE comprobante.'
  ] },
  { id: 'guias', e: '🚚', t: 'Guías de remisión (traslado de mercadería)', p: [
    'La **guía de remisión** (GRE) acompaña la mercadería. Se emite en **Quesito** (desde la factura) o en **SUNAT SOL**.',
    '**🌐 Portal web (celular o PC, sin cuenta de Google)**: en la hoja de Guías, menú **🚚 Guías → 🌐 Portal web** da el enlace. Cada persona entra con su **usuario y PIN** (pestaña **👥 Portal**) y, según su permiso (ver · armar · emitir · admin), ve las guías con buscador y filtros, crea y corrige, pide la vista previa y emite (siempre confirmando). En Android: Chrome → ⋮ → **Agregar a la pantalla principal**.',
    '**Desde Telegram o WhatsApp**:',
    '1. Mande la factura, el ticket o la tarjeta del vehículo y escriba **guía** (o «emite guía»); luego **listo**.',
    '2. Revise el resumen. Corrija con sus palabras («es privado», «peso 30000», «llegada Av. Mártires»).',
    '3. Toque **✅ Está bien**: el robot la llena **sin emitir** y le manda la **foto de la vista previa**.',
    '4. Si está bien, **✅ Emitir** y confirme. Le llega el número y el PDF.',
    '• «guía f4e71027» vuelve a abrir un caso · «pdf guía EG07-502» le manda el PDF · «en quesito» / «por sunat» cambia dónde se emite.',
    '**Desde la hoja Guías de Remisión**: menú 🚚 Guías, pasos 1 a 6 (crear, traer datos, completar, ver borrador, vista previa, emitir). Su pestaña 📖 Ayuda tiene el detalle.',
    '**Ver al robot trabajar**: escriba **en vivo sí**. Le llega un enlace 📺 y luego uno 🎥 de video donde puede hacer clic (por ejemplo, resolver el captcha si Quesito pide iniciar sesión).',
    '**Usar su PC**: con la ventana «Robot de guías» abierta y **en pc sí**, Quesito se llena en el Chrome de su PC, a la vista.'
  ] },
  { id: 'sunat', e: '⬇', t: 'SUNAT: descargas automáticas y a pedido', p: [
    'Los robots bajan de SUNAT, solos, **cada madrugada**: **SIRE** (compras y ventas), **retenciones**, **detracciones**, **honorarios** y el **Buzón SOL** (notificaciones).',
    '🌙 **Horario**: el bot las pide a la hora exacta (por defecto SIRE 1 a.m., Notificaciones y Retenciones 2 a.m., Detracciones y Honorarios 3 a.m.; las **detracciones solo de lunes a viernes**; el Buzón también a las 8 a.m. y 5:30 p.m. desde su hoja). Se cambia en la hoja de Cobranzas, pestaña **🤖 Telegram**, fila **«Descargas de madrugada»** (ej. «SIRE 1, Notificaciones 2…»). El reloj propio de GitHub queda de respaldo a las 4–5 a.m., porque GitHub suele atrasarse horas.',
    '☀️ El **resumen de la mañana** llega a la hora de la fila **«Hora del resumen diario»** (misma pestaña), con unos 15 minutos de margen.',
    '• **/estado** (botón **⚙️ Últimas descargas** del resumen): tabla con la **última corrida** de cada descarga y robot (fecha y hora, si fue 🌙 automática, ⏰ reloj de GitHub o 👤 a pedido, resultado y duración), **cuándo está programada** y el **historial** de las últimas 5. Si alguna falló, botón 🔁 Reintentar.',
    '• **/descargar**: pedir una ahora (le pregunta qué y de qué empresa).',
    '• **/sire**: solo el reporte del SIRE, rápido (ej. «/sire empresa e 202601-202609», «/sire todas mes anterior»).',
    '• **/avisos**: elija qué quiere que le avise solo (notificaciones nuevas, vencimientos, errores).',
    '• **/notificaciones** (📬 Buzón SUNAT): tabla con marcas **🆕 nueva** (llegó en la última descarga), **🔵 sin leer** y **🔴 coactiva o embargo**. Botones para ver **solo nuevas**, **sin leer** o **coactivas**, y **👁 n** para **ver** el PDF sin descargarlo (se abre en Drive) o **📥 n** para recibirlo. Ojo: al bajar el PDF de SUNAT, SUNAT la marca como leída.',
    '• 🔔 **Aviso del Buzón**: cada hora, si llegó una notificación o mensaje **nuevo y aún sin leer** en SUNAT, avisa con **👁 Ver** (sin descargar) y **📥 Descargar** (en WhatsApp: el enlace 👁 en la lista y el botón 📥). Si el PDF todavía se está subiendo a Drive, el aviso espera (hasta 6 horas) para llegar con 👁 y 📥. Se elige en la hoja de Cobranzas, pestaña **🤖 Telegram**, o en Telegram con **/avisos**: «Buzón SUNAT: por dónde avisar» (**Telegram**, **WhatsApp**, **Ambos** o **Ninguno**), «Buzón SUNAT: qué notificaciones avisar» (**Importantes** = coactiva, embargos, órdenes de pago, determinación, multas, requerimientos, esquelas, cartas, fraccionamiento y otras resoluciones; **Todas**; o sus propias palabras separadas por comas) y «Buzón SUNAT: avisar solo no leídas» (NO = todas las nuevas). En Telegram le llega a quien tiene 📬 en /avisos (si nadie lo tiene, a los administradores). Por regla de WhatsApp, allí solo le llega a quien escribió al bot en las últimas 24 horas.',
    'Cada tema tiene su hoja (Retenciones, Detracciones, Honorarios, Notificaciones, Panel SIRE) con los PDF en Drive.'
  ] },
  { id: 'seguridad', e: '🔒', t: 'Seguridad y buenas prácticas', p: [
    '• El asistente **consulta y propone**; para escribir en una hoja, emitir una guía o un CRE **siempre pide su ✅**.',
    '• **deshacer** (Telegram/WhatsApp) o ↩️ en los menús anula la última acción.',
    '• Las **claves** (SUNAT SOL, Quesito, IA) no están en las hojas: están guardadas como secretos.',
    '• No mande contraseñas ni códigos por chat. Si un robot necesita iniciar sesión, usted lo hace en su ventana o en el video.',
    '• Si algo se ve raro, pregunte: «¿por qué esta factura sale pendiente?». El asistente explica.'
  ] },
  { id: 'glosario', e: '📚', t: 'Palabras técnicas (glosario)', p: [
    '• **IA (inteligencia artificial)**: programa que entiende texto e imágenes y propone respuestas. Aquí se usa Gemini, de Google.',
    '• **SIRE**: registro de compras y ventas que SUNAT arma con las facturas electrónicas. De ahí salen las facturas de la hoja.',
    '• **SOL**: la clave de SUNAT Operaciones en Línea de cada empresa.',
    '• **Voucher**: constancia de un depósito o transferencia bancaria.',
    '• **Cruce / conciliación**: juntar cada pago (voucher) con la factura que paga.',
    '• **Retención** y **CRE**: el 3 % que retiene un agente de retención, y el comprobante que lo acredita.',
    '• **Detracción (SPOT)**: porcentaje que el cliente deposita en la cuenta del Banco de la Nación del proveedor.',
    '• **Padrón**: listas oficiales de SUNAT (agentes de retención, buenos contribuyentes, SSCO).',
    '• **GRE**: guía de remisión electrónica. **Quesito**: el sistema de facturación donde también se emiten guías.',
    '• **Vista previa**: el robot llena todo pero NO emite; usted revisa la foto.',
    '• **Robot / GitHub**: programas que corren en servidores de GitHub y hacen el trabajo repetitivo en las páginas web.',
    '• **Sesión / captcha**: «sesión» = haber iniciado sesión en una página; «captcha» = la prueba de «no soy un robot».',
    '• **En vivo / video 🎥**: ver la pantalla del robot mientras trabaja (y poder hacer clic).',
    '• **Ejecutor de la PC**: programa en su computadora que deja que el robot use su Chrome.',
    '• **Drive**: donde se guardan los PDF y fotos. **Apps Script**: el código que vive dentro de las hojas.'
  ] }
];

/** Sección por id, número (1…) o palabra («guías», «whatsapp»). */
function AYU_buscar_(q) {
  q = String(q || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!q) return null;
  var n = parseInt(q, 10);
  if (n >= 1 && n <= AYU_SECCIONES_.length) return AYU_SECCIONES_[n - 1];
  var plano = function (t) { return String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  return AYU_SECCIONES_.filter(function (s) { return s.id === q || plano(s.t).indexOf(q) >= 0; })[0] ||
    AYU_SECCIONES_.filter(function (s) { return plano(s.p.join(' ')).indexOf(q) >= 0; })[0] || null;
}

/** Texto para Telegram (HTML) o WhatsApp (*negrita*). */
function AYU_texto_(s, canal) {
  var tg = canal !== 'wa';
  var fmt = function (t) {
    var x = tg ? TG_esc_(t) : String(t);
    return x.replace(/\*\*(.+?)\*\*/g, tg ? '<b>$1</b>' : '*$1*');
  };
  return (tg ? '<b>' + s.e + ' ' + TG_esc_(s.t) + '</b>' : '*' + s.e + ' ' + s.t + '*') + '\n\n' + s.p.map(fmt).join('\n');
}

function AYU_indiceTexto_(canal) {
  var tg = canal !== 'wa';
  return (tg ? '❓ <b>Centro de ayuda</b>' : '❓ *Centro de ayuda*') + '\nElija un tema' + (tg ? '' : ' (escriba solo el *número*, ej. *8*)') + ':\n\n' +
    AYU_SECCIONES_.map(function (s, i) { return (i + 1) + '. ' + s.e + ' ' + s.t; }).join('\n');
}

/** ✨ Contenido de un tema en HTML enriquecido de Telegram: viñetas → lista, «1. » → pasos numerados. */
function AYU_ricoCuerpo_(s) {
  var html = '', lista = '';
  var cerrar = function () { if (lista) { html += '</' + lista + '>'; lista = ''; } };
  s.p.forEach(function (t) {
    var m = String(t).match(/^(•\s|(\d+)\.\s)/), tipo = !m ? '' : m[2] ? 'ol' : 'ul';
    var x = TG_esc_(m ? t.slice(m[0].length) : t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    if (tipo !== lista) { cerrar(); if (tipo) { html += tipo === 'ol' ? '<ol start="' + m[2] + '">' : '<ul>'; lista = tipo; } }
    html += tipo ? '<li>' + x + '</li>' : '<p>' + x + '</p>';
  });
  cerrar();
  return html;
}

/** ✨ Índice enriquecido: todos los temas en un solo mensaje, cada uno se abre tocándolo (<details>). */
function AYU_ricoIndice_() {
  return '<h2>❓ Centro de ayuda</h2><p>Toque un tema para abrirlo aquí mismo, o use los botones de abajo.</p>' +
    AYU_SECCIONES_.map(function (s) { return '<details><summary>' + s.e + ' ' + TG_esc_(s.t) + '</summary>' + AYU_ricoCuerpo_(s) + '</details>'; }).join('') +
    '<footer>En la hoja: menú ❓ Ayuda · En WhatsApp: escriba «ayuda temas»</footer>';
}

/** Telegram: /ayuda (índice con botones) y /ayuda <tema>. */
function AYU_telegram_(ctx, arg) {
  var s = AYU_buscar_(arg);
  var botones = [], fila = [];
  AYU_SECCIONES_.forEach(function (x) {
    fila.push({ text: x.e + ' ' + x.t.split(/[:(]/)[0].trim().slice(0, 28), callback_data: 'c:ayuda ' + x.id });
    if (fila.length === 2) { botones.push(fila); fila = []; }
  });
  if (fila.length) botones.push(fila);
  // ✨ Mensaje enriquecido (títulos, listas, temas que se abren); si Telegram no lo acepta, el HTML de siempre.
  // Desde un botón se cambia el MISMO mensaje; en grupos llega 👻 solo a quien lo pidió (TG_mostrarRico_).
  if (!s) return TG_mostrarRico_(ctx, AYU_ricoIndice_(), AYU_indiceTexto_('tg'), botones);
  var i = AYU_SECCIONES_.indexOf(s), sig = AYU_SECCIONES_[i + 1];
  var nav = [{ text: '📖 Temas', callback_data: 'c:ayuda' }];
  if (sig) nav.push({ text: 'Siguiente: ' + sig.e + ' ' + sig.t.split(/[:(]/)[0].trim().slice(0, 22) + ' ▶', callback_data: 'c:ayuda ' + sig.id });
  return TG_mostrarRico_(ctx, '<h2>' + s.e + ' ' + TG_esc_(s.t) + '</h2>' + AYU_ricoCuerpo_(s), AYU_texto_(s, 'tg'), [nav]);
}

/** WhatsApp: «ayuda temas», «ayuda 3», «ayuda guías». null si no es un pedido de ayuda. */
function AYU_whatsapp_(texto, clave) {
  var t = String(texto || '').trim(), cache = CacheService.getScriptCache(), llave = 'ayu_wa_' + (clave || '');
  var s = null;
  // Recién vio el índice (15 min): con escribir solo el número (o «8.», «el 8», «tema 8») se abre ese tema
  var num = t.match(/^(?:el\s+|tema\s+|opci[oó]n\s+)?(\d{1,2})\s*[.)]?$/i);
  if (num && clave && cache.get(llave)) s = AYU_buscar_(num[1]);
  if (!s) {
    var m = t.match(/^\/?(?:ayuda|help|instrucciones|c[oó]mo (?:se )?usa)\s*(.*)$/i);
    if (!m) return null;
    var arg = m[1].replace(/^(de|del|sobre|temas?)\s*/i, '').trim();
    s = AYU_buscar_(arg);
  }
  if (clave) cache.put(llave, '1', 900);   // en el índice o en un tema: el siguiente número abre otro tema
  var txt = s ? AYU_texto_(s, 'wa') + '\n\n📖 Escriba otro *número* para otro tema, o *ayuda* para ver la lista.' : AYU_indiceTexto_('wa');
  return { ok: true, respuesta: txt, tablas: [], sugerencias: [], archivos: [], avisos: [] };
}

/* ---------------- en la hoja: ventana con índice y buscador ---------------- */

function AYU_menuAbrir() {
  var t = HtmlService.createTemplateFromFile('AyudaVista');
  t.datos = JSON.stringify(AYU_SECCIONES_);
  SpreadsheetApp.getUi().showModelessDialog(t.evaluate().setWidth(980).setHeight(680), '❓ Centro de ayuda');
}
