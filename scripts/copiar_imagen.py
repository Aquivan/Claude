#!/usr/bin/env python3
"""📸 Copiar selección como imagen en TODAS las hojas del grupo.

Copia scripts/copiar_imagen_plantilla.js y .html a cada proyecto de Apps Script
(CPI_CopiarImagen.js y CPI_CopiarImagenVista.html) y agrega al menú principal de su onOpen
la opción «📸 Copiar selección como imagen» (CPI_abrir). Es idempotente: se puede correr
varias veces. Para cambiar la función se edita SOLO la plantilla y se vuelve a correr.
Uso: python3 scripts/copiar_imagen.py
"""
import os
import re

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = open(os.path.join(RAIZ, 'scripts', 'copiar_imagen_plantilla.js'), encoding='utf-8').read()
HTML = open(os.path.join(RAIZ, 'scripts', 'copiar_imagen_plantilla.html'), encoding='utf-8').read()

# (carpeta del proyecto, archivo con el onOpen)
PROYECTOS = [
    ('apps_script', 'Config.js'),                       # Panel SIRE
    ('cobranzas', 'Config.js'),                         # Cobranzas
    ('comprobantes_pro/apps_script', 'CP_Config.js'),   # ⚡ Kontaflux
    ('cruce_guias/apps_script', 'CG_Config.js'),        # 🔗 Cruce Facturas y Guías
    ('declaraciones/apps_script', 'DEC_Config.js'),     # 📑 Declaraciones
    ('detracciones/apps_script', 'Config.js'),          # 🏦 Detracciones
    ('guias/apps_script', 'GR_Hoja.js'),                # 🚚 Guías
    ('honorarios/apps_script', 'Config.js'),            # 🧑‍💼 Honorarios
    ('notificaciones/apps_script', 'Config.js'),        # 📬 Notificaciones
    ('retenciones/apps_script', 'Config.js'),           # 🧾 Retenciones
    ('vouchers_whatsapp/apps_script', 'WA_Config.js'),  # 📲 Vouchers WhatsApp
    ('vouchers_bot_cambios/src', 'Menu.js'),            # ✨ Sistema de Vouchers
]
ITEM = "    .addSeparator()\n    .addItem('📸 Copiar selección como imagen', 'CPI_abrir')\n"


def poner_menu(ruta):
    txt = open(ruta, encoding='utf-8').read()
    if "'CPI_abrir'" in txt:
        return 'ya tenía el menú'
    i = txt.find('function onOpen')
    j = txt.find('.addToUi()', i)
    if i < 0 or j < 0:
        raise SystemExit('No encontré el menú de onOpen en ' + ruta)
    k = txt.rfind('\n', 0, j) + 1          # inicio de la línea del .addToUi()
    linea = txt[k:j]
    if linea.strip():                       # «.addItem(...).addToUi()» en la misma línea: se corta antes
        txt = txt[:j] + '\n' + ITEM + '    ' + txt[j:]
    else:
        txt = txt[:k] + ITEM + txt[k:]
    open(ruta, 'w', encoding='utf-8').write(txt)
    return 'menú agregado'


def main():
    for carpeta, menu in PROYECTOS:
        d = os.path.join(RAIZ, carpeta)
        open(os.path.join(d, 'CPI_CopiarImagen.js'), 'w', encoding='utf-8').write(JS)
        open(os.path.join(d, 'CPI_CopiarImagenVista.html'), 'w', encoding='utf-8').write(HTML)
        print(f'{carpeta}: archivos al día · {poner_menu(os.path.join(d, menu))}')


if __name__ == '__main__':
    main()
