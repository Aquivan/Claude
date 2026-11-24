"""Genera el MANUAL DEL PROYECTO para personas que recién empiezan:
   docs/MANUAL_DEL_PROYECTO.xlsx  (Excel, una pestaña por tema)
   docs/MANUAL_DEL_PROYECTO.md    (el mismo contenido en texto, se lee directo en GitHub)

Cómo volver a generarlo (cada vez que se agrega o mejora algo):
   python3 scripts/generar_manual.py
Lo automático (archivos, funciones, robots de GitHub, propiedades, menús) se lee del propio código.
Lo explicado a mano (proyectos, claves, comandos, flujos, glosario, historial) está en este archivo:
al agregar una función nueva, sume una línea en la lista que corresponda y en HISTORIAL.
Nunca escriba aquí valores de claves, tokens, teléfonos ni datos de clientes: solo NOMBRES y dónde se cambian.
"""
import os, sys, datetime
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(RAIZ, 'scripts'))
from manual_recoger import recoger  # noqa: E402

D = recoger(RAIZ)

# ─────────────────────────────── contenido explicado a mano ───────────────────────────────

INICIO = [
    ('¿Qué es esto?', 'El manual de todo el sistema contable del grupo de empresas: qué hace cada parte, dónde está, cómo trabaja y dónde se cambian las claves. Está escrito para alguien que recién empieza.'),
    ('¿Cómo leerlo?', 'Empiece por «Mapa general» (la idea completa en 10 pasos) y «Proyectos». Si necesita cambiar una clave, vaya a «Claves y APIs». Si algo falla, vea «Flujos» y «Mantenimiento». Las pestañas «Archivos», «Funciones», «Robots GitHub», «Propiedades» y «Menús» se arman solas leyendo el código.'),
    ('¿Dónde está guardado?', 'En GitHub, repositorio Aquivan/Claude, carpeta docs/: MANUAL_DEL_PROYECTO.xlsx (este Excel) y MANUAL_DEL_PROYECTO.md (el mismo texto, se lee directo en GitHub).'),
    ('¿Cómo se actualiza?', 'Con «python3 scripts/generar_manual.py». Cada vez que se agrega o mejora algo, se suma su explicación en ese archivo (listas PROYECTOS, COMANDOS, FLUJOS, HISTORIAL…) y se vuelve a generar. Así el manual nunca queda viejo.'),
    ('Reglas de oro', '1) Las claves nunca van en el código ni en GitHub (solo en Secrets o Propiedades del script). 2) Nada se emite en SUNAT (guía o retención) sin aprobación expresa. 3) Las contraseñas y códigos SMS los escribe la persona, nunca un robot. 4) Toda función nueva se explica en la Ayuda (❓) y en este manual. 5) No se resuelven captchas automáticamente: los resuelve la persona.'),
    ('Generado', datetime.datetime.now().strftime('%d/%m/%Y %H:%M')),
]

MAPA = [
    (1, 'SUNAT', 'De SUNAT salen los datos: SIRE (compras y ventas), facturas PDF/XML, retenciones, detracciones, honorarios y Buzón Electrónico. También es donde se emiten guías (GRE) y retenciones (CRE).'),
    (2, 'Robots de GitHub (GitHub Actions)', 'Programas en Python que entran a SUNAT (API oficial del SIRE o el portal SOL con un navegador) y bajan los datos. Corren en máquinas de GitHub, a horas fijas o cuando se les pide. Archivos .yml en .github/workflows/ y scripts .py en cada carpeta.'),
    (3, 'Repositorio (GitHub)', 'Los robots guardan lo descargado en el repositorio: sire/, facturas_descargadas/, retenciones/datos/, honorarios/datos/, notificaciones/datos/ (Detracciones y Declaraciones ya no: mandan todo directo a su hoja). Los PDF de facturas se suben además a Cloudflare R2 (enlaces públicos).'),
    (4, 'Hojas de Google (Apps Script)', 'Cada proyecto tiene su hoja de Google con código (Apps Script) que lee lo que dejó GitHub, lo ordena en pestañas y copia los PDF a Drive: Panel SIRE / Liquidación IGV, Retenciones, Honorarios, Notificaciones, Detracciones, Guías.'),
    (5, 'Sistema de Vouchers', 'Hoja aparte donde llegan los vouchers (fotos y PDF de pagos). Un bot de Telegram y la carpeta «Nuevos» de Drive los reciben; Gemini (IA de Google) los lee y escribe fecha, banco, operación, monto y beneficiario. Pestañas Originales y Fotos.'),
    (6, 'Cuentas por Cobrar y Pagar (Cobranzas)', 'El corazón. Junta las facturas del SIRE, los vouchers, el registro manual, retenciones y detracciones, y con el «motor de cruce» (Motor.js) calcula cuánto se debe de cada factura. Pestañas 📋 Documentos, 💳 Movimientos, ✅ Conciliar, 🔎 Consulta, 🎯 Panel.'),
    (7, 'Asistente IA', 'Dentro de Cobranzas (y también en la hoja de Vouchers): conciliar con IA, chat con la IA, auditor IA, importar análisis, RUC por nombre, y la 🧩 Mesa de conciliación (cruzar facturas y vouchers con líneas).'),
    (8, 'Bot de Telegram', 'Asistente nuevo que vive dentro de Cobranzas (carpeta cobranzas/telegram/). Responde preguntas, procesa vouchers, emite retenciones y guías (con aprobación), avisa novedades y vencimientos.'),
    (9, 'WhatsApp', 'Proyecto aparte (vouchers_whatsapp/) con su hoja. Meta → puente de Cloudflare (worker.js) → Apps Script. Recibe vouchers y usa la misma IA y los mismos comandos que Telegram.'),
    (10, 'Despliegue', 'Cuando se cambia el código y se sube a GitHub, un robot «Desplegar …» lo copia a la hoja correspondiente (con clasp). Así nunca se copia código a mano.'),
]

PROYECTOS = [
    ('Panel SIRE / Liquidación IGV', 'apps_script/', 'Hoja de control SIRE (todas las empresas)', 'Pide a GitHub el SIRE de compras y ventas, lo pone en hojas «Liquidacion IGV <RUC> - <año>», calcula IGV por pagar, saldo a favor y renta; carpetas en Drive por RUC/año/mes.', 'deploy-appsscript.yml'),
    ('Descarga SIRE y facturas', 'scripts/, sire/, facturas_descargadas/', 'GitHub Actions', 'Baja el SIRE por la API oficial (sire_client.py), lo convierte a CSV, baja PDF/XML de cada factura y los sube a R2. Corre cada día de madrugada.', 'sire-cadena-completa.yml, sire-solo-reporte.yml, sire-descargar.yml, sunat-*.yml'),
    ('Cuentas por Cobrar y Pagar · Grupo', 'cobranzas/', 'Hoja Cobranzas', 'Motor de cruce facturas ↔ pagos, estados de cuenta, conciliación, retenciones por emitir, SSCO, padrones, respaldos, Asistente IA y 🧩 Mesa de conciliación.', 'deploy-cobranzas.yml'),
    ('🧩 Mesa de conciliación', 'cobranzas/Mesa.js, MesaVista.html', 'Ventana en Cobranzas y en Vouchers (también por enlace desde el celular)', 'Facturas a un lado, vouchers al otro; se cruzan arrastrando líneas, con monto por línea, retenciones, devoluciones, pago sin voucher, estado de cuenta (antes/después), calculadora, historial y deshacer.', 'deploy-cobranzas.yml'),
    ('🔗 Fotos → Originales', 'cobranzas/VcoCopias.js, VcoVista.html', 'Cobranzas (automático) y menú', 'Si un voucher se trabajó primero como foto y luego llegó el original, copia lo trabajado (empresa, factura, RUC…) a Originales, solo en celdas vacías; avisa si dicen distinto.', 'deploy-cobranzas.yml'),
    ('🤖 Asistente de Telegram', 'cobranzas/telegram/', 'Dentro de Cobranzas (aplicación web)', 'Chat con IA, procesar vouchers, deshacer, emitir retenciones, guías, SIRE rápido, descargas, avisos, vencimientos, minutos de GitHub, Mesa por enlace.', 'deploy-cobranzas.yml'),
    ('🌐 Portal web de Vouchers', 'vouchers_portal/', 'Proyecto Apps Script aparte (aplicación web) sobre la hoja «Sistema de Vouchers»', 'La hoja de Vouchers desde el celular o la PC con enlace, usuario y PIN: buscar/filtrar, ver imagen y original, corregir, releer con IA, subir (foto, escanear a PDF), pendientes, resumen y usuarios por permiso (ver/subir/editar/admin).', 'deploy-vouchers-portal.yml'),
    ('📲 Vouchers por WhatsApp', 'vouchers_whatsapp/', 'Hoja «Vouchers WhatsApp» + puente Cloudflare', 'Recibe fotos/PDF por WhatsApp, los manda a la entrada de Vouchers y responde el resultado; mismas funciones que Telegram.', 'deploy-vouchers-whatsapp.yml'),
    ('Sistema de Vouchers (cambios)', 'vouchers_bot_cambios/src/', 'Hoja «Sistema de Vouchers»', 'Solo los archivos que se cambian del bot original: visor de voucher, releer página, reparar imágenes, subir voucher, prompts de Gemini, ayuda.', 'vouchers-bot-cambios.yml'),
    ('Asistente IA en Vouchers', 'vouchers_ia/', 'Hoja «Sistema de Vouchers»', 'Pone en la hoja de Vouchers el mismo 🧠 Asistente IA de Cobranzas (incluida la Mesa y Fotos→Originales), sin tocar el bot.', 'asistente-vouchers.yml'),
    ('Respaldo del bot de Vouchers', 'vouchers_bot_respaldo/', '— (solo copia)', 'Copia fiel del código que corre hoy en la hoja de Vouchers. Se actualiza sola los lunes.', 'respaldo-vouchers-bot.yml'),
    ('Retenciones · Grupo', 'retenciones/', 'Hoja propia + GitHub', 'Baja de SUNAT SOL los comprobantes de retención emitidos y recibidos (PDF/XML). Emisión de CRE con vista previa (retenciones/emision/).', 'retenciones-descargar.yml, retenciones-cre.yml, deploy-retenciones.yml'),
    ('Honorarios · Grupo', 'honorarios/', 'Hoja propia + GitHub', 'Baja los recibos por honorarios recibidos y los concilia con los vouchers.', 'honorarios-descargar.yml, deploy-honorarios.yml'),
    ('Notificaciones · Grupo', 'notificaciones/', 'Hoja propia + GitHub', 'Baja el Buzón Electrónico de SUNAT (notificaciones y mensajes, con PDF) dos veces al día.', 'notificaciones-descargar.yml, deploy-notificaciones.yml'),
    ('Detracciones · Grupo', 'detracciones/', 'Hoja propia + GitHub', 'Baja los depósitos de detracciones (SPOT) y sus constancias, una vez al día de lunes a viernes.', 'detracciones-descargar.yml, deploy-detracciones.yml'),
    ('🚚 Guías de Remisión · Grupo', 'guias/', 'Hoja propia + portal web', 'Una fila = una guía con todos sus datos; catálogos, revisión automática, formulario, portal para celular; emite con el robot de Quesito o de SUNAT.', 'deploy-guias.yml, gre-quesito.yml'),
    ('📑 Declaraciones · Grupo', 'declaraciones/', 'Hoja propia + aplicación web', 'Baja de SUNAT SOL las declaraciones PDT 621 (IGV-Renta), 601 (PLAME) y 626 (Agentes de Retención) con su constancia PDF, incluidas rectificatorias (la última es la vigente; las anteriores quedan de respaldo). Reportes por periodo, tributos y casillas. Nada queda en GitHub: los PDF van directo a la hoja con una llave de un solo uso. Sola una vez al mes (día 28).', 'declaraciones-descargar.yml, deploy-declaraciones.yml'),
    ('GRE por SUNAT', 'gre_sunat/', 'GitHub Actions (pedido por el bot)', 'Robot que llena la guía en SUNAT SOL: modo vista (se detiene antes de emitir) o emitir (solo con aprobación).', 'gre-sunat.yml'),
]

# Secretos de GitHub (Settings → Secrets and variables → Actions). Solo NOMBRES.
SECRETOS = {
    'SUNAT_RUC': 'RUC de la empresa con la que entra el robot a SUNAT SOL (va en cada «Environment» de empresa).',
    'SUNAT_USUARIO': 'Usuario SOL de esa empresa (Environment de la empresa).',
    'SUNAT_CLAVE': 'Clave SOL de esa empresa (Environment de la empresa).',
    'SUNAT_CLAVES': 'Lista de claves SOL de varias empresas en un solo secreto, para que una sola máquina baje varias (ahorra minutos). Se revisa con «Verificar SUNAT_CLAVES».',
    'SIRE_CLIENT_ID': 'ID de la aplicación de la API SIRE (se crea en SUNAT SOL → credenciales de API).',
    'SIRE_CLIENT_SECRET': 'Clave de esa aplicación de la API SIRE.',
    'R2_ACCOUNT_ID': 'Cuenta de Cloudflare R2 (donde se guardan los PDF de facturas).',
    'R2_ACCESS_KEY_ID': 'Llave de acceso a R2.',
    'R2_SECRET_ACCESS_KEY': 'Clave secreta de R2.',
    'R2_BUCKET': 'Nombre del «bucket» (depósito) de R2.',
    'SHEETS_WEBHOOK_URL': 'Dirección de la hoja SIRE a la que GitHub avisa al terminar (aviso instantáneo).',
    'SHEETS_WEBHOOK_SECRET': 'Secreto de ese aviso (lo comparte con la propiedad WEBHOOK_SECRET de la hoja).',
    'SHEET_WEBHOOK_URL': 'Igual que SHEETS_WEBHOOK_URL (nombre antiguo, se acepta cualquiera).',
    'SHEET_WEBHOOK_SECRET': 'Igual que SHEETS_WEBHOOK_SECRET (nombre antiguo).',
    'CLASPRC_JSON': 'Permiso de Google para que los robots de despliegue suban el código a las hojas (archivo .clasprc.json de clasp). Si vence, los «Desplegar …» fallan.',
    'SCRIPT_ID': 'ID del proyecto Apps Script del Panel SIRE.',
    'QUESITO_CORREO': 'Correo de la cuenta de Quesito.pe (guías).',
    'QUESITO_CLAVE': 'Clave de Quesito.pe.',
    'QUESITO_SESION': 'Galletas (cookies) de la sesión de Quesito. Solo aquí, nunca en archivos.',
}

CLAVES = [
    ('GitHub Secrets', 'Claves SOL, API SIRE, R2, Quesito, permiso de clasp', 'github.com/Aquivan/Claude → Settings → Secrets and variables → Actions (y «Environments» para cada empresa)', 'Se pega el valor nuevo con «Update». Nunca se ven después de guardadas. Lista en la pestaña «Robots GitHub» (columna Secretos).'),
    ('Clave de IA (Gemini y otras)', 'Gemini, Groq, Qwen, OpenAI, DeepSeek, OpenRouter', 'Hoja Cobranzas o Vouchers → menú 🧠 Asistente IA → 🔑 Guardar clave de IA (de esta pestaña); audios: 🎤 Guardar clave de Groq', 'Se guarda en Propiedades del script (IA_KEY_<PROVEEDOR>; Gemini usa también GEMINI_API_KEY del bot). El modelo se cambia en IACliente.js (IA_PROVEEDORES_) o en la pestaña del asistente. «🧪 Probar modelos» compara cuál responde mejor.'),
    ('Bot de Telegram (asistente)', 'Token de @BotFather', 'Hoja Cobranzas → menú 🤖 Telegram → 1️⃣ Conectar bot', 'Propiedad TG_BOT_TOKEN. El secreto del webhook (TG_WEBHOOK_SECRETO) se crea solo. Debe ser un bot distinto al de Vouchers.'),
    ('Bot de Telegram (Vouchers)', 'Token del bot original', 'Hoja Sistema de Vouchers → Propiedades del script', 'Propiedades TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_ALLOWED_CHAT_IDS. No reutilizar en el asistente.'),
    ('Token de GitHub (para las hojas)', 'Permite a las hojas leer datos y lanzar robots', 'Cada hoja: menú → 🔑 Token de GitHub (Retenciones, Honorarios, Notificaciones, Detracciones, Guías, Telegram)', 'Propiedades RET_/HON_/NOT_/DET_/GR_/TG_GITHUB_TOKEN. Se crea en GitHub → Settings → Developer settings → Fine-grained tokens, con permiso «Actions: Read and write» y «Contents: Read» sobre Aquivan/Claude. Vence: renovarlo y pegarlo en cada hoja.'),
    ('WhatsApp (Meta)', 'Token de la app de Meta, número, verificación', 'Hoja Vouchers WhatsApp → menú 📲 WhatsApp → 1. Configurar; y 2. Datos para Cloudflare y Meta', 'Propiedades WA_* (WA_VERIFY, WA_GAS_TOKEN…). El puente Cloudflare (worker.js) usa sus propias variables: VERIFY_TOKEN, APP_SECRET, GAS_URL, GAS_TOKEN (en el panel de Cloudflare → Workers → Settings → Variables). Los números autorizados solo en el menú «Números autorizados».'),
    ('Token de GitHub de Declaraciones', 'La hoja Declaraciones lanza su robot', 'Hoja Declaraciones · Grupo → menú 📑 Declaraciones → 🔑 Guardar token de GitHub', 'Propiedad DEC_GITHUB_TOKEN (permiso «Actions: Read and write»). La llave de un solo uso para recibir las constancias la crea la hoja sola (DEC_LLAVES, vence en 6 h).'),
    ('Repositorio y rama', 'Dónde corren los robots', 'Hoja Cobranzas → pestaña 🤖 Telegram (Repositorio de GitHub, Rama de GitHub)', 'Si se cambia de repositorio o rama, se cambia ahí y en las pestañas Config de cada hoja.'),
    ('Límite de minutos', 'Minutos gratis de GitHub al mes', 'Propiedad del script TGM_LIMITE en Cobranzas', 'Por defecto 2000. Solo sirve para los avisos de % (comando «minutos»).'),
    ('Conexión Vouchers ↔ Cobranzas', 'El Asistente IA y la Mesa de la hoja de Vouchers usan Cobranzas', 'Propiedades VIA_CLAVE (Vouchers) y VCH_CLAVE (Cobranzas)', 'Se crean y registran solas la primera vez. Para cambiarla: borrar VCH_CLAVE en Cobranzas y VIA_CLAVE en Vouchers; se vuelve a crear sola.'),
]

PROPS = {
    'GEMINI_API_KEY': 'Clave de Gemini del bot de Vouchers (también la usa la IA si no hay otra).',
    'CIA_KEY_GEMINIGOOGLE': 'Clave de Gemini guardada por la conciliación con IA.',
    'MODELOS_GEMINI': 'Lista de modelos de Gemini a probar en orden.',
    'TGM_LIMITE': 'Límite de minutos de GitHub por mes (por defecto 2000).',
    'TGM_ESTADO': 'Lo que va contando el medidor de minutos (no tocar).',
    'MESA_ETAPA': 'Etapa del recálculo pedido por la Mesa (cola, cálculo, espera).',
    'MESA_ULTIMA': 'Hora de la última actualización hecha desde la Mesa.',
    'VCO_DESDE': 'Desde qué fecha se copian solos los datos de Fotos a Originales.',
    'VIA_CLAVE': 'Clave compartida hoja de Vouchers ↔ Cobranzas.',
    'WA_VERIFY': 'Palabra de verificación del webhook de WhatsApp (la misma en Cloudflare).',
    'WA_GAS_TOKEN': 'Secreto con el que el puente de Cloudflare entra a la hoja de WhatsApp.',
    'DEC_GITHUB_TOKEN': 'Token de GitHub de la hoja Declaraciones (lanza su robot).',
    'DEC_LLAVES': 'Llaves de un solo uso para recibir las constancias (las crea la hoja; vencen en 6 h).',
    'WEBHOOK_SECRET': 'Secreto del aviso instantáneo GitHub → hoja SIRE.',
    'HORA_EJECUCION_DIARIA_PERU': 'Hora de la descarga diaria puntual (hora de Lima).',
    'TGR_DIAS_ATRAS': 'Cuántos días atrás mira el bot los pagos sin retención.',
    'R2_URL_BASE': 'Dirección pública de Cloudflare R2 para los PDF de facturas.',
    'TGP_MODELO_LECTOR': 'Modelo de IA que lee los documentos en «Procesar documento».',
}

COMANDOS = [
    ('ayuda / /ayuda', 'Telegram y WhatsApp («ayuda temas»)', 'Centro de ayuda por temas (el mismo de la hoja).'),
    ('pregunta libre', 'Ambos', 'Cualquier pregunta: facturas por cobrar o pagar, N/C, pagos, vouchers, SIRE, retenciones, detracciones, honorarios, buzón.'),
    ('foto o PDF', 'Ambos', 'Analizar y cruzar, 📥 Registrar como voucher, 🧾 Procesar documento (lee cada página y completa la factura).'),
    ('/resumen /cobrar /pagar /vencidas', 'Telegram (y textos parecidos en WhatsApp)', 'Respuestas rápidas sin IA.'),
    ('/notificaciones /detracciones /retenciones /honorarios /tc', 'Telegram', 'Listas rápidas con PDF; tipo de cambio SUNAT.'),
    ('/emitir · emitir', 'Ambos', 'Retenciones (CRE) pendientes: 👁 vista previa y ✅ emitir (pide confirmar; solo autorizados).'),
    ('guía …', 'Ambos', 'Guía de remisión con fotos/PDF + datos; vista previa y emitir con aprobación (Quesito o SUNAT).'),
    ('/sire · sire empresa e 202609', 'Ambos', 'SIRE solo reporte (rápido) de una, varias o todas las empresas.'),
    ('/descargar · /estado', 'Telegram', 'Lanzar una descarga de SUNAT y ver cómo terminó cada robot (🔁 reintentar).'),
    ('procesados', 'Ambos', 'Vouchers registrados por tanda y completar el RUC que falte.'),
    ('releer Originales 2666', 'Ambos', 'Volver a leer con IA la página de una fila de Vouchers.'),
    ('ruc <nombre>', 'Ambos', 'Buscar el RUC por nombre en el padrón de SUNAT.'),
    ('deshacer · /deshacer', 'Ambos', 'Deshace TODO lo que hizo la última acción (filas, archivos, datos).'),
    ('mesa', 'Ambos', 'Manda el enlace de la 🧩 Mesa de conciliación para abrirla en el celular (vale 6 horas).'),
    ('minutos', 'Ambos', 'Cuántos minutos de GitHub se usaron este mes y cuáles robots gastan más.'),
    ('/vencimientos · vencimientos', 'Ambos', 'Cronograma SUNAT (IGV-Renta, PLAME, SIRE) por último dígito del RUC.'),
    ('en vivo sí / en vivo no', 'Ambos', 'Ver la pantalla del robot (SUNAT / Quesito) mientras trabaja.'),
    ('/avisos · /recordatorios · /usuarios · /olvidar', 'Telegram', 'Elegir avisos, ver recordatorios, aprobar personas (admin), empezar la conversación de cero.'),
]

FLUJOS = [
    ('Voucher que llega', '1) La persona manda la foto/PDF por Telegram, WhatsApp o lo sube a la carpeta «Nuevos». 2) La hoja de Vouchers lo lee con Gemini (VoucherProcessor.js) y escribe una fila en Originales o Fotos. 3) Cada 10 min Cobranzas lo lee (Fuentes.js), el motor lo cruza con la factura indicada en «Tipo y N° Doc.» o la sugiere (✅ Conciliar). 4) Si falta algo, se completa en la Mesa, en la hoja o por el bot.'),
    ('SIRE diario', '1) De madrugada se lanza «SIRE completo» (la hoja lo pide a hora exacta porque el reloj de GitHub se atrasa). 2) sire_client.py pide el reporte a la API de SUNAT; si SUNAT está lenta sale «pendiente» y se reintenta. 3) Se convierte a CSV, se bajan PDF/XML y se suben a R2. 4) Se avisa a la hoja SIRE, que importa a las Liquidaciones IGV. 5) Cobranzas lo lee en su próxima actualización.'),
    ('Cruce en la 🧩 Mesa', '1) Menú 🧠 Asistente IA → 🧩 Mesa (o «mesa» por el bot). 2) Elegir por pagar/cobrar, empresa o grupo. 3) Arrastrar desde ⦿ del voucher a la factura (o al revés); poner monto por línea si hace falta. 4) 💾 Guardar: escribe en la columna «Tipo y N° Doc.» del voucher y anota en _Mesa. 5) Cobranzas recalcula (⚡ Recalcular ahora para no esperar). 6) ↩️ Deshacer o 🧹 Quitar cruces si se equivocó.'),
    ('Retención (CRE)', '1) El motor detecta pagos a proveedores que debían retener 3% y no tienen CRE. 2) /emitir lista los pendientes. 3) 👁 Vista previa: el robot llena SUNAT SEE-SOL y se detiene. 4) ✅ Emitir solo con confirmación expresa. 5) El robot avisa el número del CRE.'),
    ('Guía de remisión (GRE)', '1) Fila en la hoja Guías, o fotos + texto por el bot. 2) 👁 Vista previa (Quesito o SUNAT, sin emitir). 3) ✅ Emitir con aprobación. 4) Si aparece captcha, la persona lo resuelve desde Telegram/WhatsApp.'),
    ('Declaraciones (PDT 621/601/626)', '1) El día 28 (o a mano: 📑 Declaraciones → ⬇ Pedir a SUNAT) la hoja crea una llave de un solo uso y lanza el robot. 2) El robot entra a SOL → Consulta de Declaraciones y Pagos, busca los últimos meses y le pregunta a la hoja cuáles le faltan. 3) Por cada una nueva abre la constancia, baja el PDF y lo manda a la hoja (nada queda en GitHub). 4) La hoja guarda el PDF en Drive, marca la última presentada como Vigente y las anteriores como Respaldo, y rehace 📊 Panel, 🗂 Por periodo, 🧾 Tributos y 🔢 Casillas.'),
    ('Devolución de un proveedor', 'En el registro manual o en la Mesa se marca «DEVOLUCION op <número>» con el monto; se une con línea al depósito, a la factura o a la N/C. Así el saldo a favor no queda «sin aplicar».'),
    ('Cambio de código', '1) Se cambia el archivo en la carpeta del proyecto. 2) Se explica en la Ayuda y en este manual. 3) Se sube a GitHub (rama de trabajo y luego la rama principal claude/python-codes-izve18). 4) El robot «Desplegar …» de esa carpeta lo pasa a la hoja. 5) Se prueba en la hoja.'),
]

MANTENIMIENTO = [
    ('Si un robot de SUNAT falla', 'Ver el mensaje en Telegram o /estado. «SUNAT lenta», «Timeout» o «HTTP 5xx» casi siempre es SUNAT: se reintenta solo o con 🔁. Si dice clave incorrecta, revisar SUNAT_CLAVE del Environment de esa empresa.'),
    ('Si un «Desplegar …» falla', 'Casi siempre es CLASPRC_JSON vencido: volver a iniciar sesión con clasp y pegar el .clasprc.json nuevo en el secreto.'),
    ('Si la IA no responde', 'Clave vencida o modelo saturado: «🧪 Probar modelos» y cambiar de modelo o pegar clave nueva (🔑 Guardar clave de IA).'),
    ('Si una hoja no ve datos nuevos', 'Revisar el token de GitHub de esa hoja (menú → 🔑) y que la rama en Config sea la correcta.'),
    ('Ramas de GitHub', 'Los robots y hojas usan la rama claude/python-codes-izve18. Los cambios se hacen en una rama de trabajo y se unen a esa.'),
    ('Respaldos', 'Cobranzas respalda sola el registro manual y reasignaciones (Respaldos.js). El código de Vouchers se respalda cada lunes en vouchers_bot_respaldo/.'),
    ('Repositorio público', 'Mientras el repositorio sea público, sus datos (facturas, buzón, etc.) se pueden ver. Se recomienda pasarlo a privado: GitHub → Settings → General → Danger Zone → Change visibility. Privado gasta minutos (2,000 gratis al mes): ver «minutos».'),
    ('Agregar una empresa', 'Agregarla en empresas.json, crear su Environment en GitHub con SUNAT_RUC / SUNAT_USUARIO / SUNAT_CLAVE (y su línea en SUNAT_CLAVES), y verificar con «Verificar SUNAT_CLAVES».'),
]

GLOSARIO = [
    ('Apps Script', 'El lenguaje de programación dentro de las hojas de Google (parecido a JavaScript). Archivos .js / .gs y pantallas .html.'),
    ('GitHub', 'Sitio donde se guarda el código y donde corren los robots (GitHub Actions).'),
    ('Workflow / robot (.yml)', 'Receta que le dice a GitHub qué programa correr, cuándo y con qué claves.'),
    ('Cron', 'Horario automático de un robot. Está en hora UTC: Lima = UTC − 5.'),
    ('Secret / Environment', 'Lugar seguro de GitHub donde se guardan claves. Un Environment agrupa las claves de una empresa.'),
    ('Propiedades del script', 'Lugar seguro de cada hoja de Google donde se guardan claves y ajustes (Extensiones → Apps Script → ⚙️ Configuración del proyecto).'),
    ('clasp', 'Herramienta de Google para subir código a Apps Script desde GitHub.'),
    ('Webhook / aplicación web', 'Dirección de internet de una hoja a la que Telegram, WhatsApp o GitHub le mandan mensajes (doPost / doGet).'),
    ('Disparador (trigger)', 'Tarea automática de la hoja (cada 10 min, cada hora, a una hora fija).'),
    ('SIRE', 'Sistema Integrado de Registros Electrónicos de SUNAT (registro de compras y ventas).'),
    ('SOL', 'SUNAT Operaciones en Línea: el portal con usuario y clave SOL.'),
    ('CRE', 'Comprobante de Retención Electrónico (3% del IGV).'),
    ('GRE', 'Guía de Remisión Electrónica.'),
    ('SPOT / detracción', 'Depósito en el Banco de la Nación que se descuenta al pagar ciertas facturas.'),
    ('RHE', 'Recibo por Honorarios Electrónico.'),
    ('SSCO', 'Sujetos Sin Capacidad Operativa (lista de SUNAT de empresas observadas).'),
    ('R2', 'Almacenamiento de archivos de Cloudflare donde están los PDF de facturas.'),
    ('Motor de cruce', 'Motor.js: decide qué pago va a qué factura y calcula el saldo.'),
    ('Prefijo (MESA_, TG_, VCO_…)', 'Las funciones de cada módulo empiezan con las mismas letras para no mezclarse. Si el nombre termina en «_» es interna (no aparece en menús).'),
    ('Minutos de GitHub', 'Tiempo de máquina que gastan los robots. Público = gratis; privado = 2,000 min gratis al mes.'),
]

# Cada mejora nueva: sumar una línea aquí (la más nueva arriba).
HISTORIAL = [
    ('24/11/2026', '📥 Saldos iniciales y facturas fuera de SIRE', 'SaldosIniciales.js + Mesa (botón 📥 Saldos iniciales) + menú 💼 Cobranzas: hoja «📥 Saldos iniciales» (empresa, lado, RUC, nombre, tipo, serie, número, emisión, vence, moneda, total, saldo al corte, fecha de corte, origen…). Se carga pegando o subiendo un Excel/CSV de Contasis u otro programa (INI_parsear_ reconoce las columnas por su título, montos en S/ y US$, el formato agrupado por proveedor y deja fuera lo cancelado), eligiendo del SIRE lo emitido antes del corte (INI_delSire_) o una por una; siempre con vista previa. En el cruce (Actualizar.js) entran después de las del SIRE y sin el filtro «desde»; si el saldo es menor que el total, la diferencia va como «📥 Pagado antes del corte»; las N/C, vouchers, retenciones y detracciones de antes del corte de esas facturas no se descuentan otra vez (INI_filtrarAntesDelCorte_). En la Mesa llevan la marca 📥 saldo inicial / fuera de SIRE. Respaldada como las demás hojas manuales. VERSION_CALCULO_ 16.'),
    ('24/11/2026', '🏢 Mesa: varias empresas a la vez', 'MesaVista.html: el filtro «Empresa ▾» tiene casillas (Seleccionar todo / una / varias). empFiltro() devuelve \'\' (todo el grupo), un RUC o una lista (S.empSel); docVisible/vouVisible usan empEs(). Aplica en Vouchers, Retenciones, Estado de cuenta (Análisis lleva los nombres) y ⬇ Traer de SUNAT (MESA_sireRapido acepta varios RUC separados por coma). Para enviar con varias empresas sale como grupo. También: MESA_sireEstado y MESA_errorVista permitidos en la Mesa web; los errores de pantalla quedan en el 🩺 Registro técnico.'),
    ('24/11/2026', '⚡ Traer de SUNAT: avance paso a paso y Cobranzas al instante', 'Mesa.js: MESA_sireRapido crea un trabajo (propiedad MESA_SRJ_<id>) que avanza por etapas: sunat (corrida de GitHub por su título; anotaciones = cuántos comprobantes o por qué no) → sire (la Liquidación IGV de esa empresa y año cambió después del pedido y lleva ~25 s quieta, o 5 min de espera) → cob (MESA_programarRecalculo_, sin esperar la vuelta de 10 min) → listo. Lo avanza la ventana (MESA_sireEstado cada 8 s, muestra 1-4 con ✅/⏳ y recarga la Mesa al final) y, si se cerró, el disparador MESA_sireSeguir cada minuto. Telegram/WhatsApp (/sire): TGS_avisarFin_ también deja el trabajo en etapa sire. Antes la ventana se quedaba en «✅ Pedido» y Cobranzas tomaba lo nuevo hasta 10 min después.'),
    ('24/11/2026', '⚡ Escribir RUC al instante', 'TG_Procesados.js: TGQ_rucElegirFilas_ y TGQ_rucElegirVarios_ escriben el RUC con ANX_aplicarDet_(…, {sinRecalcular:true}) y dejan el recálculo de Cobranzas a TGP_recalcularLuego_ (disparador de una vez ~1 min después, uno solo aunque se elijan varios seguidos) vía TGQ_recalcAparte_. Antes la ventana 🔎 Identificar RUC, la Mesa, el Portal y WhatsApp esperaban 1–2 min en «Escribiendo…». El ✅ avisa que Cobranzas se actualiza sola en ~1–2 min.'),
    ('24/11/2026', '🧭 Mesa: barras del Estado de cuenta y de Para enviar ordenadas', 'MesaVista.html: #repBar en dos filas (título + pestañas de detalle + acciones 📨 Para enviar / 📋 Copiar / 🖨 Imprimir; abajo filtros ▾ tipo Excel Ver, Facturas, Vouchers, Agrupar, Orden, búsqueda, abrir/cerrar y cambios sin guardar). #ecBar en dos filas (título, Desde–Hasta, nivel, ✖ Cerrar; abajo Moneda ▾, Pagos a cuenta ▾, firma, nota y «Enviar como»: PDF, Imagen, Copiar imagen, Copiar texto, Imprimir). Los controles originales quedan ocultos y siguen mandando; la guía de colores no sale en el Estado de cuenta.'),
    ('24/11/2026', '🗑 Deshacer una tanda: más a mano', 'Botón en 📋 Menú (admin), «🗑 Deshacer una de estas tandas» debajo del resultado de Procesados (TGX_listaTG_ con los nombres de esas tandas) y en la hoja de Cobranzas: 💼 Cobranzas → 📋 Vouchers procesados → 🗑 Deshacer una tanda (TGX_menuAbrir: ventana con las 15 tandas más recientes, confirmación, TGX_hojaDeshacer). La lógica de borrar quedó en TGX_deshacer_ (Telegram y hoja).'),
    ('24/11/2026', '📋 «Procesados hoy» también por fecha de procesamiento', 'TG_Procesados.js: «hoy», «ayer» o una fecha buscan la fecha del nombre de la tanda O la columna «Fecha Procesamiento» de la hoja de Vouchers (TGQ_procDma_): un PDF «04-11-26 Edit.pdf» procesado hoy sale en «procesados hoy». /procesados y el botón del menú sin nada = hoy y, si hoy no se procesó nada, lo último procesado (antes decía «No encontré»).'),
    ('24/11/2026', '🧩 Mesa de conciliación rediseñada', 'MesaVista.html: barra superior en dos filas (modo y acciones · FILTROS: Empresa ▾, Proveedor con ☰ lista, Desde–hasta, Moneda ▾, ✖ Limpiar); filtros tipo Excel (XF: buscar, Seleccionar todo, casillas o radios, ORDENAR, ACEPTAR/Cancelar) sobre los controles de siempre, que siguen ocultos; varios proveedores a la vez (S.conSel → contraFiltro().rucs en docVisible/vouVisible); guía «ℹ️ Cómo se usa» plegable (localStorage mesaGuia); vouchers en una línea con ⚙ Más filtros; pestañas Facturas/Vouchers en pantallas angostas. Se quitó el modo 🧾 Retenciones de arriba: con Retenciones en Tipos ▾ aparece «Retenciones ▾» (todas / reasignadas / en factura con ret. de más, en otrosMovs).'),
    ('24/11/2026', '🪟 Estado de cuenta en Mini App', 'TG_EstadoCuenta.js agrega «🪟 Ver en Mini App» (web_app en chat privado, enlace en grupos) con MESA_enlace_ + ?ec=RUC&lado=&er=&vis=&tg=1. MesaVista.html: mesaArranque lee esos parámetros (GitHub Pages: location.search; Google: google.script.url.getLocation si MODO=web), cambia de lado si hace falta, espera la carga, filtra el proveedor, pasa a 📊 Estado de cuenta y abre 📨 Para enviar en la vista pedida; con tg=1, ✖ Cerrar cierra la Mini App (Telegram.WebApp.close; mesa_web/construir.py incluye telegram-web-app.js).'),
    ('24/11/2026', '📨 Estado de cuenta por Telegram', 'TG_EstadoCuenta.js: «estado de cuenta <nombre o RUC>», /cuenta o 📋 Menú → 💰 Cobranzas → 📨 Estado de cuenta. Busca la contraparte en por pagar y por cobrar (MESA_datos con llave propia); tarjeta con filtros 🏢 empresa, 📅 periodo, 👁 vista (Resumen / Por tipo / Detallado) y 💱 moneda (estado en el botón, callback t:ecs). ECS_lineas_ replica ecDatos de la Mesa (lo guardado); ECS_html_ arma el documento formal (resumen, antigüedad, pendientes, por tipo o movimientos) → 📄 PDF (HTML→PDF), 🖼 Imagen (vista previa de Drive del PDF, 1.ª página), 📋 Texto (<pre>) y 📊 Excel (CSV con BOM).'),
    ('24/11/2026', '📑 Estado de cuenta «Por tipo»', 'MesaVista.html (🧩 Mesa de conciliación → 📊 Estado de cuenta y 📨 Para enviar): nivel «📑 Por tipo» que agrupa facturas, N/D, N/C, retenciones, detracciones, pagos (vouchers, con los a cuenta), pagos manuales/efectivo, otros descuentos y devoluciones, cada grupo con su lista y total (porTipoDatos/porTipoHtml sobre ecDatos().L; ecDatos acepta opc.docs y opc.modo). En el Estado de cuenta: por proveedor → empresa → moneda (porTipoE) con totales por tipo arriba; 📋 Copiar (Excel) agrupado. En Para enviar: mismo encabezado formal, resumen y antigüedad + «Detalle por tipo»; PDF, imagen, impresión y copiar texto.'),
    ('24/11/2026', '⏱ Última ejecución y 🗑 deshacer una tanda', 'TG_Tandas.js: /ultima (y «última ejecución», 📋 Menú) lee el 🩺 Registro técnico (TGF_filas_) y muestra la última vuelta de Vouchers (inicio→fin, estado terminó/pausada/cortada, archivo, procesados/errores, lector, desglose, sondeo/paralelo/segundo intento) y las 4 anteriores. 🗑 Deshacer una tanda (admin, /tandas o «deshacer tanda»): TGX_tandas_ arma bloques de filas seguidas con el mismo «Archivo Original» en cada pestaña; confirmación con detalle; no se ejecuta si hay un «inicio» sin «fin» de < 7 min (TGX_procesando_) ni si la tanda cambió (TGX_vigente_); deleteRows y, si no queda otra tanda con ese nombre, el archivo de Procesados a la papelera; luego actualizarTodo_.'),
    ('24/11/2026', '➕ Agregar otra IA para leer vouchers', 'TG_LectoresExtra.js: IA «compatibles con OpenAI» agregadas pegando nombre/url/modelo/clave (Telegram /lectores → ➕ Agregar IA, sesión lect_agregar, el mensaje con la clave se borra; hoja: ➕ Agregar otra IA en LectoresVista, en Vouchers por el canal vch lect_agregar/lect_quitar). Se prueban antes (texto y una imagen de 16×16 para saber si leen imágenes; si no, quedan apagadas). Lista en LECT_EXTRA (sin claves), clave en LECT_KEY_<id>; ids x1, x2… (máx. 6). LECT_cfg_ las suma a LECT_NOMBRES_; LECT_paraVouchers_ las manda con su url; en la hoja de Vouchers LEC_openaiCarga_ usa c.url. 🗑 para quitarlas; 🔧 Modelo lista su /models.'),
    ('24/11/2026', '⏳ Más paciencia con Gemini antes del respaldo', 'Gemini.js: con NVIDIA/Groq prendidos, si todos los Gemini dicen «saturado», se espera 15 s y se prueban una vez más antes de pasar al respaldo (solo si la ejecución lleva menos de ~3 min 20 s). Un Gemini saturado se salta 1 min (antes 2) y «Gemini caído → respaldo primero» dura 1 min (antes 2); sin cupo (429) sigue en 15 min.'),
    ('24/11/2026', '⏱ Lote de 10 sin pasarse de los 6 min', 'PdfProcessor.js: un lote nuevo solo empieza si quedan ~110 s antes del límite (TAM_LOTE × 11 s, máx. 120 s): el 24/11 12:04-12:10 el PDF de 29 páginas se leyó entero en 6 min pero el último lote empezó tarde y Google cortó al poner las imágenes. Si igual falta tiempo para las imágenes, quedan vacías (los datos ya están) y IMG_repararPronto (ImageInsert.js, disparador de una vez en 2 min) llama a «Reparar imágenes faltantes».'),
    ('24/11/2026', '🔁 Segundo intento a Gemini saturado', 'Gemini.js (llamarGeminiSolo_): si un modelo responde 5xx en menos de 10 s, se esperan 8 s y se intenta una vez más el MISMO modelo antes de pasar al siguiente o al respaldo (la saturación suele durar segundos). No con 429 (sin cupo), ni si Google tardó ≥10 s, ni si la ejecución ya lleva más de ~4 min. La espera se suma a «esperando a Gemini saturado» del desglose.'),
    ('24/11/2026', '📦 Lotes de 10 páginas y filas escritas juntas', 'PdfProcessor.js: lote de 10 páginas por consulta a Gemini (antes 5; propiedad del script PAGINAS_POR_LOTE para cambiarlo). Las filas del lote se guardan en memoria (ctx.diferir) y escribirPendientes_ (SheetWriter.js) las escribe con UN setValues, un formato por columna y una confirmación (antes setValues + flush + formato + flush por voucher); si falla, fila por fila como antes. Las imágenes van después, todas con una sola confirmación.'),
    ('24/11/2026', '⚡ Imágenes de celda a la vez y «sin cupo» 15 min', 'PdfProcessor.js: antes de escribir un lote, las páginas con voucher nuevo que no traen imagen de NVIDIA/Groq se convierten A LA VEZ (LEC_imagenesParalelo_ a 800 px) en vez de una por una (~7 s cada una; el 24/11 11:12 fueron 69 s para 13). Lectores.js/Gemini.js: un modelo que responde 429 (sin cupo) se salta 15 min (LEC_SEG_SIN_CUPO_); 503 (saturado) sigue en 2 min.'),
    ('24/11/2026', '💾 No se pierden las páginas ya leídas', 'PdfProcessor.js: en la lectura página por página, si una página falla con todas las IA (p. ej. Groq sin cupo y Gemini saturado) se guardan las páginas ya leídas del lote y se sigue desde la que falló en la próxima vuelta (antes se descartaba todo el lote: el 24/11 a las 11:06 Groq leyó 3 páginas y se perdieron). El sondeo de Gemini se mide aparte en el desglose y el registro guarda el comienzo y el final de la ejecución (REG_logCorto_).'),
    ('24/11/2026', '🩺 Avisos de fallas + 🧹 disparadores de una vez + 🔁 vista previa', 'TG_Fallas.js: aviso «fallas» en 🔔 Mis avisos (prendido una vez para administradores, TGF_prenderAdmins_): TG_vigia (cada hora, no de noche) lee lo nuevo del registro central desde TGF_ULT y avisa ERROR, inicio sin fin (✂️ cortado), Vouchers con errores o «ninguno pudo», procesar al instante con ok:false y disparadores con ⚠️; botón 🔕 (av:fallas). registro_plantilla.js/registro_tecnico.py: los procesos de una vez (.after()) de todos los proyectos se envuelven y borran el disparador que los despertó (e.triggerUid, REG_UNA_VEZ_); REG_revisarDisparadores_ anota una vez al día cuántos hay (⚠️ si ≥15 o repetidos). Vouchers: LEC_vistaPrevia_ reintenta con un archivo nuevo y esperas más largas si Drive da 404; la conversión en paralelo espera hasta ~17 s.'),
    ('24/11/2026', '⚡ Páginas en paralelo y memoria por modelo', 'Hoja de Vouchers (Lectores.js): si Gemini falla un lote de PDF, LEC_leerParalelo_ convierte las 5 páginas en imagen a la vez (LEC_imagenesParalelo_, fetchAll a Drive) y las manda A LA VEZ a NVIDIA (fetchAll); las que fallen se leen una por una como antes (Groq gratis sigue de a una por su límite). Memoria por modelo: un modelo que respondió 429/5xx se salta 2 min (LEC_caido_/LEC_marcarCaido_, Gemini en modelosGemini_ y NVIDIA/Groq en su lista); si todos los Gemini están así y hay respaldo, va directo al respaldo. Al empezar un PDF de más de un lote, LEC_sondeoGemini_ pregunta «ok» en paralelo a los Gemini elegidos y marca los que no responden (Google devuelve todo junto: no dice cuál respondió primero, así que se respeta el orden de /lectores). La espera de «Gemini caído» bajó de 5 a 2 min.'),
    ('24/11/2026', '⏱ Desglose de tiempos de cada procesamiento + imagen reusada', 'Hoja de Vouchers: el «fin» del 🩺 Registro técnico trae «⏱ DESGLOSE»: IA (y cuánto se perdió esperando a Gemini saturado, que puede tardar 40-90 s en contestar 503), imagen en celda (IMG_medir_ en ImageInsert.js), abrir/separar PDF (pdf-lib), leer la hoja (duplicados), escribir filas, pausas y otros; cada intento fallido de Gemini anota «Google tardó X s». ⚡ Cuando NVIDIA/Groq leyó una página de PDF, su imagen (LEC_vistaPrevia_ guarda también la de 800 px en LEC_ULTIMA_MINI_) va directo a la celda sin volver a subirla a Drive ni esperar la miniatura. «Procesar al instante» devuelve también imagen, pdf, indices y geminiSaturado.'),
    ('24/11/2026', '⏩ PDF largos: la siguiente tanda sigue al minuto', 'Triggers.js de la hoja de Vouchers: el disparador de una vez «reintentoAutomaticoPendientes» quedaba en la lista después de correr (Google no lo borra) y programarReintentoAutomatico_ creía que «ya había uno», así que tras cada pausa por tiempo el PDF seguía recién en la vuelta de 10 min (registro técnico: fin 09:44, siguiente inicio 09:49). Ahora el reintento se borra al ejecutarse y programar siempre lo reemplaza por uno nuevo.'),
    ('24/11/2026', '🪪 Tarjetas: botones dentro del mensaje (piloto)', 'TG_Tarjeta.js: TG_tarjeta_(ctx, html, filas) manda o cambia un mensaje enriquecido (Bot API 10.3, sendRichMessage / editMessageText con rich_message) con los botones adentro (<tg-button-row>/<tg-button>, estilos success/danger/primary/link); si Telegram no lo acepta, sale el texto con el teclado de siempre. Se apaga con la propiedad TG_TARJETAS=no. 📋 Menú por secciones (m:cob, m:sunat, m:ia, m:avisos) con ← Atrás; sus opciones usan mc:<comando> (respuesta en mensaje aparte, el menú queda). /lectores, 🔧 Modelo (elegidos en azul, 2 por fila, ← Lectores / ✅ Listo), /ia (tareas y modelos) y /modelos ahora cambian el mismo mensaje y tienen ← IA y lectores / 📋 Menú.'),
    ('24/11/2026', '📋 Lista de Gemini completa en 🔧 Modelo', 'LECT_listaModelos_(gemini): muestra también los alias «-latest» (gemini-flash-latest, gemini-flash-lite-latest) y los anteriores (2.5 Flash…), hasta 20, del más nuevo al más viejo; oculta los que en la versión gratis no tienen cupo o no leen vouchers (pro, omni, nano-banana, transcribe, customtools).'),
    ('24/11/2026', '🔎 A qué modelo apuntan los alias de Gemini', 'PruebaGemini.js (versión 2026-11-24b): antes de probar anota en el 🩺 Registro técnico «alias de Gemini» con la versión, nombre y descripción que Google da para cada alias «-latest» (gemini-flash-latest, gemini-flash-lite-latest, gemini-pro-latest). Prueba también 4 Neon, 4 Carbon, 4 Argon, 3.7 Flash y flash-latest (hasta 20) y salta los de pago o sin cupo gratis (pro, omni, nano-banana, preview). Los resultados de cada modelo se guardan en su propia propiedad (PG_R_n) por el límite de 9 KB.'),
    ('24/11/2026', '🔢 Varios modelos en orden por lector', '/lectores → 🔧 Modelo: se tocan varios modelos en el orden deseado (1️⃣ 2️⃣ 3️⃣…, máx. 6; tocar de nuevo lo quita; ✅ Listo; 🤖 Automático vacía). Texto: «lectores modelo gemini a b c». Ventana de la hoja: lista separada por comas. LECT_CFG guarda modelo[p] = el 1.º (lo usan comparar, /ia y el vigía) y extra[p] = los siguientes; LECT_paraVouchers_ manda modelos[] a la hoja de Vouchers: Gemini prueba esa lista en ese orden (modelosGemini_ con lista; sin respaldo agrega los de siempre) y NVIDIA/Groq pasan al siguiente modelo de la lista antes de cambiar de lector.'),
    ('24/11/2026', '🧪 Probar modelos desde Telegram sin vouchers de prueba', 'TG_Vigia.js: /modelos → 🧪 Probar todos (Gemini, NVIDIA y Groq) o 🧪 Solo Gemini («/modelos gemini»: VIG_gemini_ = los Gemini gratis que ve la clave + su lista, hasta 14). Si no hay 📌 vouchers de prueba, VIG_pruebasRecientes_ usa 3 fotos y 1 PDF ya procesados de la hoja de Vouchers y VIG_calificarMayoria_ califica contra lo que leyó la mayoría (mín. 2 votos; lecturas en propiedades VIG_L_n por el límite de 9 KB). El ranking llega por Telegram y queda en el 🩺 Registro técnico (prueba de modelos · fin).'),
    ('24/11/2026', '🧪 Prueba de modelos Gemini en la hoja de Vouchers', 'PruebaGemini.js: con la clave de la hoja (GEMINI_API_KEY) pone a leer 3 fotos y 1 PDF ya procesados a todos los Gemini que ve la clave (más 4 Hydrogen, 3.8/3.6/3.5 Flash, Flash-Lite…, hasta 14), sin respaldos ni memoria de 404. Anota en el 🩺 Registro técnico el ranking: % de datos iguales a la mayoría (fecha, N° operación, monto, moneda, banco, RUC, beneficiario), segundos por voucher, errores (404 sin acceso, 429 sin cupo, 503 saturado) y los modelos que ve la clave. Arranca sola una vez por versión (PG_VERSION_, desde procesarVouchers) y a pedido con 🤖 Vouchers → 🧪 Probar modelos Gemini. Corre aparte en tandas de 4 min (PG_paso); no cambia ni mueve nada.'),
    ('24/11/2026', '🔁 SIRE: fin del bucle de reintentos', 'Si una corrida «solo reporte» traía compras pero las ventas seguían pendientes en SUNAT, el robot avisaba «llegó» (borraba el pendiente) y luego «pendiente» (lo creaba con 0 intentos): nunca llegaba a 3 y se pedía de nuevo cada ~40 min, día y noche (el registro técnico mostró procesarColaWebhook de 5-6 min). Webhook.js recuerda los intentos 24 h (SIRE_PENDIENTES_HIST): tras 3 reintentos ya no se vuelve a pedir ese día; lo toma la descarga diaria. La cola de importación trabaja 3 min por vuelta (antes 4) para no rozar el límite de 6 min.'),
    ('24/11/2026', '🩺 Registro técnico en todos los sistemas', 'scripts/registro_tecnico.py agrega REG_Registro.js (plantilla scripts/registro_plantilla.js) a Cobranzas, SIRE, Declaraciones, Detracciones, Honorarios, Notificaciones, Retenciones y Guías, y envuelve sus procesos automáticos (la original queda como NOMBRE__reg): anotan inicio, fin con segundos u ERROR con el detalle; un inicio sin fin = Google cortó la ejecución. Cobranzas, SIRE y Declaraciones (y Vouchers y WhatsApp) escriben en la hoja central «🩺 Registro técnico (sistema)»; los que solo tienen permiso sobre su propia hoja (Detracciones, Honorarios, Notificaciones, Retenciones, Guías) en su pestaña oculta «🩺 Registro». Sin permisos nuevos. El asistente lo lee con el conector de Drive (diagnóstico sin capturas).'),
    ('23/11/2026', '⚡ Vouchers más rápidos + ⏱ tiempos', 'WhatsApp: WA_cerrarTandaYa_ cierra la tanda 10 s después del último archivo dentro del mismo doPost (acuse, ¿de quién son? o procesar al instante); WA_cadaMinuto queda de respaldo (30 s). Hoja de Vouchers: escribirFilaVoucher escribe la fila con un solo setValues (celda por celda solo si falla); procesarVouchers espera el bloqueo hasta 30 s en vez de reprogramar 1 min; ejecutarProcesamiento_ devuelve tiempos {total, ia, escribir, lecturas, lector} (TIEMPOS_), que Telegram (TGP_textoTiempos_) y WhatsApp (WA_textoTiempos_) muestran con el resultado.'),
    ('23/11/2026', '🤖 IA de cada tarea · partes 2 a 4: documentos, análisis y chat con respaldo', 'IAT_conRespaldo_(tarea, principal, opts): la IA de siempre y, si falla, NVIDIA y Groq (orden y modelos en /ia y en la hoja). 📄 docs: guías GRE (TGG_gemini_), procesar (TGP_, vía IA_llamarSeguro_), importar (IMP_leerConIA_) y ver adjunto del chat; NVIDIA/Groq reciben fotos y la 1.ª página del PDF (vista previa de Drive 2048 px), los audios van transcritos. 📊 análisis: IA_llamarSeguro_ sin archivos, auditor, conciliación, mapa de importar. 💬 chat: AnalistaIA (tarea chat) avisa «🤖 Respondió NVIDIA (respaldo)». Con respaldo, IA_llamarSeguroSolo_ hace 2 intentos sin esperas; si la principal falló, 5 min directo al respaldo. Panel /ia: resumen + ⚙️ por tarea.'),
    ('23/11/2026', '🤖 IA de cada tarea · parte 1: audios y RUC con respaldo', 'TG_IATareas.js: 🎤 audios (TG_transcribir_ → IAT_transcribir_: Gemini y, si falla, Groq Whisper whisper-large-v3 por /audio/transcriptions) y 🔎 RUC por internet (TGQ_internet_ y TGQ_internetVarios_: Gemini con google_search y, si falla, Groq gpt-oss-120b con browser_search o compound). /ia en Telegram (y en el botón Menú) y 🧠 Asistente IA → 🤖 IA de cada tarea en las hojas (IATVista.html; en Vouchers por el canal vch iat_ver/iat_guardar/iat_modelos): orden, prender/apagar, modelo y uso de hoy por tarea. El 🔭 vigía avisa modelos nuevos de voz y de búsqueda de Groq. Siguen: documentos, análisis y chat.'),
    ('23/11/2026', '🔭 Vigía de modelos de IA', 'TG_Vigia.js: cada lunes 7 am revisa los modelos que leen imágenes de Gemini, NVIDIA y Groq (VIG_VISTOS); los nuevos se prueban contra los 📌 vouchers de prueba (Drive, respuesta correcta en la descripción; se guardan desde «comparar» → 📌) y se avisa a los administradores con ranking (% de datos correctos, s/voucher) y ⭐ Usar (cambia el modelo de ese lector; nunca solo). Avisa si el modelo en uso desaparece y re-prueba todo cada ~28 días. /modelos (buscar, probar todos, solo los que uso, pruebas; «prueba N campo=valor» corrige). En la hoja: 🔭 Buscar y 🧪 Probar en la ventana 🧾 Lectores (Cobranzas y Vouchers, canal vch lect_buscar/lect_probar). WhatsApp: sin avisos (no permite escribir primero sin plantillas pagadas).'),
    ('23/11/2026', '🥇 Gemini 4 Hydrogen lee los vouchers', 'LECT_MODELO_DEF_.gemini = gemini-4-hydrogen (vacío en LECT_CFG = este): la hoja de Vouchers lo prueba primero y, si responde 429/5xx/404, pasa al momento a 3.6 Flash, 3.8 Flash y 3.5 Flash-Lite (modelosGemini_), y luego a NVIDIA y Groq. maxOutputTokens 32768 (Gemini 4 piensa y eso cuenta). «comparar» usa el mismo Hydrogen. Elegido tras «comparar gemini»: Hydrogen 6.6 s y leyó bien D00005004567.'),
    ('23/11/2026', '🧪 «comparar gemini»: todos los Gemini gratis', 'Foto o PDF al bot con «comparar gemini» (administradores): se lee con cada modelo de Gemini con versión gratis que la clave ve hoy (TGNV_GEMINI_GRATIS_: 4 Hydrogen, 3.8 Flash, 3.6 Flash, 3.5 Flash-Lite, 3.1 Flash-Lite, 2.5 Flash-Lite) con las instrucciones reales; ✅ = igual a la mayoría, tiempo de cada uno. «comparar» normal ahora usa el MISMO Gemini que la hoja (el elegido en 🧾 lectores o gemini-3.6-flash) en vez de Flash-Lite.'),
    ('23/11/2026', '🧠 Lectores de respaldo a plena capacidad', 'NVIDIA recibe la imagen con detail: high (si el modelo no lo acepta, se repite sin él) y las páginas de PDF a 2048 px. Opción 🧠 Razonar por lector (NVIDIA y Groq) en /lectores, «lectores razonar nvidia si» y en la ventana de las hojas: sin /no_think ni chat_template_kwargs y con más max_tokens (NVIDIA 16000, Groq 4000). «comparar» usa el mismo modelo, razonamiento y detalle que el respaldo (🧠 junto al nombre). Groq sigue con instrucciones resumidas por su límite gratis.'),
    ('23/11/2026', '🧾 Lectores de respaldo también para PDF', 'NVIDIA y Groq no leen PDF: Lectores.js convierte la página en imagen (vista previa de Drive a 1600 px, como la miniatura de la celda) y se la manda con PROMPT_PDF (Groq: instrucciones resumidas). Un lote de varias páginas lo lee Gemini sin esperas; si falla, PdfProcessor.js lo pide página por página y ahí entran los de respaldo. «comparar» también acepta PDF (primera página). /lectores en el botón Menú de Telegram y en el 📋 Menú.'),
    ('23/11/2026', '🧾 Lectores de vouchers también desde la hoja', 'Menú 🧠 Asistente IA → 🧾 Lectores de vouchers (LectoresVista.html), en Cobranzas y en la hoja de Vouchers (la misma ventana, copiada por asistente-vouchers.yml; allá pide a Cobranzas por el canal vch: lect_ver, lect_guardar, lect_modelos): orden con ▲▼, casilla Prendido, modelo (🔧 Ver lista los que leen imágenes) y uso de hoy; 💾 Guardar avisa al instante a la hoja de Vouchers. Nunca muestra las claves; queda en el registro quién lo cambió.'),
    ('23/11/2026', '🧾 Lectores de vouchers con respaldo automático', 'Si Gemini falla al leer un voucher (saturado, sin cupo, caído), la hoja de Vouchers pasa al momento al siguiente lector: por defecto Gemini → NVIDIA (Nemotron Super VL) → Groq (qwen visión). En Telegram, «lectores» (solo administradores) muestra el orden con botones ⬆️ subir, ⏸ apagar / ▶ prender y 🔧 modelo (lista los modelos que leen imágenes que la clave ve hoy), y cuántos leyó cada uno hoy; también por texto: «lectores nvidia gemini groq» o «lectores modelo groq <id>». Cobranzas guarda la configuración (LECT_CFG, TG_Lectores.js) y la hoja de Vouchers la pide (Lectores.js, caché 10 min, se renueva al cambiarla). NVIDIA y Groq solo leen imágenes: los PDF siempre los lee Gemini. Cuando no lo leyó Gemini, la celda del N° de operación lleva una nota con quién lo leyó. Kimi se quitó de la comparación «comparar» (tardaba ~30 s).'),
    ('23/11/2026', '⚡ Comparar vouchers: respuesta inmediata', 'TGNV_leerTodo_: Gemini, Nemotron y Groq leen en la misma ejecución (en el mensaje del bot), uno tras otro, y la comparación llega apenas terminan (segundos), sin esperas de disparadores entre lectores. Queda un vigía (TGNV_leerPaso a los 6,5 min) solo por si un modelo se cuelga: lo marca «no respondió a tiempo» y sigue con el resto.'),
    ('23/11/2026', '🧪 Comparar lectura de vouchers: también Groq', 'Foto al bot con «nvidia» o «comparar»: Gemini, Nemotron 3.5 Super VL (NVIDIA) y Groq (proveedor «Groq · visión»; el modelo que lee imágenes se elige solo de la lista de la clave: Qwen 3.x 27B, Muse, Llama 4…, guardado en IA_GROQ_VISION). Usa la clave de Groq de 🎤 audios (GROQ_KEY).'),
    ('23/11/2026', '🧪 Voucher «nvidia»: comparación justa y más rápida', 'La prueba usa las instrucciones REALES del lector de vouchers (scripts/copiar_prompt_voucher.py → cobranzas/telegram/TG_PromptVoucher.js, rehecho por «Desplegar Cobranzas» en cada despliegue), compara solo Gemini y Nemotron 3.5 Super VL, usa la foto mediana (~1280 px) y a NVIDIA se le pide responder sin razonar (/no_think y chat_template_kwargs thinking:false; si el modelo no lo acepta se repite sin la opción). Campos: banco, fecha, nOperacion, moneda, monto, proveedor, cliente, idCliente, descripción.'),
    ('23/11/2026', '🧪 Voucher con «nvidia»: Gemini vs NVIDIA', 'TG_Nvidia.js (TGNV_voucher_ / TGNV_leerPaso): foto de voucher al bot con el texto «nvidia» (solo administradores) → se lee con Gemini, Kimi K3.1 Pro y Nemotron 3.5 Super VL, cada uno en su propia ejecución con vigía, y se compara banco, fecha, operación, moneda, monto, quién paga, beneficiario, RUC y cuenta (✅ igual a Gemini / ⚠️ distinto). No escribe en hojas; la foto temporal se borra. PDF: solo Gemini (NVIDIA lee imágenes). La prueba de modelos (/nvidia) ahora mide el tiempo de cada modelo por separado.'),
    ('23/11/2026', '🟩 NVIDIA por Telegram', 'TG_Nvidia.js: un administrador manda la clave nvapi-… en chat privado y el bot borra el mensaje, la guarda (CIA_KEY_NVIDIA / IA_KEY_NVIDIA) y prueba los modelos gratis (CIA_nvProbar); /nvidia repite la prueba; ▶ Usar deja el modelo como «NVIDIA · modelo elegido». El mensaje con la clave se atiende antes que cualquier otra cosa (no llega a la IA).'),
    ('23/11/2026', '🟩 Modelos gratis de NVIDIA: probarlos con la clave', 'Menú 🧠 Asistente IA → 🟩 Modelos gratis de NVIDIA: lista lo que la clave ve hoy (GET /v1/models), prueba los de interés (DeepSeek, Kimi, GLM, Nemotron 3.5, Mistral Large, MiniMax, Gemma 4…) con un pedido corto, mide el tiempo y «Usar este» lo deja en «NVIDIA · modelo elegido» (propiedad IA_NVIDIA_MODELO). Fijos: DeepSeek V4.1 Flash, Nemotron 3.5 Super VL (lee imágenes) y Mistral Large 4. A NVIDIA no se le manda response_format (sinFormatoJson).'),
    ('23/11/2026', '🟩 IA de NVIDIA como opción', 'IACliente.js: «NVIDIA · DeepSeek V4.1 Flash» (texto) y «NVIDIA · Kimi K3» (lee imágenes), por la API compatible con OpenAI de integrate.api.nvidia.com; una sola clave nvapi-… (IA_KEY_NVIDIA / CIA_KEY_NVIDIA). Se elige en la fila 11 «IA a usar» de la pestaña del 🧠 Asistente IA (la lista se renueva sola) y se prueba con 🧪 Probar conexión. El bot de Telegram y la lectura de vouchers siguen con Gemini.'),
    ('19/11/2026', '📅 Vencimientos: verificación de presentados más completa', 'TGV_previo_ ahora pide a la hoja Declaraciones (y al SIRE solo reporte) TODAS las obligaciones pendientes que vencen pronto o vencieron hace poco, no solo las que tocaba avisar ese día, dos veces al día (~2 h antes del aviso y a las 15 h); el aviso espera hasta 40 min a que termine esa descarga (TGV_PREVIO_T) para no listar lo ya presentado; DEC_previo_ acepta repetir el mismo pedido a las 4 h (antes 10 h).'),
    ('18/11/2026', '📅 Vencimientos: SIRE presentado automático', 'Además del mensaje del Buzón («Generación de Registro RVIE y RCE»), TGV_detectarSireRepo_ marca el SIRE como presentado cuando el robot ya recibió de SUNAT el registro generado (Aceptada_venta/compra.zip) y ningún libro quedó solo en propuesta (lectura de GitHub por empresa, como mucho una vez por hora). Igual que el 621, 2 h antes de cada aviso TGV_previo_ pide el SIRE solo reporte de las empresas con el SIRE pendiente, así no avisa «por presentar» lo ya presentado.'),
    ('18/11/2026', '🔒 Buzón SUNAT fuera del repositorio público', 'El robot de notificaciones (notificaciones/scripts/descargar_buzon.py) ya no guarda nada en GitHub: manda la lista y cada documento a la aplicación web de la hoja «Notificaciones · Grupo» (Web.js: estado / archivo / lista / fin) con una llave de un solo uso que crea la hoja (NOT_nuevaLlave_, 6 h); los documentos van directo a Drive y los datos a la pestaña oculta _Datos (si SUNAT responde vacío se conserva lo que había). Lo anterior se migra una vez desde NOT_REF_LEGADO_. Sin cron en GitHub: la piden la hoja (8 y 17 h) y el bot a través de la hoja (TG_notPedir_, metadatos NOT_WEB / NOT_PUENTE). Se borró notificaciones/datos del repositorio (sigue en el historial).'),
    ('18/11/2026', '✔️ Liquidación IGV: verificación de cada comprobante + estado SIRE por mes', 'apps_script/LiquidacionVerificar.js (LVER_): al final de Detalle Compras y Detalle Ventas (después de «Origen», para no mover las fórmulas del tablero) se agregan N/C aplicadas, N/C (detalle), Total neto, Detracción pagada S/ y Constancia (hoja Detracciones · Grupo, ID en ⚙️ Config B15 de Cobranzas), SSCO (pestaña _SSCO SUNAT de Cobranzas) y Validez SUNAT. Esta última la llena el menú ✅ Validar comprobantes con SUNAT: API Consulta Integrada (client_credentials: solo client_id y client_secret, guardados en las propiedades del usuario), 10 consultas a la vez, sigue sola con un disparador y guarda cada respuesta en la pestaña oculta _Validez (reconsulta «no existe» a los 3 días). En el tablero Liquidacion, columnas SIRE Ventas / SIRE Compras por mes (✅ Presentado = Aceptada_*.zip, 🔵 Propuesta). Mesa: botón ⚡ Traer de SUNAT (MESA_sireRapido → sire-solo-reporte.yml).'),
    ('18/11/2026', '🧪 Prueba: reporte SIRE directo desde Apps Script', 'Menú SIRE SUNAT → 🧪 Prueba: reporte SIRE directo (apps_script/SireDirecto.js, funciones SDIR_): el cliente antiguo SireClient.gs con los arreglos de scripts/sire_client.py (presentado→oficial / propuesta, 42209 = esperar el mismo ticket, sin comprobantes 1070/1815, Accept */*). Pide las credenciales SOL + API de la empresa en una ventana (UserProperties, solo de quien las escribe), mide cada paso, cuenta comprobantes, busca uno (ej. FN01-80) y guarda ZIP y TXT en Drive «SIRE · prueba directa». Si Utilities.unzip falla abre el ZIP con un lector propio (deflate envuelto como GZIP). No escribe en las liquidaciones; sirve para decidir si conviene la descarga directa.'),
    ('18/11/2026', '🔎 Identificar RUC: una sola ventana + 👤 Beneficiario en la Mesa', 'La ventana de Identificar RUC pasó a cobranzas/RucVista.html (RucVentana.js, funciones RUCV_ con las mismas TGQ_): la usan el menú 🧠 Asistente IA de Cobranzas (antes pedía filas), el de la hoja de Vouchers (asistente-vouchers.yml la copia y cambia RUCV_x → VIA_x) y la Mesa (botón 🔎 Identificar RUC: la ventana va en un iframe y sus llamadas pasan por MESA_ruc con la llave). La lista de vouchers sin RUC para elegir la arma Cobranzas (vch rucandidatos). «Leer el voucher con IA» desde Cobranzas usa el puente de la hoja de Vouchers (metadato PV_HOJA, lo registra el portal). En la Mesa: filtro 👤 Beneficiario (columna F, con conteo sin RUC / sin empresa) y 🆕 Sin datos (sin RUC, sin empresa y sin factura).'),
    ('18/11/2026', '🔁 Mesa: «Actualizar sola»', 'Casilla arriba en la Mesa (se recuerda por navegador): cada 3 min llama a MESA_version (solo la huella de la memoria: recalculo de Cobranzas, hojas de Cobranzas y Vouchers, guardados) y, si cambió, recarga en silencio con cargar(true, true), conservando filtros y rehaciendo el 📨 estado de cuenta abierto. Espera si hay cambios sin guardar, algo elegido, una ventana abierta o un toque en los últimos 20 s; muestra «actualizado hace X min». Las facturas nuevas siguen dependiendo de la descarga SIRE.'),
    ('13/11/2026', '🔁 Cambiar Original ↔ Foto', 'Un voucher subido como Original que era Foto (o al revés) se cambia: si aún espera en la carpeta de entrada, se mueve a la entrada de la otra pestaña; si ya se procesó, se «deshace y vuelve a procesar»: sus filas se vacían (no se borran, para no mover los números de las demás), el archivo vuelve a la entrada de la otra pestaña y, cuando la hoja lo procesa, lo escrito a mano (columnas O en adelante: RUC, facturas, empresa, revisado…) se repone solo (CTV_reponer). La unidad es el archivo (si un PDF trae varios vouchers, se cambian todos). Telegram/WhatsApp: «cambia el último a foto», «pasa Originales 2705 a fotos» (con confirmación); menú 🧠 Asistente IA → 🔁 Cambiar Original ↔ Foto (Cobranzas y hoja de Vouchers: la fila seleccionada o lo último); portal: 🔁 Pasar a… en el visor y 🔁 en 📥 Pendientes.'),
    ('13/11/2026', 'EscánerPro → Portal de Vouchers', 'En 📤 Subir del portal, botón 📄 Escanear con EscánerPro (aquivan.github.io/escaner, otro repositorio: bordes con IA, captura automática, filtros, PDF de varias páginas). Abierto así, su Exportar muestra «✅ Enviar a Vouchers»: deja el PDF o las fotos en una base del navegador que comparten las dos páginas (mismo sitio aquivan.github.io, sin servidor) y vuelve al portal, que los pone en 📤 Subir con nombre y Original/Foto.'),
    ('13/11/2026', 'Mesa más rápida: memoria y carga liviana', 'La Mesa guarda en memoria (CacheService, comprimido) lo ya armado y lo reutiliza mientras no cambie nada (recalculo de Cobranzas, hoja de Vouchers u hoja de Cobranzas, o un guardado de la Mesa): la segunda vez abre «⚡ al instante». Además abre liviana: los últimos 12 meses y todo lo pendiente (facturas con saldo, vouchers sin aplicar) más lo cruzado con eso; «⬇ Cargar todo el historial» trae lo completo.'),
    ('13/11/2026', 'Mesa de conciliación sin el aviso de Google', 'La Mesa también se publica en GitHub Pages (carpeta mesa/, cobranzas/mesa_web/construir.py, la arma «Desplegar Cobranzas»): misma página, llama a Cobranzas por POST (?canal=mesa → MESA_doPost_, solo las funciones MESA_* y con la llave de 6 horas). El enlace de la Mesa (portal, hoja de Vouchers, bot «mesa») usa esa página cuando responde; si no, la de Google. Cada proyecto publica solo su carpeta en gh-pages (scripts/publicar_pages.sh).'),
    ('13/11/2026', 'Mini App propia del Portal de Vouchers', 'La misma página del portal servida en GitHub Pages (rama gh-pages, carpeta vouchers/; vouchers_portal/miniapp/construir.py, la arma el workflow del portal): sin el aviso de Google; entra sin PIN desde el bot (la firma de Telegram la comprueba Cobranzas con el token del bot, que nunca sale de ahí; la primera vez se entra con usuario y PIN y ese Telegram queda vinculado); botón 📷 QR en Buscar (lector de Telegram: lee el QR de una factura o boleta SUNAT y busca el voucher por serie-número o por el total); pantalla completa y vibración. Llama al portal por POST (doPost) con las mismas funciones públicas. El botón 🧾 Portal de Vouchers del bot la usa cuando está publicada (si no, el portal de Google). Una vez: Settings → Pages → Deploy from a branch → gh-pages.'),
    ('13/11/2026', 'Vencimientos enriquecidos y 📌 Tablero fijo', 'El aviso diario y /vencimientos salen como mensaje enriquecido con tabla (Empresa · Obligación · Periodo · Vence · Estado; lo presentado plegado). /tablero (o 📌 Tablero fijo en el Menú) manda un widget HTML (Bot API 10.4, chat privado) fijado arriba del chat con lo que vence en 7 días; el vigía lo actualiza cada hora (editMessageWidgetData). Si Telegram no acepta el widget, se manda como mensaje enriquecido.'),
    ('13/11/2026', 'Bot de Telegram: avance en vivo y botones grises', 'Mientras la IA trabaja, en el chat privado el avance (Pensando… / Revisando… con los pasos) se muestra como borrador en vivo de Telegram (sendMessageDraft, Bot API 9.5): no deja un mensaje «Pensando…» y desaparece solo cuando llega la respuesta (si no se puede, como antes). Al tocar un botón de acción (✅ Ya presenté, 🚀 Sí, descargar, elegir RUC, emitir…) los botones quedan grises y desactivados (Bot API 10.3) con ✔ en el elegido, en vez de desaparecer: se ve qué se eligió y no se toca dos veces (si Telegram no lo acepta, se quitan como antes). Los botones de colores (verde/rojo/azul, Bot API 9.4) ya estaban.'),
    ('13/11/2026', 'Portal en Telegram: cámara propia', 'Dentro de Telegram el botón de cámara abría la galería (Telegram no respeta «capture»). Ahora 📷 Tomar foto y 📄 Escanear a PDF abren una cámara en la misma página (getUserMedia) con 📸 Tomar y luego ✂️ recortar; si Telegram no da permiso de cámara, se explica: mandar la foto al bot con la cámara de Telegram, elegirla de la galería o abrir el portal en el navegador. Fuera de Telegram todo sigue igual.'),
    ('13/11/2026', 'Portal en Telegram: escanear sin Drive', 'Dentro de Telegram la app de Google Drive no se puede abrir (ERR_UNKNOWN_URL_SCHEME): el botón 📲 Escanear con Google Drive explica las otras formas (📷 Tomar foto / 📄 Escanear a PDF del portal, mandar la foto al bot con la cámara de Telegram, o abrir el portal en el navegador). /portal trae también el botón 🌐 Abrir en el navegador.'),
    ('13/11/2026', 'Portal de Vouchers como Mini App de Telegram', 'Botón 🧾 Portal de Vouchers en el 📋 Menú del bot (y /portal): en el chat privado abre el portal dentro de Telegram (Mini App, botón web_app de la Bot API); en un grupo, como enlace. La dirección la registra el portal al publicarse en los metadatos de la hoja de Vouchers (PV_WEB). Si Telegram no acepta el botón Mini App, el mensaje va con un enlace normal. En WhatsApp «portal» manda el enlace. Los mensajes efímeros de la Bot API 10.2+ sirven en grupos (solo los ve una persona); en el chat privado no aportan, por eso no se usan.'),
    ('13/11/2026', 'Identificar RUC sin saber las filas', 'En el portal (🧠 IA → 🔎 Identificar RUC) y en la hoja de Vouchers (🧠 Asistente IA → 🔎 Identificar RUC, botón 📋 Elegir vouchers sin RUC; se abre solo si no hay filas elegidas o ya tienen RUC): botones 📥 Últimos procesados, 📅 7 días, 📅 30 días y 📋 Todos los que faltan con cuántos hay; filtros por empresa, responsable (quién trajo el voucher: sale del nombre del archivo de la tanda, ej. «26-10-26 Sonia(Edit)» → Sonia), moneda y nombre del proveedor; lista con casillas (fecha, monto, empresa, responsable, fila) y 🔎 Buscar RUC de los marcados (de 150 en 150). Escribir las filas a mano queda como opción avanzada.'),
    ('12/11/2026', 'Detracciones: últimos 30 días y un solo reintento', 'La descarga automática y «⬇ Pedir a SUNAT lo nuevo» revisan solo los últimos 30 días por fecha de pago (antes 3 meses); si el primer mes empieza a la mitad, en la hoja solo se reemplaza desde ese día. Si una empresa falla se reintenta una sola vez (1 hora después, solo ella); una corrida diaria con error ya no se vuelve a pedir entera. «Elegir meses y empresa» sigue bajando meses completos.'),
    ('12/11/2026', 'Detracciones: datos fuera del repositorio, no se borran si SUNAT falla y reintento', 'El robot de detracciones ya no guarda nada en el repositorio público: manda cada mes y cada constancia directo a la hoja (aplicación web con llave de un solo uso; pestaña oculta _Datos) y el registro ya no muestra montos. Si SUNAT responde vacío un mes que tenía depósitos, se vuelve a consultar y, si sigue vacío, se conservan los de la hoja. Las empresas con error se vuelven a pedir solas en 1 hora (hasta 2 veces por día). El bot de Cobranzas pide la descarga a través de la hoja. Lo que había en el repositorio se migró una vez a la hoja.'),
    ('12/11/2026', 'Vencimientos: se revisa SUNAT antes de avisar y PLAME aparte', 'Los días en que toca avisar IGV-Renta/PLAME, ~2 horas antes del aviso, Cobranzas pide a la hoja Declaraciones bajar de SUNAT SOL solo el periodo que vence y solo de las empresas pendientes; a la hora del aviso, lo que ya tiene constancia (PDT 621 → IGV-Renta, PDT 601 → PLAME) se marca solo como presentado y no se avisa. El PLAME va en su propia línea y con su botón ✅ Ya presenté PLAME; solo se pide a las empresas que presentaron PLAME en los últimos 12 meses. Lo marcado antes del 13/11/2026 con ✅ Ya presenté vale para los dos.'),
    ('12/11/2026', 'Identificar RUC: 🗑 borrar alias y 🔍 leer el voucher con IA', 'En cada tarjeta con alias, 🗑 Borrar este alias lo quita de Cobranzas → ⚙️ Config (todas las filas con ese nombre; deja nota). Nuevo botón 🔍 Leer el voucher con IA: la IA lee la imagen del voucher (la misma lectura de 🔁 Releer con IA, sin cambiar la fila), muestra el beneficiario que trae, avisa si es distinto al nombre escrito en la hoja y lista los RUC posibles de ese nombre (✅ Este) o lo busca en SUNAT e internet. En la hoja y en el portal.'),
    ('12/11/2026', 'Identificar RUC: ⚠️ alias con nombre distinto y 🔁 actualizar alias', 'Si el alias guardado en ⚙️ Config (columnas I:J) apunta a un RUC cuyo nombre no se parece al del voucher (ej. QUISPE RIVERA → ENVASES SELECTOS EIRL), la ventana lo marca en rojo con ⚠️ y deja la sugerencia SIN marcar; también en el texto de Telegram/WhatsApp. En cada tarjeta con alias hay una casilla «🔁 Si elijo otro RUC, actualizar el alias de este nombre» (marcada): al elegir otro RUC el alias se cambia en Config (con nota «antes …»). En la hoja y en el portal.'),
    ('12/11/2026', 'Identificar RUC: 📂 Ver la última búsqueda', 'Botón 📂 Ver la última búsqueda en la ventana 🔎 Identificar RUC (hoja y portal; en el portal también en 🧠 IA → 🔎 Identificar RUC): lista las búsquedas en SUNAT e internet de las últimas 6 horas (cuándo, qué, cuántos encontrados / por elegir) y con «Ver» vuelve a abrir su resultado para escribir lo que falte, aunque se haya cerrado la ventana. En la hoja, si se abre 🔎 Identificar RUC sin filas seleccionadas, la ventana igual se abre para usar ese botón.'),
    ('12/11/2026', 'Identificar RUC: ✍️ Escribir los marcados de una vez', 'Los RUC encontrados en SUNAT e internet que se marcan se escriben todos juntos y Cobranzas se recalcula una sola vez (antes una vez por proveedor: con 13 tardaba varios minutos y chocaba con otra escritura: «Ya hay una actualización en curso»). Si algo falla, lo dice.'),
    ('12/11/2026', 'Identificar RUC agrupado por nombre y 🌐 IA en cada tarjeta', 'Los vouchers con el mismo nombre de proveedor salen en una sola tarjeta (lista de vouchers, fecha, monto y total); el RUC elegido (sugerencia, nombre parecido, otras opciones, RUC escrito o búsqueda con IA) se escribe en todos a la vez. Cada tarjeta tiene su botón 🌐 Buscar con IA en SUNAT e internet (busca ese nombre sin escribir nada); la casilla sirve para buscar otro nombre o escribir el RUC. Si una búsqueda falla, lo dice. En la hoja de Vouchers y en el portal.'),
    ('12/11/2026', 'Identificar RUC: nombres parecidos a la vista', 'Cada voucher sin RUC muestra directamente la lista 🔤 Nombres parecidos: RUC — nombre — de dónde sale (otros vouchers, SIRE, honorarios, retenciones) y cuán parecido es, con ✅ Este en cada uno, para comparar y elegir. Si el prefijo del comprobante está mal anotado, se busca en los otros tipos por nombre y se avisa.'),
    ('12/11/2026', 'Identificar RUC: tipo de comprobante', 'El prefijo de «Tipo y Nº Doc.» se respeta (catálogo 10 SUNAT): 01_ factura, 02_ recibo por honorarios, 03_ boleta, 07_ N/C, 08_ N/D. Con 02_ solo se busca en los recibos por honorarios; con 01_ solo en facturas del SIRE.'),
    ('12/11/2026', 'Identificar RUC: siempre con su nombre', 'Cada RUC sugerido muestra la razón social o el nombre con que figura en nuestras fuentes (SIRE, honorarios, retenciones, vouchers); si no figura, lo dice para verificarlo en SUNAT. También en el texto de Telegram/WhatsApp, en la hoja de Vouchers y en el portal.'),
    ('12/11/2026', 'RUC por número de comprobante: corregido', 'Al identificar el RUC por el comprobante del voucher (ej. E001-17), antes se tomaba el emisor de cualquier comprobante con ese número (E001 lo usan miles de emisores). Ahora el nombre del emisor tiene que parecerse al del voucher; también se buscan los recibos por honorarios por su número; si el nombre no coincide queda solo como opción «⚠️ otro nombre». La sugerencia muestra el nombre del emisor.'),
    ('12/11/2026', 'Mesa: 📝 nota en el documento para enviar', 'En 📨 Para enviar, botón 📝 Nota: se escribe cualquier detalle y sale dentro del estado de cuenta o del análisis (arriba, debajo del encabezado, o abajo, antes de la firma), en el PDF, la imagen, la impresión, el texto copiado y el Excel. Se recuerda por proveedor o cliente y empresa en ese navegador.'),
    ('12/11/2026', 'Mesa: glosa opcional, PDF directo y copiar imagen', 'En 📒 Análisis y en 📨 Para enviar: casilla «Glosa» para mostrar u ocultar esa columna (también en Excel y copiar); ⬇ PDF que se descarga directo (A4, horizontal para el análisis, varias páginas); 📋 Copiar imagen al portapapeles para pegar con Ctrl+V en WhatsApp, correo o Word (si el navegador no deja, la descarga).'),
    ('12/11/2026', 'Mesa: razón social completa', 'En el estado de cuenta para enviar, el análisis y el Excel, la empresa del grupo sale con su razón social completa (columna «Razón social» de ⚙️ Config de Cobranzas; si está vacía, la de sus facturas entre empresas del grupo; si no, el alias).'),
    ('12/11/2026', 'Portal de Vouchers: 🧠 IA', 'Pestaña 🧠 IA (permiso editar) con el mismo Asistente IA del menú de la hoja: 💬 Chat (fotos, PDF, Excel; ✅ escribir lo propuesto y ↩️ deshacer), 📋 Analizar procesados, 🔎 Identificar RUC (también botón 🔎 RUC en Buscar y en el visor, con No es este / otras opciones / buscar con IA), 🔗 Completar Originales con Fotos y 🧩 Mesa de conciliación. Usa la conexión de la hoja de Vouchers con Cobranzas (por el puente), sin claves nuevas; todo queda en 🌐 Registro portal.'),
    ('12/11/2026', 'Portal de Vouchers: deshacer y quitar', '↩️ Deshacer mi última corrección (vuelve lo de antes de su último 💾 Guardar, solo si nadie cambió esas celdas después; nota en la hoja y registro) y 🗑 Quitar un voucher subido por error mientras sigue en la entrada (en 📥 Pendientes y en lo recién subido; va a la papelera de Drive 30 días; quien solo sube quita lo suyo).'),
    ('12/11/2026', 'Portal de Vouchers: Drive siempre en la app', 'En Android, 📲 Escanear con Google Drive abre la carpeta de entrada directo en la app de Drive (enlace intent), también desde incógnito u otro navegador, sin pedir iniciar sesión en la web; si la app no está, abre la web.'),
    ('12/11/2026', 'Portal de Vouchers: 📲 Escanear con Google Drive', 'Botón en 📤 Subir: elige Original o Foto y abre la app de Google Drive en la carpeta 📥 de entrada correspondiente para usar su escáner (+ → Escanear → Guardar); luego ⚡ Ya escaneé: procesar ahora. Requiere una cuenta de Google con acceso a la carpeta.'),
    ('12/11/2026', 'Mesa: filtros combinables en la lista', 'En 💳 Vouchers, botones que se combinan: 💳 Vouchers · 🧾 Retenciones · 🏦 Detracciones · ✍️ Manuales · 📄 N/C. La lista muestra juntos los tipos elegidos (por fecha o monto), cada uno con su color y su línea a la factura; las retenciones se pueden pasar a otra factura desde ahí (tocar la retención y luego la factura); detracciones, manuales y N/C abren la ficha de su factura.'),
    ('12/11/2026', 'Vouchers: 🔎 Identificar RUC con opciones', 'La ventana muestra cada voucher con su RUC sugerido: casilla para aceptarlo, ❌ No es este, 📋 Otras opciones (vouchers, empresas del grupo, SIRE, 🧑‍💼 recibos por honorarios, 🧾 retenciones), escribir un RUC o buscar por otro nombre con IA en el padrón de SUNAT e internet, y 🌐 buscar con IA todos los seleccionados aunque ya tengan sugerencia.'),
    ('12/11/2026', 'Portal de Vouchers: mejor recorte en fotos reales', 'Bordes automáticos por el color del papel desde el centro de la foto (funciona con papel celeste/amarillo sobre madera con brillos); ✨ Mejorar ya no resalta lo impreso al reverso ni deja manchas: papel blanco parejo y texto oscuro.'),
    ('12/11/2026', 'Mesa: análisis por factura', 'En 📒 Análisis (Detalle) cada factura es un bloque: línea separadora arriba, fondo alterno, y al final 🧾 «Saldo de la factura» con su compromiso, su amortización y su saldo destacado (rojo = por pagar, verde = a favor) y su estado (pendiente, vencida, cancelada en mm/aaaa, pagado de más). El saldo que va quedando en cada movimiento sale en gris. Compromiso − amortización = saldo en cada factura (también en Excel y copiar).'),
    ('12/11/2026', 'Portal de Vouchers: ✂️ recortar y mejorar', 'Al tomar foto (y en cada página del escáner o foto de galería): bordes del voucher automáticos con 4 esquinas movibles, enderezado de perspectiva, ✨ Mejorar (papel blanco, texto oscuro), girar; todo en el celular. El nombre sugerido sale en gris y se escribe encima sin borrar.'),
    ('11/11/2026', '🌐 Portal web de Vouchers', 'Proyecto aparte con su propia aplicación web: la hoja de Vouchers desde el celular o la PC con usuario y PIN (pestaña 👥 Portal). Buscar y filtrar (sin RUC, sin revisar, duplicados, por retener, empresa, banco, moneda, fechas, montos), ver la imagen y el archivo original (PDF en su página), corregir con confirmación y nota en la hoja, 🔁 releer con IA y ↩️ deshacer (por el puente de la hoja), 📤 subir con 📷 cámara o 📄 escanear varias fotos a un PDF, ⚡ procesar al instante, 📥 pendientes, 📊 resumen, 👥 usuarios y 🌐 registro. Solo 3 funciones públicas; el pase de Drive nunca llega al navegador.'),
    ('07/11/2026', 'Mesa: pago por el total en el análisis', 'En 📒 Análisis el depósito pagado de más se muestra por el total de la operación bajo la última factura que pagó (queda pagada de más, saldo negativo) y la devolución del proveedor va debajo de esa misma factura; «A cuenta» queda solo para depósitos sin factura.'),
    ('06/11/2026', 'Mesa: devoluciones en el análisis', 'En 📒 Análisis cada devolución del proveedor es una línea «Devolución» (cargo que reduce el saldo a favor): bajo la factura pagada de más o bajo el depósito «A cuenta» (lo pagado de más) del que se devolvió. Corregido el signo de las devoluciones ligadas a una factura en el estado para enviar y en 🔎 Detallado.'),
    ('06/11/2026', 'Mesa: cuadre del análisis', 'El 📒 Análisis muestra su cuadre (compromiso − amortización = saldo) y, en «Para enviar», el cruce con el saldo final del estado de cuenta por moneda; si los movimientos de un documento no llegan a su saldo en Cobranzas agrega una línea «Ajuste» y lo avisa; avisa los documentos sin tipo de cambio. La hoja ya no se recorta en el celular.'),
    ('06/11/2026', 'Mesa: 📒 análisis para enviar', 'En 📨 Estado de cuenta para enviar, tercer formato «📒 Análisis»: análisis de documentos del proveedor (o cliente) con encabezado formal, moneda soles/dólares/ambas, Detalle o Resumir y conformidad; 🖨 PDF horizontal, 🖼 imagen, 📋 copiar y ⬇ Excel.'),
    ('06/11/2026', 'Mesa: 📒 análisis de cuenta (tipo Contasis)', 'Nuevo nivel «📒 Análisis» en el Estado de cuenta: por proveedor o cliente, cada documento con compromiso, amortizaciones (pago, retención, detracción, N/C) con su documento y fecha, saldo acumulado y mes de cancelación; Detalle o Resumir; en soles y dólares, solo soles o solo dólares (tipo de cambio del SIRE, nueva columna «T.C.» en 📋 Documentos); totales por proveedor y general; ⬇ Excel, copiar e imprimir.'),
    ('06/11/2026', 'Mesa: con / sin empresa', 'Filtros «Con empresa» y «Sin empresa» en vouchers; en el Estado de cuenta y en el estado para enviar, selector «Vouchers con y sin empresa / Solo con empresa / Solo sin empresa».'),
    ('06/11/2026', 'Mesa: 📨 estado de cuenta para enviar', 'Formato de sistema contable (QuickBooks/Xero/SAP, carta de confirmación de saldos): resumen del periodo con saldo inicial y final, antigüedad de saldos, facturas pendientes, movimientos con saldo acumulado y conformidad; desde/hasta, resumido o detallado; PDF, imagen o copiar.'),
    ('06/11/2026', 'Mesa: ver comprobantes', 'En la ficha de cada factura y en 🧾 Retenciones: ver el comprobante de retención (PDF de la hoja Retenciones, con fecha, retenido y facturas) y la constancia de detracción en el visor.'),
    ('06/11/2026', 'Mesa: completar datos y RUC de varios', '✏️ Completar datos del voucher (empresa que paga, RUC y nombre del beneficiario, nota) escritos en la hoja de Vouchers; filtro Con RUC; 🔎 Buscar RUC de varios vouchers a la vez.'),
    ('06/11/2026', 'Declaraciones: detalle y reportes de contador', 'El robot también baja el PDF oficial «Detalle de la declaración» (621 y 626), también de las ya descargadas. Reportes anuales 📒 IGV-Renta 621, 👷 PLAME 601 y 🧾 Retenciones 626 (meses en columnas, total con fórmula); casillas con su nombre oficial de SUNAT; fechas y periodos con formato correcto.'),
    ('06/11/2026', 'Mesa: recalcular espera al guardado', '⚡ Recalcular ahora (y el recálculo automático) espera a que termine de escribirse lo que se está guardando —de usted o de otra persona— para no calcular con datos a medias.'),
    ('06/11/2026', 'Mesa: 💯 voucher completo', 'Tocando una línea: «Que este voucher pague completo esta factura»; los otros vouchers de la factura solo ponen lo que falte (montos por línea), y lo que les sobre sigue a sus otras facturas.'),
    ('06/11/2026', 'Mesa: orden por fecha y colores', 'Si dos vouchers pagan la misma factura, el más antiguo paga primero también cuando el otro tiene montos por línea (antes el de montos se adelantaba y la Mesa mostraba otra cosa). Colores más distinguibles (devoluciones en rosado, cambios sin guardar con franja morada) y leyenda fija arriba.'),
    ('06/11/2026', 'Mesa: reasignaciones sin huecos', 'Las filas nuevas de 🔁 Reasignar retenciones van al primer hueco de A–E (antes quedaban filas vacías por el cuadro 💡 SUGERIDAS de la derecha).'),
    ('06/11/2026', '📑 Declaraciones · Grupo', 'Proyecto nuevo: PDT 621, 601 PLAME y 626 con constancia PDF y rectificatorias (vigente + respaldo), reportes por periodo, tributos y casillas, descarga mensual el día 28. Los PDF van directo a la hoja (no a GitHub).'),
    ('06/11/2026', 'Detracciones de lunes a viernes', 'La descarga automática de detracciones corre una sola vez al día y solo de lunes a viernes (bot, hoja y reloj de GitHub). A mano se puede cualquier día.'),
    ('06/11/2026', 'Manual del proyecto', 'Este manual (Excel y Markdown) generado desde el código con scripts/generar_manual.py.'),
    ('06/11/2026', '⏱ Minutos de GitHub', 'Medición del mes cada 6 h, avisos al 50/75/90/100% (si el repositorio es privado), resumen los lunes y comando «minutos».'),
    ('06/11/2026', 'Robots de SUNAT más tolerantes', 'SIRE: si SUNAT está lenta queda «pendiente» y se reintenta (sin marcar error). Detracciones: espera hasta ~60 s el menú de SOL. Tiempos máximos en los robots para no gastar minutos colgados.'),
    ('11/2026', '🧩 Mesa de conciliación', 'Cruce con líneas facturas ↔ vouchers, por pagar y por cobrar; monto por línea, retenciones, devoluciones, pago sin voucher, estado de cuenta con antes/después, calculadora, visor de fotos y PDF, historial, deshacer, quitar cruces, ⚡ recalcular ahora; desde Cobranzas, Vouchers y el celular.'),
    ('11/2026', '🔗 Fotos → Originales', 'Copia automática y por menú de lo trabajado en Fotos a Originales, con vista previa y avisos de diferencias.'),
    ('11/2026', 'Visor «Únicos»', 'En el visor de Vouchers, «Únicos» prioriza Originales sobre Fotos.'),
]

# ─────────────────────────────── utilidades ───────────────────────────────

def cron_lima(c):
    try:
        m, h, dom, mon, dow = c.split()
        dias = {'*': 'todos los días', '1': 'los lunes', '1-5': 'de lunes a viernes', '1-6': 'de lunes a sábado'}.get(dow, 'días ' + dow)
        hs = []
        for x in h.split(','):
            hh = (int(x) - 5) % 24
            hs.append('%02d:%02d' % (hh, int(m)))
        return '%s a las %s (Lima)' % (dias, ' y '.join(hs))
    except Exception:
        return c


def tipo_funcion(nombre, en_menu):
    if nombre in en_menu:
        return 'Menú (se elige en la hoja)'
    if nombre in ('doGet', 'doPost'):
        return 'Entrada web (Telegram/WhatsApp/enlace)'
    if nombre in ('onOpen', 'onEdit', 'onInstall'):
        return 'Automática de la hoja'
    if nombre.endswith('_'):
        return 'Interna'
    return 'Pública (pantallas, disparadores u otras hojas)'


def carpeta_proyecto(f):
    p = f.split('/')
    return '/'.join(p[:2]) + '/' if len(p) > 2 and p[1] in ('telegram', 'apps_script', 'scripts', 'emision', 'src', 'worker') else p[0] + '/'

# ─────────────────────────────── armar las tablas ───────────────────────────────

en_menu = {m['fn'] for m in D['menus']}
TABLAS = []  # (pestaña, título, encabezados, filas, anchos)

TABLAS.append(('Inicio', 'Manual del proyecto · cómo leerlo', ['Tema', 'Explicación'], INICIO, [24, 120]))
TABLAS.append(('Mapa general', 'Cómo encaja todo, en 10 pasos', ['Paso', 'Parte', 'Qué hace'], MAPA, [6, 34, 120]))
TABLAS.append(('Proyectos', 'Proyectos del repositorio', ['Proyecto', 'Carpeta', 'Dónde corre', 'Qué hace', 'Robot que lo sube / corre'], PROYECTOS, [30, 30, 30, 80, 40]))

import re as _re


def limpiar(txt):
    """Las descripciones automáticas salen de los comentarios del código: se tapan números largos (RUC, operaciones,
    IDs), líneas de guiones y ejemplos con nombres de terceros, para que el manual no lleve datos de nadie."""
    txt = _re.sub(r'-{4,}|={4,}', ' ', txt)
    txt = _re.sub(r'\d[\d ]{6,}\d', '…', txt)
    txt = _re.sub(r'\b[A-ZÁÉÍÓÚÑ]{3,}(?: [A-ZÁÉÍÓÚÑ.&]{2,})* (?:S\.?A\.?C?\.?S?|E\.?I\.?R\.?L\.?|S\.?R\.?L\.?)\b\.?', '<empresa>', txt)
    return _re.sub(r'\s+', ' ', txt).strip()


arch = []
for a in sorted(D['arch'], key=lambda x: x['f']):
    a['d'] = limpiar(a['d'])
    tipo = 'Pantalla (HTML)' if a['f'].endswith('.html') else ('Python (robot de GitHub)' if a['f'].endswith('.py') else ('Cloudflare Worker' if 'worker' in a['f'] else 'Apps Script'))
    arch.append((carpeta_proyecto(a['f']), a['f'], tipo, a['d'] or '(pantalla o archivo sin descripción al inicio)', a['lineas'], len(a['fns']), ', '.join(a['fns'][:12]) + (' …' if len(a['fns']) > 12 else '')))
TABLAS.append(('Archivos', 'Cada archivo de código y qué hace (leído del comentario al inicio de cada archivo)', ['Carpeta', 'Archivo', 'Tipo', 'Qué hace', 'Líneas', 'Funciones', 'Primeras funciones'], arch, [26, 44, 18, 110, 8, 10, 60]))

fns = []
for a in sorted(D['arch'], key=lambda x: x['f']):
    for n in a['fns']:
        fns.append((a['f'], n, tipo_funcion(n, en_menu)))
TABLAS.append(('Funciones', 'Todas las funciones (filtre por archivo o por tipo)', ['Archivo', 'Función', 'Tipo'], fns, [48, 40, 44]))

rob = []
for w in D['wfs']:
    cu = '; '.join(cron_lima(c) for c in w['crons']) or ('Al subir cambios' if 'push' in w['trig'] else '') or 'Solo a pedido (botón, hoja o bot)'
    if w['crons'] and 'workflow_dispatch' in w['trig']:
        cu += '; también a pedido'
    rob.append((w['f'], w['name'], cu, ', '.join(w['inputs']), ', '.join(w['paths'])[:300], ', '.join(w['secrets']), ', '.join(w['jobs']), limpiar(w['desc'] or '')))
TABLAS.append(('Robots GitHub', 'Robots (workflows) en .github/workflows/ — en GitHub: pestaña Actions', ['Archivo', 'Nombre en GitHub', 'Cuándo corre', 'Datos que pide', 'Se lanza al cambiar', 'Secretos que usa', 'Trabajos', 'Qué hace'], rob, [30, 40, 40, 30, 40, 50, 22, 100]))

TABLAS.append(('Claves y APIs', 'Dónde se cambia cada clave (nunca se escribe su valor aquí)', ['Qué', 'Para qué', 'Dónde se cambia', 'Detalle'], CLAVES, [30, 40, 60, 100]))
sec = [(k, v) for k, v in sorted(SECRETOS.items())]
usados = sorted({s for w in D['wfs'] for s in w['secrets']} - set(SECRETOS))
sec += [(k, '(sin explicación todavía: agregarla en SECRETOS de scripts/generar_manual.py)') for k in usados]
TABLAS.append(('Secretos GitHub', 'Secretos de GitHub (Settings → Secrets and variables → Actions)', ['Nombre', 'Para qué sirve'], sec, [28, 120]))
props = [(k, PROPS.get(k, ''), ', '.join(v)) for k, v in sorted(D['props'].items())]
TABLAS.append(('Propiedades', 'Propiedades del script que lee el código (ajustes y claves guardadas en cada hoja)', ['Nombre', 'Para qué sirve', 'Archivo que la usa'], props, [32, 70, 90]))
men = [(m['menu'], m['item'], m['fn'], m['f']) for m in D['menus']]
TABLAS.append(('Menús', 'Opciones de los menús de las hojas y la función que ejecutan', ['Menú', 'Opción', 'Función', 'Archivo'], men, [36, 60, 34, 44]))
TABLAS.append(('Comandos bot', 'Comandos de Telegram y WhatsApp', ['Escribir', 'Dónde', 'Qué hace'], COMANDOS, [42, 34, 100]))
TABLAS.append(('Flujos', 'Paso a paso de los procesos principales', ['Proceso', 'Pasos'], FLUJOS, [28, 140]))
TABLAS.append(('Mantenimiento', 'Qué hacer cuando algo falla o se quiere cambiar', ['Caso', 'Qué hacer'], MANTENIMIENTO, [30, 140]))
TABLAS.append(('Glosario', 'Palabras técnicas en simple', ['Palabra', 'Significa'], GLOSARIO, [30, 120]))
TABLAS.append(('Historial', 'Mejoras agregadas (la más nueva arriba) — sumar una línea con cada cambio', ['Fecha', 'Mejora', 'Detalle'], HISTORIAL, [14, 34, 120]))

# ─────────────────────────────── Excel ───────────────────────────────

AZUL = PatternFill('solid', fgColor='1F3A5F')
GRIS = PatternFill('solid', fgColor='F1F5F9')
F = Font(name='Arial', size=10)
FB = Font(name='Arial', size=10, bold=True, color='FFFFFF')
FT = Font(name='Arial', size=14, bold=True, color='1F3A5F')
BORDE = Border(bottom=Side(style='thin', color='CBD5E1'))
ARRIBA = Alignment(wrap_text=True, vertical='top')

wb = Workbook()
wb.remove(wb.active)
for nombre, titulo, cab, filas, anchos in TABLAS:
    ws = wb.create_sheet(nombre[:31])
    ws['A1'] = titulo
    ws['A1'].font = FT
    for j, c in enumerate(cab, 1):
        x = ws.cell(row=3, column=j, value=c)
        x.font, x.fill, x.alignment = FB, AZUL, Alignment(wrap_text=True, vertical='center')
    for i, fila in enumerate(filas, 4):
        for j, v in enumerate(fila, 1):
            x = ws.cell(row=i, column=j, value=v)
            x.font, x.alignment, x.border = F, ARRIBA, BORDE
            if i % 2 == 1:
                x.fill = GRIS
    for j, w in enumerate(anchos, 1):
        ws.column_dimensions[get_column_letter(j)].width = w
    ws.freeze_panes = 'A4'
    if len(filas) > 10:
        ws.auto_filter.ref = 'A3:%s%d' % (get_column_letter(len(cab)), len(filas) + 3)

ind = wb['Inicio']
r = len(INICIO) + 6
ind.cell(row=r, column=1, value='Pestañas').font = Font(name='Arial', size=11, bold=True)
for k, (nombre, titulo, *_r) in enumerate(TABLAS[1:], r + 1):
    c = ind.cell(row=k, column=1, value=nombre)
    c.hyperlink = "#'%s'!A1" % nombre
    c.font = Font(name='Arial', size=10, color='1D4ED8', underline='single')
    ind.cell(row=k, column=2, value=titulo).font = F

os.makedirs(os.path.join(RAIZ, 'docs'), exist_ok=True)
xlsx = os.path.join(RAIZ, 'docs', 'MANUAL_DEL_PROYECTO.xlsx')
wb.save(xlsx)

# ─────────────────────────────── Markdown ───────────────────────────────

def md_celda(v):
    return str(v if v is not None else '').replace('|', '\\|').replace('\n', ' ')

md = ['# 📘 Manual del proyecto', '',
      '> Generado con `python3 scripts/generar_manual.py` — no editar a mano: los cambios se hacen en ese script. '
      'La versión Excel está en `docs/MANUAL_DEL_PROYECTO.xlsx`.', '']
md += ['## Índice', ''] + ['- [%s](#%s)' % (t[0], t[0].lower().replace(' ', '-')) for t in TABLAS] + ['']
for nombre, titulo, cab, filas, _ in TABLAS:
    if nombre == 'Funciones':
        md += ['## ' + nombre, '', titulo + ': ver la pestaña «Funciones» del Excel (%d funciones).' % len(filas), '']
        continue
    md += ['## ' + nombre, '', '*' + titulo + '*', '', '| ' + ' | '.join(cab) + ' |', '|' + '---|' * len(cab)]
    md += ['| ' + ' | '.join(md_celda(v) for v in f) + ' |' for f in filas]
    md.append('')
open(os.path.join(RAIZ, 'docs', 'MANUAL_DEL_PROYECTO.md'), 'w', encoding='utf-8').write('\n'.join(md))
print('Listo:', xlsx, '·', len(D['arch']), 'archivos ·', len(fns), 'funciones ·', len(D['wfs']), 'robots')
