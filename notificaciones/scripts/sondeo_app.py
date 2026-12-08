"""
sondeo_app.py — Proyecto "Notificaciones · Grupo" (solo para investigar, NO usa claves).
Revisa por dentro las apps públicas de SUNAT (App Emprender / App Personas), que muestran el Buzón SOL en el celular,
y lista las direcciones de SUNAT que traen escritas: servidores (…sunat.gob.pe), rutas tipo /v1/…, y cualquier
texto que hable de buzón / notificación / mensaje. Así se buscan nombres de vías directas que no estén en la web.
Solo LEE los archivos de las apps ya bajadas en la carpeta indicada. No se conecta a SUNAT ni usa ninguna clave.
Uso: python sondeo_app.py CARPETA_CON_APKS
"""
import io
import os
import re
import sys
import zipfile
from collections import defaultdict

CARPETA = sys.argv[1] if len(sys.argv) > 1 else "."
HOST = re.compile(rb"[A-Za-z0-9.-]+\.sunat\.gob\.pe")
URL = re.compile(rb"https?://[A-Za-z0-9.-]*sunat\.gob\.pe[A-Za-z0-9/_{}.%?=&:-]*")
RUTA = re.compile(rb"/v[0-9]/[A-Za-z0-9/_{}.-]{3,120}")
CLIENTE = re.compile(rb"clientes(?:sol|extranet|movil|app)[A-Za-z0-9/_-]{0,40}")
PALABRA = re.compile(rb"[A-Za-z0-9/_.-]{0,50}(?:buzon|notifica|mensaj|visornoti|casilla|bandeja)[A-Za-z0-9/_.-]{0,50}", re.I)


def leer_zip(z, prefijo, sale):
    """Guarda el contenido de interés; si dentro hay otro APK (XAPK/APKS), entra también."""
    for info in z.infolist():
        n = info.filename
        if info.file_size > 200 * 1024 * 1024:
            continue
        try:
            datos = z.read(n)
        except Exception:
            continue
        if n.lower().endswith(".apk"):
            try:
                leer_zip(zipfile.ZipFile(io.BytesIO(datos)), prefijo + "/" + n, sale)
            except Exception:
                pass
        elif re.search(r"\.(dex|js|bundle|so|json|xml|properties|html|txt|arsc|cfg|conf)$", n, re.I):
            sale.append((prefijo + "/" + n, datos))


def main():
    apps = [f for f in sorted(os.listdir(CARPETA)) if re.search(r"\.(apk|xapk|apks|zip)$", f, re.I)]
    if not apps:
        print("No se bajó ninguna app en", CARPETA)
        return
    for app in apps:
        print("\n" + "=" * 78 + f"\nAPP: {app} ({os.path.getsize(os.path.join(CARPETA, app)) // 1024} KB)\n" + "=" * 78)
        archivos = []
        try:
            leer_zip(zipfile.ZipFile(os.path.join(CARPETA, app)), "", archivos)
        except Exception as x:
            print("No se pudo abrir:", x)
            continue
        hosts, urls, rutas, clientes = set(), set(), set(), set()
        palabras = defaultdict(set)
        for n, d in archivos:
            hosts.update(h.decode(errors="ignore").lower() for h in HOST.findall(d))
            urls.update(u.decode(errors="ignore") for u in URL.findall(d))
            rutas.update(r.decode(errors="ignore") for r in RUTA.findall(d))
            clientes.update(c.decode(errors="ignore") for c in CLIENTE.findall(d))
            base = n.rsplit("/", 1)[-1]
            for p in PALABRA.findall(d):
                p = p.decode(errors="ignore")
                if "/" in p or "." in p or len(p) < 45:
                    palabras[base].add(p)
        print("Archivos revisados:", len(archivos))
        print("\nSERVIDORES de SUNAT:")
        for h in sorted(hosts):
            print("  ", h)
        print("\nDIRECCIONES completas:")
        for u in sorted(urls)[:150]:
            print("  ", u[:200])
        print("\nRUTAS tipo /v1/… :")
        for r in sorted(rutas)[:200]:
            print("  ", r)
        print("\nPERMISOS (clientes…):", sorted(clientes)[:30])
        print("\nTEXTOS con buzón / notificación / mensaje / casilla / bandeja:")
        total = 0
        for n, ps in sorted(palabras.items()):
            utiles = sorted(p for p in ps if re.search(r"[/._]", p))
            if not utiles:
                continue
            print("  ", n, "→", utiles[:20])
            total += len(utiles)
        if not total:
            print("   (ninguno con forma de ruta o nombre interno)")


if __name__ == "__main__":
    main()
