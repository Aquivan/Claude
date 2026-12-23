# 💰 Cobros · Grupo

Proyecto aparte (prefijo `CO_`), con hoja propia. Dice **quién nos debe, quién pagó y qué factura pagó**. No se mezcla con los
vouchers de pagos a proveedores.

## Idea

- La lista nace del **dinero que entró al banco**, no de los vouchers: así funciona aunque el cliente no mande nada.
- Al costado de cada depósito va la **factura que paga**: escrita (`F001-234, 235`, `F001-239=500`, `F002-18 tc 3.75`,
  `a cuenta CLIENTE`, `no`), aceptada de la sugerencia o puesta sola si es segura (⚙️ Config → `autoSeguras`).
- El voucher, el «ya deposité» y el efectivo son **avisos**. Voucher y aviso quedan «por confirmar» hasta que el dinero
  aparece; el efectivo hace un recibo numerado que cuenta como cobrado y, si luego se deposita, no se cuenta dos veces.

## De dónde lee (solo lectura)

| Hoja | Qué usa |
|---|---|
| Cuentas por Cobrar y Pagar · Grupo | 📋 Documentos «Por cobrar» y, de 💳 Movimientos, notas, retención, detracción y descuentos. Los «Pago» no se usan |
| 🏦 Bancos · Grupo | Abonos de `_Mov` (sin ITF, intereses, préstamos, Banco de la Nación, repetidos ni pases entre cuentas propias) |

## Archivos (`apps_script/`)

| Archivo | Qué hace |
|---|---|
| `CO_Motor.js` | Las cuentas: saldos, lo escrito, sugerencias, avisos ↔ depósitos. Sin tocar hojas |
| `CO_Reportes.js` | Los reportes en datos: por factura, por cliente, por empresa |
| `CO_Fuentes.js` / `CO_Datos.js` | Traer facturas y depósitos / guardar en pestañas ocultas e historia para deshacer |
| `CO_Acciones.js` | Todo lo que se puede hacer (la hoja, la ventana y Telegram pasan por aquí) |
| `CO_Hojas.js` | Pestañas visibles y lo que se escribe en la columna amarilla |
| `CO_Vista.html` / `CO_Web.js` | La ventana (en la hoja o por enlace de 6 horas) y las puertas web. Recibe el mismo motor de la hoja |
| `CO_Tg.js` | Respuestas para el bot (`cobranzas/telegram/TG_Cobros.js` es solo el puente) |
| `CO_Ia.js` / `CO_Salida.js` | Leer el voucher con Gemini / PDF y Excel |
| `CO_Config.js` / `CO_Ayuda.js` | Menú, ⚙️ Config, registro / 📖 Ayuda |

## Pruebas (datos inventados, sin tocar Google)

```bash
node cobros/pruebas/probar_motor.js && TZ=America/Lima node cobros/pruebas/probar_hoja.js && node cobros/pruebas/probar_ventana.js
```

## Despliegue

`deploy-cobros.yml`: al hacer push con cambios en `cobros/apps_script/`. Tareas remotas: `ping`, `preparar`, `actualizar`, `estado`
(solo devuelven cantidades). La clave de Gemini llega sola desde 🏢 Empresas → 🔑 Claves de IA (`CO_IA_CLAVE`).

## Pendiente

Etapa 2: WhatsApp y enlace con PIN para Ventas. Etapa 3: cierre de mes y que Cobranzas lea lo cobrado aquí.
