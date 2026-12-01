# Reglas del proyecto (las pidió el usuario)

- Responder siempre en español, claro y sin tecnicismos.
- **El 🧠 Asistente IA de Cobranzas y el de la hoja Sistema de Vouchers deben ser SIEMPRE iguales.** Toda ventana o
  función nueva del asistente en `cobranzas/` (ChatPanel, RucVista, VcoVista, LectoresVista, IATVista, menú) va también
  en `vouchers_ia/AsistenteIA.js` (`VIA_x`) en el mismo cambio, y hay que confirmar que `asistente-vouchers.yml` terminó
  bien. Ver `PROYECTOS.md`.
- Una mejora se aplica en TODOS los medios donde corresponda (Telegram, WhatsApp, hoja, Drive), no solo en uno.
- Lo de vouchers vive en el proyecto Sistema de Vouchers (`vouchers_bot_cambios/`), sin depender de Cobranzas, salvo lo
  que es de Cobranzas por naturaleza (bot de Telegram, CRE, SIRE).
- Funciones nuevas: opcionales (encender / apagar), con deshacer, y si fallan no deben trabar el proceso normal.
- Antes de cambios de diseño, proponer y esperar autorización. Si el usuario solo consulta, no cambiar código.
- Antes de borrar o mover archivos del usuario, mostrar la lista y pedir aprobación.
- El repositorio es público: nada de datos de clientes, claves ni nombres de archivos en el código, entradas de
  workflows ni registros.
- Documentar cada función nueva en la Ayuda de la hoja y en el manual (`scripts/generar_manual.py`, HISTORIAL).
- Los repetidos de vouchers se buscan solo en la MISMA pestaña (Originales con Originales, Fotos con Fotos).
