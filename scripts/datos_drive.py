"""
datos_drive.py — guarda lo que bajan los robots en el Google Drive de la persona, NO en GitHub (el repositorio es público).

Se usa en Retenciones (retenciones/datos) y Honorarios (honorarios/datos). Dentro de Drive queda la misma estructura:
    «🔒 Datos robot · Retenciones» / <RUC> / <AAAA> / <MM> / cre.csv · detalle.csv · pdf/… · xml/…
y en cada carpeta <RUC> un índice «_indice.json» {ruta: {id, md5, size}} para que las hojas, Kontaflux y el bot lean
rápido sin recorrer carpetas. Solo se suben los archivos nuevos o cambiados (se comparan por md5).

El permiso de Drive lo da el bot de Cobranzas (acción dat_inicio) SOLO mientras corre una ejecución de un robot permitido
(lo valida contra GitHub). El registro de GitHub solo muestra cantidades: nada de RUC, nombres ni montos.

Uso:
  python3 scripts/datos_drive.py subir --proyecto retenciones --local retenciones/datos [--rucs '["…"]']
  python3 scripts/datos_drive.py bajar --proyecto retenciones --local retenciones/datos --rucs '["…"]' --desde 202611 --hasta 202612
Variables: BOT_URL (dirección del bot).
"""
import argparse
import hashlib
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor

FOLDER = "application/vnd.google-apps.folder"
DRV = {"token": None, "raiz": None}
CANDADO = threading.Lock()
PROY = {}


def bot(cuerpo, intentos=4):
    url = os.environ["BOT_URL"]
    cuerpo = dict(cuerpo, run=os.environ.get("GITHUB_RUN_ID", ""))
    ultimo = None
    for n in range(intentos):
        try:
            req = urllib.request.Request(url + ("&" if "?" in url else "?") + "canal=gh", data=json.dumps(cuerpo).encode(),
                                         headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=120) as r:
                d = json.loads(r.read().decode() or "{}")
            if d.get("ok"):
                return d
            ultimo = d.get("error")
        except Exception as e:  # noqa: BLE001
            ultimo = str(e)[:150]
        time.sleep(5 * (n + 1))
    raise RuntimeError(f"el bot de Cobranzas no dio el permiso de Drive: {ultimo}")


def inicio(proyecto):
    d = bot({"accion": "dat_inicio", "proyecto": proyecto})
    DRV["token"], DRV["raiz"] = d["drive"], d["raiz"]
    print("::add-mask::" + d["drive"])
    PROY["p"] = proyecto


def drive(metodo, url, datos=None, cab=None, intentos=6, crudo=False):
    for n in range(intentos):
        h = {"Authorization": "Bearer " + DRV["token"]}
        h.update(cab or {})
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=datos, headers=h, method=metodo), timeout=180) as r:
                b = r.read()
                return b if crudo else json.loads(b) if b[:1] in (b"{", b"[") else b
        except urllib.error.HTTPError as e:
            if e.code == 401:   # el permiso venció (dura ~1 h): se pide otro
                with CANDADO:
                    inicio(PROY["p"])
                continue
            if e.code in (403, 429, 500, 502, 503, 504) and n < intentos - 1:
                time.sleep(2 ** n)
                continue
            raise RuntimeError(f"Drive respondió HTTP {e.code}")
        except Exception:  # noqa: BLE001
            if n == intentos - 1:
                raise
            time.sleep(2 ** n)


def q(s):
    return s.replace("\\", "\\\\").replace("'", "\\'")


CARPETAS = {}


def carpeta(nombre, padre, crear=True):
    k = padre + "/" + nombre
    with CANDADO:
        if k in CARPETAS:
            return CARPETAS[k]
        r = drive("GET", "https://www.googleapis.com/drive/v3/files?" + urllib.parse.urlencode({
            "q": f"name = '{q(nombre)}' and '{padre}' in parents and mimeType = '{FOLDER}' and trashed = false",
            "fields": "files(id)", "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"}))
        if r.get("files"):
            CARPETAS[k] = r["files"][0]["id"]
        elif crear:
            CARPETAS[k] = drive("POST", "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true",
                                json.dumps({"name": nombre, "mimeType": FOLDER, "parents": [padre]}).encode(),
                                {"Content-Type": "application/json"})["id"]
        else:
            return None
        return CARPETAS[k]


def archivo_en(padre, nombre):
    r = drive("GET", "https://www.googleapis.com/drive/v3/files?" + urllib.parse.urlencode({
        "q": f"name = '{q(nombre)}' and '{padre}' in parents and trashed = false",
        "fields": "files(id)", "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"}))
    return r["files"][0]["id"] if r.get("files") else None


def bajar_id(fid):
    return drive("GET", f"https://www.googleapis.com/drive/v3/files/{fid}?alt=media&supportsAllDrives=true", crudo=True)


def subir_archivo(padre, nombre, datos, mime, id_existente=None):
    if id_existente:
        return drive("PATCH", f"https://www.googleapis.com/upload/drive/v3/files/{id_existente}?uploadType=media&supportsAllDrives=true&fields=id",
                     datos, {"Content-Type": mime})
    limite = "dd" + uuid.uuid4().hex
    meta = json.dumps({"name": nombre, "parents": [padre]}).encode()
    cuerpo = (f"--{limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n").encode() + meta + \
             (f"\r\n--{limite}\r\nContent-Type: {mime}\r\n\r\n").encode() + datos + f"\r\n--{limite}--".encode()
    return drive("POST", "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id",
                 cuerpo, {"Content-Type": f"multipart/related; boundary={limite}"})


def mime_de(nombre):
    n = nombre.lower()
    return "application/pdf" if n.endswith(".pdf") else "application/xml" if n.endswith(".xml") else \
        "text/csv" if n.endswith(".csv") else "application/json" if n.endswith(".json") else "application/octet-stream"


def leer_indice(c_ruc):
    fid = archivo_en(c_ruc, "_indice.json")
    if not fid:
        return {}, None
    try:
        return json.loads(bajar_id(fid).decode("utf-8") or "{}"), fid
    except Exception:  # noqa: BLE001
        return {}, fid


def subir_ruc(local, ruc):
    """Sube <local>/<ruc>/… a «raíz»/<ruc>/… (solo lo nuevo o cambiado) y actualiza su índice."""
    base = os.path.join(local, ruc)
    if not os.path.isdir(base):
        return 0, 0
    c_ruc = carpeta(ruc, DRV["raiz"])
    indice, fid_ind = leer_indice(c_ruc)
    tareas = []
    for raiz, _, archivos in os.walk(base):
        for a in archivos:
            p = os.path.join(raiz, a)
            ruta = os.path.relpath(p, local).replace(os.sep, "/")   # <ruc>/AAAA/MM/…
            datos = open(p, "rb").read()
            md5 = hashlib.md5(datos).hexdigest()
            viejo = indice.get(ruta)
            if viejo and viejo.get("md5") == md5:
                continue
            tareas.append((ruta, datos, md5, viejo.get("id") if viejo else None))

    def una(t):
        ruta, datos, md5, fid = t
        partes = ruta.split("/")
        padre = c_ruc
        for sub in partes[1:-1]:
            padre = carpeta(sub, padre)
        try:
            r = subir_archivo(padre, partes[-1], datos, mime_de(partes[-1]), fid)
        except RuntimeError:
            if not fid:
                raise
            r = subir_archivo(padre, partes[-1], datos, mime_de(partes[-1]))   # el archivo ya no existía: uno nuevo
        return ruta, {"id": r["id"] if isinstance(r, dict) and r.get("id") else fid, "md5": md5, "size": len(datos)}

    errores = 0
    with ThreadPoolExecutor(8) as ex:
        for res in ex.map(lambda t: _seguro(una, t), tareas):
            if res is None:
                errores += 1
            else:
                indice[res[0]] = res[1]
    # lo que se borró localmente NO se borra en Drive (por seguridad): el índice sigue apuntando a lo que hay en Drive
    cuerpo = json.dumps(indice, ensure_ascii=False, sort_keys=True).encode()
    subir_archivo(c_ruc, "_indice.json", cuerpo, "application/json", fid_ind)
    return len(tareas) - errores, errores


def _seguro(f, t):
    try:
        return f(t)
    except Exception as e:  # noqa: BLE001
        print(f"  ⚠️ un archivo no se pudo subir: {str(e)[:80]}")
        return None


def meses(desde, hasta):
    a, m = int(desde[:4]), int(desde[4:6])
    fin = int(hasta[:6])
    out = []
    while a * 100 + m <= fin and len(out) < 60:
        out.append(f"{a}/{m:02d}/")
        m += 1
        if m > 12:
            a, m = a + 1, 1
    return out


def bajar_ruc(local, ruc, prefijos):
    """Trae de Drive lo ya guardado de esos meses (para no volver a bajarlo de SUNAT)."""
    c_ruc = carpeta(ruc, DRV["raiz"], crear=False)
    if not c_ruc:
        return 0
    indice, _ = leer_indice(c_ruc)
    quiero = [(r, x) for r, x in indice.items() if any(r.startswith(f"{ruc}/{p}") for p in prefijos)]

    def una(t):
        ruta, x = t
        destino = os.path.join(local, *ruta.split("/"))
        if os.path.exists(destino):
            return 1
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        open(destino, "wb").write(bajar_id(x["id"]))
        return 1

    with ThreadPoolExecutor(8) as ex:
        return sum(r or 0 for r in ex.map(lambda t: _seguro(una, t), quiero))


def rucs_locales(local):
    return sorted(d for d in os.listdir(local) if os.path.isdir(os.path.join(local, d))) if os.path.isdir(local) else []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("accion", choices=["subir", "bajar"])
    ap.add_argument("--proyecto", required=True, choices=["retenciones", "honorarios"])
    ap.add_argument("--local", required=True)
    ap.add_argument("--rucs", default="")
    ap.add_argument("--desde", default="")
    ap.add_argument("--hasta", default="")
    a = ap.parse_args()
    inicio(a.proyecto)
    rucs = json.loads(a.rucs) if a.rucs.strip().startswith("[") else [r for r in a.rucs.split(",") if r.strip()]
    if a.accion == "subir":
        rucs = rucs or rucs_locales(a.local)
        tot = err = 0
        for i, r in enumerate(rucs, 1):
            n, e = subir_ruc(a.local, r)
            tot, err = tot + n, err + e
            print(f"Empresa {i}: {n} archivo(s) nuevos o cambiados guardados en Drive" + (f" · {e} con error" if e else ""))
        print(f"Drive: {tot} archivo(s) guardados" + (f" · {err} con error" if err else ""))
        sys.exit(1 if err and not tot else 0)
    hoy = time.strftime("%Y%m")
    desde = (a.desde or hoy)[:6]
    hasta = (a.hasta or hoy)[:6]
    pref = meses(desde, hasta)
    tot = 0
    for i, r in enumerate(rucs, 1):
        n = bajar_ruc(a.local, r, pref)
        tot += n
        print(f"Empresa {i}: {n} archivo(s) ya guardados traídos de Drive")
    print(f"Drive: {tot} archivo(s) traídos (no se vuelven a pedir a SUNAT)")


if __name__ == "__main__":
    main()
