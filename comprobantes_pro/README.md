# 📒 Comprobantes SUNAT · Pro

Proyecto aparte (no depende de otras hojas). Baja las **compras del SIRE** de cada empresa con el **XML**, los **datos (JSON)**
y un **PDF** armado con esos datos; lo guarda **solo en Drive** y arma **un libro por empresa y año**.

- `apps_script/` — la hoja (menú 📒 Comprobantes Pro, 📊 Panel, 🏢 Empresas, 🩺 Registro, 📖 Ayuda) y la aplicación web que atiende al robot.
- `scripts/` — robot de GitHub (motor rápido): `cp_sunat.py` (SUNAT), `cp_modelo.py` (datos), `cp_pdf.py` (PDF), `cp_robot.py`.
- Workflows: `comprobantes-pro.yml` (robot), `deploy-comprobantes-pro.yml` (sube la hoja), `comprobantes-pro-sondeo.yml` (pruebas).

Motores: 🚀 GitHub (rápido) y ⚙️ Apps Script (sin GitHub). Ambos dejan el mismo «paquete» del mes en Drive (`_datos/_paquete.json`)
y la hoja arma el libro igual. Nada de datos de clientes pasa por el repositorio ni por los registros: solo cantidades.
