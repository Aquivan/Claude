# Honorarios · Grupo

Recibos por Honorarios Electrónicos **RECIBIDOS** (lo que personas independientes
emitieron a las empresas del grupo), bajados directamente de SUNAT SOL, para todas
las empresas activas de `empresas.json` (las mismas de SIRE).

## Cómo funciona

1. **GitHub Actions** (`.github/workflows/honorarios-descargar.yml`) entra a SOL de
   cada empresa (claves en su Environment = RUC) y usa la opción de SUNAT
   *11.5.1.1.14 "Consulta de RHE recibidos"* (solo lectura), mes por mes:
   - el listado completo del mes (fecha, recibo, estado, emisor, descripción,
     renta bruta, retención de 4ta, neto, pendiente de pago), y
   - **opcional**: el PDF y el XML oficial de cada recibo.

   Guarda en `honorarios/datos/<RUC>/<AAAA>/<MM>/rhe.csv`, `pdf/` y `xml/`.
   Corre solo todos los días (~6:22 a. m. de Lima, mes anterior y actual, con PDF)
   y a mano con: empresa (o todas), mes inicial y final, **PDF sí/no**, guardar.
2. **La hoja "Honorarios · Grupo"** (`honorarios/apps_script/`, menú 🧑‍💼 Honorarios)
   lee esos archivos y arma:
   - **Panel**: por empresa (recibos, renta bruta, retención de 4ta, neto,
     pendiente, revertidos, alertas, PDF) y por mes (renta bruta y retención
     de 4ta para PLAME / 0621).
   - **Recibos**: un renglón por recibo, con enlace al PDF en Drive; revertidos en
     rojo y en naranja los mayores a S/ 1,500 sin retención (¿suspensión de 4ta?).
   - **Por emisor**: cuánto se pagó a cada persona por empresa.
   - Copia los PDF a Drive: `PDF Honorarios/<RUC - Empresa>/<AAAA>/<NN_Mes>/E001-28 - NOMBRE.pdf`.
   - ⚙️ Config: desde qué mes, **Descargar PDF de SUNAT (SI/NO)**, **Copiar PDF a Drive (SI/NO)**.
   - Menú: ⬇ Pedir a SUNAT lo nuevo, o ⬇ un rango de meses / una empresa **con o sin PDF**.

El token de GitHub va solo en Propiedades del script (menú 🔑), nunca en celdas.
Nunca se imprimen claves SOL ni tokens. No toca otros proyectos.

## Archivos

- `scripts/descargar_rhe.py` — descargador (reusa el inicio de sesión SOL de `retenciones/scripts/descargar_cre.py`).
- `apps_script/` — Config.js (menú y parámetros), GitHub.js (lectura del repo y pedidos de descarga), Hojas.js (pestañas), Drive.js (PDF a Drive).
- Despliegue: `.github/workflows/deploy-honorarios.yml` (clasp, igual que Retenciones).
- Hoja: https://docs.google.com/spreadsheets/d/1-dJiKLIFfcVt5htxp7sewCMfy1ne9WUzD1PWKYuc_wk (carpeta Drive "Honorarios · Grupo").

## Descarga diaria puntual (y respaldo)

El programador de GitHub (cron) se atrasa horas y a veces se salta días. Por eso
el disparador diario de la hoja (`*_actualizacionAutomatica`, `Diario.js`) es el
que **pide** la descarga a GitHub a su hora (workflow_dispatch, arranca en
segundos), revisa cada 8 minutos y **importa cuando termina**. El cron del
workflow queda como **respaldo**: las corridas diarias se llaman igual
("… · diario"), van en fila (`concurrency`) y si una ya corrió, la otra no
descarga nada.


## 🤝 Conciliar con Vouchers (pagos, por pagar y retención por mes de pago)

Menú 🧑‍💼 Honorarios → 🤝 Conciliar con Vouchers (`apps_script/Conciliar.js`). Lee (solo lectura) la hoja
"Sistema de Vouchers" (Config → "ID hoja de Vouchers"; si está vacío la busca en Drive) y cruza cada recibo
no revertido con los pagos de la misma empresa a esa persona (por RUC 10, DNI o nombre), entre 15 días antes
y 180 días después de la emisión. Espera la RENTA NETA (bruta − retención de 4ta):

1. el voucher menciona el recibo (E001-68) · 2. un voucher por el neto exacto · 3. un voucher que paga varios
recibos del mismo emisor · 4. varios vouchers que pagan un recibo · 5. un voucher por la renta BRUTA
(⚠️ pagado sin descontar la retención) · 6. pago parcial. Lo que solo coincide por nombre queda 💡 sugerido.

Pestañas: 🤝 Conciliación (✔ / ✖ y 💾 Guardar confirmaciones, guardadas en `_Decisiones honorarios`),
💸 Por pagar (cuentas por pagar por emisor), ❓ Pagos sin recibo (¿falta el RHE?) y 🧾 Retención por pago
(la retención de 4ta por MES DE PAGO, que es la que va a la PLAME / 0621).
El bot de Telegram/WhatsApp (`/honorarios` y la herramienta `honorarios_conciliacion` de la IA) muestra lo por pagar.

## 💸 Cuentas por pagar y 🛡 suspensiones de 4ta (01/12/2026) — `Conciliar.js` + `CuentasPorPagar.js`

Menú **🧑‍💼 Honorarios → 💸 Actualizar cuentas por pagar**. Cruza cada recibo (sin revertidos ni N/C) con los pagos de la hoja
**Sistema de Vouchers** (solo la lee) y con los de **✍️ Pagos en efectivo u otros** (pagos fuera de Vouchers, con enlace al
sustento). Pestañas:

- **💸 Cuentas por pagar**: un renglón por recibo — neto, pagado, saldo, estado (⏰ Vencido / 🔴 Por pagar / 🟡 Parcial /
  ⚠️ Pagó sin retener / 💡 Sugerido / ✅ Pagado), días, **suspensión 4ta**, **retención 8 %** (si correspondía y si se
  hizo bien), cómo se pagó y enlace **🖼 Voucher / 📎 Sustento**. Arriba, el resumen: por pagar, vencido, retenciones no
  aplicadas. ✔ / ✖ en los sugeridos y luego **💾 Guardar confirmaciones**.
- **🛡 Suspensiones**: una fila por emisor y ejercicio. Se agregan solos los emisores con recibos > S/ 1,500; el usuario
  escribe o pega (desde su Excel) el **N° de orden del Formulario 1609** y, si lo sabe, el estado. La constancia vale solo
  para su año; si el emisor pasa el tope anual (Config «Tope anual suspensión 4ta (S/)», 48,125 en 2026) deja de valer.
- **👥 Por pagar por emisor**, **❓ Pagos sin recibo**, **🧾 Retención por pago** (PLAME, por mes de pago).

Config: «Días para vencido» (30), «Cuentas por pagar automático» (SI = se rehace al minuto de cada actualización diaria, en
su propia ejecución; NO = solo desde el menú). Requiere el permiso de Google para leer la hoja de Vouchers (se pide una vez).

**🔎 Verificar suspensiones en SUNAT** (menú, y solo tras cada actualización diaria si Config «Verificar suspensiones en
SUNAT» = SI): la hoja consulta directamente la página pública de SUNAT *Consulta de Solicitud de suspensiones de 4ta
Categoría – Formulario 1609* (RUC + N° de orden, sin Clave SOL ni captcha), escribe Estado (✅ Autorizada / ❌ Rechazada /
⚠️ N° de orden no encontrado), Vigente desde, Verificado el, y guarda una copia en PDF de la respuesta en Drive (carpeta
«Constancias suspensión 4ta», junto a la hoja), enlazada en «Constancia (PDF)». Las ya confirmadas no se vuelven a consultar.

**⚡ Automático al escribir:** al escribir o pegar un RUC o N° de orden en 🛡 Suspensiones, al minuto la hoja consulta SUNAT
sola y rehace 💸 Cuentas por pagar (disparador «al editar» `HCP_alEditar`, que la hoja crea sola la primera vez que se usa
un menú de 💸 / 🛡 / 🔎; se apaga con Config «Verificar suspensiones en SUNAT» = NO).

**➕ Agregar a Suspensiones** (menú, ventana lateral `AgregarSuspension.html`): 🔍 buscar un emisor de la base de recibos por
RUC o nombre (aunque no esté en la lista) y agregarlo con su N° de orden; 📷 subir fotos o PDF de constancias: se leen con el
lector de texto (OCR) de Google Drive → RUC y N° de orden (se pueden corregir antes de agregar); el archivo queda en Drive
(«Constancias suspensión 4ta») con enlace en Nota. Al agregar, la consulta a SUNAT se hace sola al minuto.

**🤖 Lectura con IA:** con una clave de Gemini (menú **🔑 Clave de Gemini**, guardada oculta en Propiedades del script como
`HON_GEMINI_KEY`), las capturas, fotos y PDF se leen con IA, fila por fila (RUC + N° de orden de la MISMA fila, y un
2.º número si lo hay). Sin clave, o si Gemini no responde, se usa el lector de texto de Drive (OCR) sin emparejar a ciegas.

**Cómo se cruza cada recibo con su pago:** de la hoja **Sistema de Vouchers** (Originales y Fotos; un voucher en las dos cuenta
una vez) y de ✍️ Pagos en efectivo u otros. Misma empresa pagadora, misma persona (RUC/DNI válido del voucher o, si no, su
nombre aunque esté en otro orden), mismo monto (neto, o bruto si no se descontó la retención), fecha desde 15 días antes del
recibo. Todas las parejas posibles se asignan empezando por la de **fecha más cercana**, y un voucher **nunca** se usa dos veces.
Un «ID Beneficiario» que no es DNI ni RUC (p. ej. un número de cuenta) se ignora.
