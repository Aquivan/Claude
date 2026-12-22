# 🏦 Bancos · Grupo

Lee los **estados de cuenta de todos los bancos** de todas las empresas del grupo y comprueba, como lo haría un contador, que cada uno cuadre. Sirven PDF con texto, PDF escaneados, Excel, CSV, la página web del banco (.htm) y los .zip del BCP. El resultado va a una hoja propia, **«🏦 Bancos · Grupo»**, y a un libro por empresa y año en Drive.

## Cómo se usa (para el usuario)

1. Los estados de cuenta van en Drive, carpeta **«🏦 Estados de cuenta»** (menú 🏦 Bancos → 📁 Abrir la carpeta). Hay dos formas:
   - soltarlos en **📥 Entrada**, sin ordenar;
   - guardarlos en **Empresa / Año / Banco**.
   - la carpeta de cada empresa **se crea sola cuando llega su primer estado de cuenta**; no se crean de antemano. Las carpetas de empresa vacías salen en **📂 Ordenar** para ir a la papelera (pregunta antes y se puede deshacer).
2. **Todo pasa solo** (cada parte se apaga en ⚙️ Config):
   - ⏰ el robot revisa la carpeta cada **cadaHoras** (1, 2, 3, 4, 6, 8, 12 o 24; por defecto 2) dentro del **horario** (por defecto 7-19, hora de Lima). En GitHub pasa cada hora y la hoja le dice si toca;
   - 👀 con el token de GitHub guardado (menú 🔑), la hoja mira la carpeta **cada 15 minutos** y, apenas termina de subirse algo nuevo, llama al robot sin esperar (**vigilar**);
   - si hay muchos archivos, el robot sigue **tanda tras tanda** hasta terminar (o pide otra vuelta);
   - al terminar, las pestañas se ponen al día y **📂 se ordena solo** (**ordenarAuto**): queda en 🩺 Registro y «↩️ Deshacer el último ordenar» lo regresa;
   - al momento: **📥 Leer ahora**. Solo se lee lo nuevo o lo que cambió.
3. Cada archivo queda con un estado:

   | Estado | Qué significa |
   |---|---|
   | ✅ Cuadra | saldo anterior + abonos − cargos = saldo final, el saldo fila por fila coincide y los totales del banco también |
   | ⚠️ Diferencia | algo no cuadra; dice cuánto y en qué página |
   | ❓ Sin saldo | el banco no trae saldos para comprobar |
   | ❌ No se pudo leer | por ejemplo, una contraseña que no está guardada |
   | ⏭️ No es estado de cuenta | cronograma, carta, estados financieros, informe… que estaba en la carpeta; solo se lista en 📂 Archivos |

4. Pestañas de la hoja:

   | Pestaña | Qué tiene |
   |---|---|
   | 🏠 Panel | cuadro del año; ⬜ marca los meses que faltan |
   | 🏢 General | saldo final, abonos, cargos o neto de cada cuenta y mes, con subtotal por empresa y total del grupo, por moneda. «Detalle = Solo empresas» da el **consolidado por empresa** (todos sus bancos juntos). Con saldos, una fila «≈ en S/» suma soles y dólares con el tipo de cambio SBS de cierre de cada mes (BCRP). Amarillo = a la suma le falta el estado de cuenta de alguna cuenta |
   | 🔎 Movimientos | todos los movimientos, con filtros (también por «🔗 Cruce») |
   | 🔗 Cruces (opcional) | segunda etapa: resumen por empresa y año, lo 🟡 por elegir y lo que está en Detracciones o Declaraciones sin movimiento en el banco (ver abajo) |
   | 📂 Archivos | cada archivo leído, con su estado y un enlace |
   | ✏️ Nombres (pestaña oculta `_Nombres`) | cada estado de cuenta se renombra solo «2026-03 · BCP · S · 1234 · EMPRESA A.pdf» (⚙️ renombrar); guarda el nombre de antes para «↩️ Volver a los nombres de antes» |
   | 🏢 Empresas extra | titulares que no están en la lista del grupo (la hoja los anota sola); usted escribe su RUC y sus estados de cuenta quedan con empresa, sin releer |
   | ⚙️ Config | interruptores y cuentas conocidas |
   | 👥 Grupos (opcional) | usted elige qué empresas van juntas; cada grupo sale como «👥 Nombre» en el filtro Empresa del Panel, General y Movimientos, con su total. Se crea con el menú 👥 y se apaga con ⚙️ Config → grupos = NO |
   | 🩺 Registro | qué hizo el robot con cada archivo |
   | 📖 Ayuda | explicación en palabras simples |

5. **📑 El mismo estado de cuenta en dos archivos** (se subió dos veces, o el mismo mes en PDF, en Excel, en página web o en .zip):
   - se reconoce por la empresa, el banco, la moneda, la cuenta (con o sin guiones es la misma) y casi los mismos movimientos (90 % o más de los dos lados). Un mes suelto y un trimestre que lo incluye **no** son «el mismo»: ahí se marcan solo los movimientos repetidos;
   - se usa **uno solo**: el que ✅ cuadra; si empatan, el leído con texto (no OCR), luego el PDF, luego el de más movimientos y por último el primero que se subió;
   - el otro sale en 📂 Archivos como **«📑 Repetido»** y no se suma en ningún lado;
   - con **📂 Ordenar** (muestra la lista y pregunta antes): otra copia del **mismo formato** va a la **papelera** de Drive; uno de **otro formato** va a la subcarpeta **«📑 Otros formatos»**, junto al principal. «↩️ Deshacer el último ordenar» los regresa y los saca de la papelera;
   - se apaga con ⚙️ Config → mismos = NO.

6. **Libro por empresa y año**, en su carpeta de Drive, con estas pestañas:
   - 📅 Resumen: arriba el **consolidado** de todas las cuentas de la empresa (por moneda y ≈ en soles); luego cada cuenta con saldo inicial, abonos, cargos, ITF, comisiones y saldo final, de enero a diciembre;
   - una pestaña por cuenta, con los movimientos, el subtotal de cada mes y su «🔗 Cruce»;
   - ⚠️ Por revisar.

## Partes

| Qué | Dónde |
|---|---|
| Catálogo de bancos: cómo se reconoce cada banco, títulos de columna, cuenta, moneda, periodo, tipo de movimiento | `scripts/bk_bancos.py` |
| Motor: palabras con su posición → columnas por sus títulos → movimientos. Es el mismo para PDF, OCR y Excel | `scripts/bk_motor.py` |
| Fechas, cargo/abono, corrección con el saldo y **cuadre** | `scripts/bk_cuadre.py` |
| Dejar sin contraseña en Drive (y deshacer) | `scripts/bk_robot.py` (`desbloquear`), `apps_script/BK_Claves.js` |
| Abrir y leer un archivo: contraseña (pikepdf), texto (pdfplumber), OCR (RapidOCR con modelos PP-OCR, y OpenCV para enderezar), Excel/CSV, Docling (opcional) | `scripts/bk_leer.py` |
| IA de respaldo (Gemini, apagada por defecto); lo que lee pasa por el mismo cuadre | `scripts/bk_ia.py` |
| Robot: pregunta a la hoja qué leer, baja de Drive, lee y manda a la hoja | `scripts/bk_robot.py`, workflow `bancos-leer.yml` |
| Pruebas con estados de cuenta **inventados**: BCP, BBVA, Interbank, escaneado torcido, Excel, CSV, solo día (BanBif), fecha al final (Banco de la Nación), página web en .zip, dos meses en un PDF, meses separados por la fecha de corte con «Saldo Final al…», pedido de duplicado, saldo mal escrito, PDF con contraseña y documentos que no son estados de cuenta | `scripts/pruebas/`, workflow `bancos-pruebas.yml` |
| Hoja (Apps Script, prefijo `BK_`) | `apps_script/`, workflow `deploy-bancos.yml` |
| 👥 Grupos de empresas y 💱 tipo de cambio SBS de cierre (API pública del BCRP, series PD04639PD compra y PD04640PD venta) | `apps_script/BK_Grupos.js` |
| ⏰ Lo automático: cada cuántas horas y en qué horario, 👀 vigilante de cada 15 minutos, 📂 ordenar solo y seguir leyendo lo que quedó | `apps_script/BK_Auto.js` |
| 📑 El mismo estado de cuenta en dos archivos: el motor (`BK_mismosMotor_`) no usa hojas y se puede probar solo; la papelera y «📑 Otros formatos» van con 📂 Ordenar | `apps_script/BK_Mismos.js`, `apps_script/BK_Drive.js` |
| 🔗 Cruces (segunda etapa): lee Detracciones · Grupo, Declaraciones · Grupo y Kontaflux; el motor (`BK_cruMotor_`) no usa hojas y se puede probar solo | `apps_script/BK_Cruces.js` |

## Formatos ya probados con estados de cuenta reales

Se probaron con estados de cuenta reales del usuario, que **no** están en el repositorio:

| Banco | Forma | Qué tiene de especial |
|---|---|---|
| BCP | PDF y .zip (página web) | títulos en 3 renglones bajo «REFERENCIAS ADICIONALES»; una sola columna cargo/abono con «-» al final; recuadro «A + B + C − D − E + F − G = H»; un PDF puede traer varios meses (se separa por «PÁGINA 1 DE n»); el resumen de la página web viene dentro de un script |
| BBVA | PDF | la cuenta y la fecha de corte van al **pie**; el saldo final en «SALDO A SU FAVOR» |
| BanBif | PDF | la columna de fecha solo trae el **día** (el mes sale de «Mes: …»); se reconoce por el código 038 del CCI |
| Banco de la Nación | PDF con texto y escaneado | la fecha va en la **última** columna; el saldo, una vez por día; totales con asteriscos «****1,234.56» |
| Interbank | PDF | los títulos de columna son **imagen**: se leen con OCR solo esos títulos |
| Scotiabank | PDF escaneado | el saldo anterior va arriba como «Saldo Final al 31 de …» del mes pasado y el del mes abajo con los totales en sus columnas; varios meses en un PDF sin «PÁGINA 1 DE n» (se separan por la fecha de corte de la cabecera); si el OCR corta la fecha de una fila se usa la fecha valor de al lado |
| Banco de la Nación (detracciones) | PDF escaneado de muchos meses | se separa en un estado de cuenta por mes por la fecha de corte |
| Cualquiera | PDF con contraseña | la contraseña suele ser el RUC de la empresa: se prueba sola (probado con BBVA y BanBif) |
| Cualquiera | PDF con contraseña (2) | ⚙️ Config → desbloquear = SI: una vez abierto, el robot lo deja **sin contraseña** en el mismo archivo de Drive; la versión con contraseña queda guardada en Drive (pestaña oculta `_Claves`, menú 🔐 Volver a poner la contraseña) |
| BanBif | cuenta «CTA SOLES CTE 0000…» | entre «CTA» y el número pueden ir la moneda y el tipo de cuenta |

Los documentos que no son estados de cuenta (cronogramas, cartas, pedidos de duplicado, estados financieros, informes, protestos) quedan ⏭️.

Los Excel armados a mano juntando varios meses (por ejemplo, con Power Query) no son el archivo del banco y no traen saldo anterior ni final: conviene subir el PDF, Excel o .zip original que da la banca por internet.

## Agregar un banco nuevo

Se agrega una línea en `BANCOS` (`scripts/bk_bancos.py`) y en `BK_BANCOS_` (`apps_script/BK_Config.js`), con el nombre y los textos que siempre trae su cabecera.

Si sus títulos de columna usan una palabra que no está en `TITULOS`, se suma ahí.

Después se prueba con un PDF real puesto en la carpeta. Lo que el robot leyó queda en 🩺 Registro: banco, método y columnas encontradas.

## Privacidad (el repositorio es público)

- Los archivos no se guardan en GitHub. El robot los baja de Drive con un permiso de una hora que le da la hoja, los lee en memoria y manda el resultado directo a la hoja.
- El registro de GitHub solo muestra números y estados, por ejemplo «3/10 · ✅ cuadra · 45 mov. · texto». No aparecen nombres, cuentas, montos ni nombres de archivo.
- Las contraseñas de los PDF, la clave de IA y el token de GitHub van en las propiedades del proyecto de la hoja, nunca en la hoja ni en el repositorio.

## Primera vez (instalación)

1. Correr `deploy-bancos.yml` con `accion = crear-proyecto`: crea la hoja y guarda `apps_script/.clasp.json`.
2. Correr `deploy-bancos.yml` con `accion = subir`: sube el código y publica la aplicación web.
3. Abrir la hoja una vez y aceptar los permisos (menú 🏦 Bancos → 🔄 Rehacer pestañas). Así se crea la carpeta «🏦 Estados de cuenta».
4. Poner los estados de cuenta en la carpeta. Después, usar 📥 Leer ahora o esperar la vuelta automática.

## 🔗 Cruces (segunda etapa, sin vouchers)

Opcional: ⚙️ Config → `cruces` = SI / NO. Corre solo después de cada lectura del robot y con el menú 🔗 Cruzar ahora. Las otras hojas **solo se leen**; se encuentran solas en Drive por su nombre, o con su enlace en ⚙️ Config (`hojaDetracciones`, `hojaDeclaraciones`, `hojaKontaflux`; `NO` = no usar esa).

| Qué se cruza | Con qué | Cómo |
|---|---|---|
| Abono en la cuenta del Banco de la Nación | detracción que nos depositaron (Detracciones · Grupo) | empresa + monto + fecha ± `cruceDias` |
| Cargo | detracción que pagamos | igual; si son varias del mismo día en un solo cargo, se suman |
| Cargo | pago a SUNAT (Declaraciones · Grupo, «Importe pagado (banco)») | primero por N° de operación; si no, monto + fecha de presentación |
| Abono | venta (Kontaflux) | total, total menos detracción o menos retención 3 %, factura hasta `cruceDiasFactura` días antes |
| Cargo | compra (Kontaflux) | igual |

- ✅ cruzado: seguro por RUC, nombre o número de factura en la descripción; o una sola factura posible que no le sirve a ningún otro movimiento (redondos desde S/ 100); o la pareja más cercana por ambos lados, con céntimos. Probado con 8 mil movimientos reales y facturas armadas para la prueba: 99 % bien.
- 🟡 posible: varios candidatos o monto redondo. En la pestaña 🔗 Cruces se elige en la lista; se guarda al instante (pestaña oculta `_CruElige`) y vale desde el próximo cruce.
- ⬜ sin pareja: transferencias, depósitos, pagos y detracciones que no se encontraron. ITF, comisiones, intereses, préstamos y planilla no se cruzan.
- 🗑️ Quitar cruces (menú) borra la columna y la pestaña; lo elegido a mano se conserva.
- Pagos a SUNAT con boleta NPS que no están en Declaraciones · Grupo quedan ⬜.

## 🏢 Empresas: la ventanita para agregar o cambiar empresas (todas las hojas)

- **Dónde:** menú 🏢 Empresas → ➕ Agregar o cambiar empresa, en todas las hojas. Código común en
  `.github/actions/empresas/EMP_Formulario.js`, que la acción de la lista copia en cada proyecto como
  `_EmpresasFormulario.js` (no se sube al repositorio).
- **Hoja central:** esta hoja (Bancos), en `BK_Empresas.js`. Las demás le mandan el pedido a su aplicación web
  (`accion: 'emp'`), cerrado con la llave `sha256('kf-form-v1|' + CLASPRC_JSON)`. Esta hoja guarda el pedido cerrado,
  llama al robot y muestra los pasos.
- **Robot:** `.github/workflows/empresas-alta.yml` con `scripts/empresas_alta.py`.
  - `pedido`: prueba la clave en SUNAT; cambia la lista cifrada y SUNAT_CLAVES; guarda el Environment (un trabajo por
    empresa); trae la razón social del padrón; sube la lista; reinstala las hojas; manda las copias de la clave
    (`accion: 'claves_emp'` en Detracciones, Notificaciones y Kontaflux).
  - `revisar`: cada hora, desde el vigilante de esta hoja. Compara las fechas de cambio de SUNAT_CLAVES y de cada
    Environment y vale la más reciente.
  - Si SUNAT_CLAVES cambia, vuelve a cerrar `empresas.llave.2`.
- **Registro de GitHub:** solo cantidades. Los datos viajan cerrados (sobres y artefacto).

### 🔑 Claves de IA (misma idea, para las claves de IA)

- Código común: `.github/actions/empresas/EMP_Ia.js`, copiado en cada proyecto como `_EmpresasIA.js` (no se sube).
- La hoja central (Bancos) guarda las claves en su propiedad `EMP_IA` y prueba cada una antes de aceptarla.
- Cada hoja la pide cerrada con la llave (`ia_dar`), como mucho cada 10 minutos, al usar la IA (`EMP_iaSync_`). La
  escribe donde su código ya la busca: `IA_KEY_…` / `CIA_KEY_…` (por la dirección de la API), `BK_IA_CLAVE`,
  `HON_GEMINI_KEY`, `GEMINI_API_KEY`.
- Lo que una hoja ya tenía se aporta solo. Un cambio hecho con un menú 🔑 viejo (`EMP_iaCambioLocal_`) pasa a la
  central.
- Respaldo: el robot `empresas-alta.yml` (modo `ia` y en cada revisión) mantiene el secreto `IA_CLAVES`, una línea por
  clave:
  - `gemini AIza…`
  - otra IA: `x-nombre CLAVE https://api…/v1 modelo Nombre`
  Si se cambia a mano en GitHub, la central lo trae.

### Primera vez: el permiso EMPRESAS_TOKEN (una sola vez)

GitHub no deja que un robot cambie secretos con su permiso normal.

1. En GitHub: su foto → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate
   new token.
2. Repository access: **Only select repositories** → `Claude`.
3. Permissions → Repository permissions:
   - **Secrets: Read and write**
   - **Environments: Read and write**
   - (Metadata queda en Read.)
4. Copie el token y guárdelo en el repositorio: Settings → Secrets and variables → Actions → New repository secret →
   nombre `EMPRESAS_TOKEN`.
5. Abra la hoja Bancos → 🏢 Empresas → 🔄 Traer cambios de GitHub ahora. La primera vez también activa la ventanita en
   las demás hojas, que se reinstalan solas.

## Pendiente

Cruzar cada movimiento con los vouchers (N° de operación, monto y fecha ±3 días).
