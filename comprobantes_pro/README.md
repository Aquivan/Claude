# ⚡ Kontaflux

Proyecto aparte (no depende de otras hojas). Baja las **compras del SIRE** de cada empresa con el **XML**, los **datos (JSON)**
y un **PDF** armado con esos datos; lo guarda **solo en Drive** y arma **un libro por empresa y año**.

- `apps_script/` — la hoja (menú ⚡ Kontaflux, 📊 Panel, 🧮 Consolidado IGV, 🏢 Empresas, 🩺 Registro, 📖 Ayuda) y la aplicación web que atiende al robot.
  - `CP_Liquidacion.js` — libro «🧮 Liquidación IGV AAAA · Empresa» por empresa y año (fórmulas, ✏️ editados, ⚙️ Parámetros, 🗂️ SIRE).
  - `CP_Consolidado.js` — pestaña 🧮 Consolidado IGV (todas las empresas).
  - `CP_Grupo.js` — pestañas 🛒 Compras · Grupo y 💰 Ventas · Grupo (todas las empresas, con selectores).
- El robot guarda en Drive (mes → `_sire`) la propuesta y el registro aceptado del SIRE, con las versiones anteriores renombradas «(hasta fecha)»,
  y manda a la hoja el estado (✅ aceptado tal cual · 🔁 con cambios · 🟡 solo propuesta · ⚠️ presentado sin comprobantes).
- `scripts/` — robot de GitHub (motor rápido): `cp_sunat.py` (SUNAT), `cp_modelo.py` (datos), `cp_pdf.py` (PDF), `cp_robot.py`.
- Workflows: `comprobantes-pro.yml` (robot), `deploy-comprobantes-pro.yml` (sube la hoja), `comprobantes-pro-sondeo.yml` (pruebas).

Motores: 🚀 GitHub (rápido) y ⚙️ Apps Script (sin GitHub). Ambos dejan el mismo «paquete» del mes en Drive (`_datos/_paquete.json`)
y la hoja arma el libro igual. Nada de datos de clientes pasa por el repositorio ni por los registros: solo cantidades.
