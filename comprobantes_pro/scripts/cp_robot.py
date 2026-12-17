"""⚡ Kontaflux — robot de GitHub (motor rápido). Lo pide la hoja con una LLAVE de un solo uso.

Por empresa y mes:
  1. Lista del SIRE (compras y/o ventas, según lo pedido).
  2. XML + datos (JSON) de cada comprobante, muchos a la vez (lo que ya está en Drive no se vuelve a pedir a SUNAT).
  3. PDF armado con esos datos (cp_pdf.py).
  4. Validez en SUNAT (Consulta Integrada) y padrón SSCO.
  5. Todo a Drive (permiso temporal que da la hoja) + un «paquete» con los datos del mes → la hoja arma su libro.
Nada de las facturas queda en GitHub: el registro solo muestra cantidades y tiempos.

Variables: DESTINO, LLAVE, RUC, SUNAT_RUC, SUNAT_USUARIO, SUNAT_CLAVE, SIRE_CLIENT_ID, SIRE_CLIENT_SECRET, PARALELO, MODO.
"""
import json
import os
import re
import sys
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

import requests

sys.path.insert(0, os.path.dirname(__file__))
import cp_modelo as M  # noqa: E402
import cp_sunat as S  # noqa: E402

E = os.environ
CANDADO = threading.Lock()
MESES = ["", "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre"]
FOLDER = "application/vnd.google-apps.folder"
DRV = {"token": ""}
HTTP = requests.Session()
HTTP.mount("https://", requests.adapters.HTTPAdapter(pool_connections=32, pool_maxsize=32))
SUBIDAS = threading.Semaphore(8)   # Drive admite pocas escrituras por segundo: a lo más 8 a la vez (con reintentos)


def log(t):
    print(t, flush=True)


# ============================================================================================ hoja (aplicación web)
def hoja(cuerpo, intentos=6):
    cuerpo = dict(cuerpo, llave=E["LLAVE"], run=E.get("GITHUB_RUN_ID", ""))
    ultimo = ""
    for i in range(1, intentos + 1):
        try:
            r = HTTP.post(E["DESTINO"], data=json.dumps(cuerpo), headers={"Content-Type": "application/json"}, timeout=360)
            try:
                j = r.json()
            except ValueError:
                ultimo = f"HTTP {r.status_code}, respuesta no JSON"
                time.sleep(10 * i)
                continue
            if j.get("ocupada"):
                ultimo = "la hoja está ocupada"
                time.sleep(15 * i)
                continue
            if not j.get("ok"):
                raise RuntimeError(f"La hoja respondió: {str(j.get('error'))[:200]}")
            return j
        except requests.RequestException as e:
            ultimo = type(e).__name__
            time.sleep(10 * i)
    raise RuntimeError(f"La hoja no respondió ({ultimo})")


# ============================================================================================ Drive
def drive(metodo, url, datos=None, cab=None, params=None, intentos=6):
    for n in range(intentos):
        h = {"Authorization": "Bearer " + DRV["token"]}
        h.update(cab or {})
        try:
            r = HTTP.request(metodo, url, data=datos, headers=h, params=params, timeout=120)
        except requests.RequestException:
            time.sleep(2 ** n)
            continue
        if r.status_code == 401:
            with CANDADO:
                DRV["token"] = hoja({"accion": "token", "ruc": E["RUC"]})["drive"]
            continue
        if r.status_code in (403, 429, 500, 502, 503, 504) and n < intentos - 1:
            time.sleep(min(30, 2 ** n + 1))
            continue
        if r.status_code >= 300:
            raise RuntimeError(f"Drive respondió HTTP {r.status_code}")
        return r
    raise RuntimeError("Drive no respondió")


def carpeta(nombre, padre):
    q = f"name = '{nombre.replace(chr(92), chr(92) * 2).replace(chr(39), chr(92) + chr(39))}' and '{padre}' in parents and mimeType = '{FOLDER}' and trashed = false"
    with CANDADO:
        r = drive("GET", "https://www.googleapis.com/drive/v3/files", params={"q": q, "fields": "files(id)", "supportsAllDrives": "true",
                                                                              "includeItemsFromAllDrives": "true"}).json()
        if r.get("files"):
            return r["files"][0]["id"]
        return drive("POST", "https://www.googleapis.com/drive/v3/files", params={"supportsAllDrives": "true", "fields": "id"},
                     datos=json.dumps({"name": nombre, "mimeType": FOLDER, "parents": [padre]}),
                     cab={"Content-Type": "application/json"}).json()["id"]


def listar_carpetas(padre):
    """Nombres de las subcarpetas directas."""
    q = f"'{padre}' in parents and mimeType = '{FOLDER}' and trashed = false"
    r = drive("GET", "https://www.googleapis.com/drive/v3/files", params={"q": q, "fields": "files(name)", "pageSize": "1000",
                                                                          "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"}).json()
    return [f["name"] for f in r.get("files", [])]


def listar_carpetas_ids(padre):
    """Subcarpetas directas → {nombre: id} (solo lee)."""
    q = f"'{padre}' in parents and mimeType = '{FOLDER}' and trashed = false"
    r = drive("GET", "https://www.googleapis.com/drive/v3/files", params={"q": q, "fields": "files(id,name)", "pageSize": "1000",
                                                                          "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"}).json()
    return {f["name"]: f["id"] for f in r.get("files", [])}


def listar(padre):
    out, tok = {}, None
    while True:
        p = {"q": f"'{padre}' in parents and trashed = false", "fields": "nextPageToken, files(id,name)", "pageSize": "1000",
             "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"}
        if tok:
            p["pageToken"] = tok
        r = drive("GET", "https://www.googleapis.com/drive/v3/files", params=p).json()
        out.update({f["name"]: f["id"] for f in r.get("files", [])})
        tok = r.get("nextPageToken")
        if not tok:
            return out


def bajar(fid):
    return drive("GET", f"https://www.googleapis.com/drive/v3/files/{fid}", params={"alt": "media", "supportsAllDrives": "true"}).content


def subir(padre, nombre, datos, mime, existente=None):
    with SUBIDAS:
        if existente:
            drive("PATCH", f"https://www.googleapis.com/upload/drive/v3/files/{existente}",
                  params={"uploadType": "media", "supportsAllDrives": "true"}, datos=datos, cab={"Content-Type": mime})
            return existente
        lim = "cp" + uuid.uuid4().hex
        meta = json.dumps({"name": nombre, "parents": [padre]}).encode()
        cuerpo = (f"--{lim}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n").encode() + meta + \
                 (f"\r\n--{lim}\r\nContent-Type: {mime}\r\n\r\n").encode() + datos + f"\r\n--{lim}--".encode()
        return drive("POST", "https://www.googleapis.com/upload/drive/v3/files",
                     params={"uploadType": "multipart", "supportsAllDrives": "true", "fields": "id"}, datos=cuerpo,
                     cab={"Content-Type": f"multipart/related; boundary={lim}"}).json()["id"]


# ============================================================================================ SIRE: propuesta y registro aceptado
def listar_md5(padre):
    """Archivos de una carpeta → {nombre: (id, md5)}."""
    p = {"q": f"'{padre}' in parents and trashed = false", "fields": "files(id,name,md5Checksum)", "pageSize": "1000",
         "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"}
    r = drive("GET", "https://www.googleapis.com/drive/v3/files", params=p).json()
    return {f["name"]: (f["id"], f.get("md5Checksum") or "") for f in r.get("files", [])}


def lineas_sire(c):
    """Las filas de un archivo del SIRE (zip o txt) como conjunto de líneas, sin importar el orden. None si no se puede leer."""
    import io  # noqa: PLC0415
    import zipfile  # noqa: PLC0415
    try:
        textos = [c]
        if c[:2] == b"PK":
            with zipfile.ZipFile(io.BytesIO(c)) as z:
                textos = [z.read(n) for n in z.namelist() if not n.endswith("/")]
        return {ln.strip() for t in textos for ln in t.decode("utf-8", "replace").splitlines() if ln.strip()}
    except Exception:  # noqa: BLE001
        return None


def guardar_archivo_sire(c_sire, hay, base, c, limpiar, sello, out):
    """Un archivo del SIRE en «_sire» (mismas reglas que guardar_sire: igual → nada; solo se agregaron → papelera; cambió → «(hasta …)»)."""
    import hashlib  # noqa: PLC0415
    ext = "zip" if c[:2] == b"PK" else "txt"
    nombre = f"{base}.{ext}"
    previo = hay.get(nombre)
    if previo and previo[1] == hashlib.md5(c).hexdigest():
        return previo[0]
    if previo:
        nuevo, viejo = lineas_sire(c), lineas_sire(bajar(previo[0]))
        if nuevo is not None and nuevo == viejo:
            return previo[0]   # el ZIP es otro pero las facturas de adentro son las mismas: no se guarda copia
        if limpiar and nuevo is not None and viejo is not None and viejo <= nuevo:
            try:   # el nuevo ya contiene todo lo del anterior: el anterior sobra → papelera (recuperable)
                drive("PATCH", f"https://www.googleapis.com/drive/v3/files/{previo[0]}", params={"supportsAllDrives": "true"},
                      datos=json.dumps({"trashed": True}), cab={"Content-Type": "application/json"})
                previo = None
            except Exception as e:  # noqa: BLE001
                log(f"  ⚠️ _sire: no se pudo mandar a la papelera la versión anterior ({type(e).__name__}); se guarda como antes")
    if previo:   # cambió y el anterior tenía algo distinto: se conserva la versión anterior con la fecha
        drive("PATCH", f"https://www.googleapis.com/drive/v3/files/{previo[0]}", params={"supportsAllDrives": "true"},
              datos=json.dumps({"name": nombre.rsplit(".", 1)[0] + f" (hasta {sello}).{ext}"}),
              cab={"Content-Type": "application/json"})
        out["versiones_nuevas"] += 1
    return subir(c_sire, nombre, c, "application/zip" if ext == "zip" else "text/plain")


def guardar_sire(c_mes, nom, periodo, versiones, ruc, limpiar=True):
    """Guarda en «_sire» del mes los archivos tal como los entrega SUNAT (propuesta y registro aceptado) y compara las dos
    versiones. Si un archivo ya estaba y cambió:
      · si por dentro trae las mismas facturas (SUNAT arma un ZIP nuevo cada vez) → no se guarda nada nuevo;
      · si TODO lo del anterior sigue en el nuevo (solo se agregaron facturas) → el anterior va a la papelera de Drive (no se
        pierde nada; se recupera 30 días). Opción ⚙️ «🧹 Sin copias de más» (limpiar);
      · si el anterior tenía algo que ya no está o con otro importe → se conserva renombrado «… (hasta AAAA-MM-DD HHMM)».
    → resumen para la hoja (estado, cantidades, archivos y diferencias)."""
    import hashlib  # noqa: PLC0415
    libro = "venta" if nom == "ventas" else "compra"
    c_sire = carpeta("_sire", c_mes)
    hay = listar_md5(c_sire)
    sello = time.strftime("%Y-%m-%d %H%M")
    out = {"presentado": bool(versiones.get("presentado")), "modo": versiones.get("modo"), "revisado": time.strftime("%Y-%m-%d %H:%M"),
           "versiones_nuevas": 0}
    regs = {}
    for ver, titulo in (("propuesta", "Propuesta"), ("registro", "Registro aceptado")):
        v = versiones.get(ver)
        if not v:
            out[ver] = None
            continue
        archivos = []
        for i, c in enumerate(v["crudo"]):
            archivos.append(guardar_archivo_sire(c_sire, hay, f"{titulo} {nom} {periodo}{'' if i == 0 else f' ({i + 1})'}", c, limpiar, sello, out))
        rr = [M.de_sire(f, periodo, libro, ruc) for f in v["filas"]]
        regs[ver] = {r["clave"]: r for r in rr}
        out[ver] = {"n": len(rr), "total": round(sum(r["total"] for r in rr), 2), "igv": round(sum(r["igv"] for r in rr), 2),
                    "archivos": archivos}
    # 🗂️ respaldo: ajustes posteriores, ajustes de periodos anteriores y consolidado (solo si SUNAT los tiene)
    ext = versiones.get("extras") or {}
    if ext:
        out["extras"] = {}
        for titulo, crudos in ext.items():
            if titulo.startswith("_"):
                continue
            try:
                for i, c in enumerate(crudos):
                    guardar_archivo_sire(c_sire, hay, f"{titulo} {nom} {periodo}{'' if i == 0 else f' ({i + 1})'}", c, limpiar, sello, out)
                out["extras"][titulo] = sum(len(lineas_sire(c) or ()) for c in crudos)
            except Exception as e:  # noqa: BLE001
                log(f"  ⚠️ _sire: no se pudo guardar «{titulo}» ({type(e).__name__})")
    out["carpeta"] = c_sire
    pro, reg = regs.get("propuesta"), regs.get("registro")
    if not out["presentado"]:
        out["estado"] = "🟡 Solo propuesta" if pro else "⚪ Sin movimiento"
    elif reg:
        if pro is None:
            out["estado"] = "✅ Aceptado"
            if versiones.get("error_propuesta"):
                out["nota"] = "no se pudo bajar la propuesta para comparar"
        else:
            agr = sorted(set(reg) - set(pro))
            qui = sorted(set(pro) - set(reg))
            cam = sorted(k for k in set(reg) & set(pro) if abs(reg[k]["total"] - pro[k]["total"]) > 0.01)
            out["agregados"], out["quitados"], out["cambiados"] = agr[:300], qui[:300], cam[:300]
            out["estado"] = "🔁 Aceptado con cambios" if (agr or qui or cam) else "✅ Aceptado tal cual"
    else:
        out["estado"] = "⚠️ Presentado sin comprobantes" if pro else "⚪ Sin movimiento (presentado)"
    return out


FOTOS = {}


def ajustes_consolidado(crudos, ruc_propio=""):
    """«Consolidado» del RCE (proceso 69, sin encabezado, separado por «|»): 1ª columna «Original» o «Ajuste».
    Las columnas siguen el orden del registro de compras corrido 2 lugares (comprobado 17/12/2026 contra el registro: 241 = 241):
    9 tipo · 10 serie · 12 número · 15 RUC proveedor · 17-22 bases e IGV (DG, DGNG, DNG) · 23 no gravado · 24-26 ISC, ICBPER,
    otros · 27 total. → {clave: {"original": partes, "ajustes": [partes, …]}} solo de los comprobantes con algún ajuste."""
    import io  # noqa: PLC0415
    import zipfile  # noqa: PLC0415
    d = {}
    for c in crudos:
        textos = [c]
        if c[:2] == b"PK":
            with zipfile.ZipFile(io.BytesIO(c)) as z:
                textos = [z.read(n) for n in z.namelist() if not n.endswith("/")]
        for t in textos:
            for ln in t.decode("utf-8", "replace").splitlines():
                f = ln.split("|")
                if len(f) < 27 or f[0].strip() not in ("Original", "Ajuste"):
                    continue
                g = lambda j: M.num(f[j - 1]) or 0  # noqa: E731
                partes = {"gravado": round(g(17) + g(19) + g(21), 2), "igv": round(g(18) + g(20) + g(22), 2), "nograv": round(g(23), 2),
                          "otros": round(g(24) + g(25) + g(26), 2), "total": round(g(27), 2),
                          # detalle columna por columna (mismos nombres que la liquidación de IGV)
                          "liq": {n: round(g(j), 2) for n, j in (("bdg", 17), ("idg", 18), ("bdgng", 19), ("idgng", 20), ("bdng", 21),
                                                                 ("idng", 22), ("ng", 23), ("isc", 24), ("icb", 25), ("otros", 26),
                                                                 ("total", 27))}}
                k = M.clave(re.sub(r"\D", "", f[14]), M.tipo2(f[8]), f[9].strip(), f[11].strip())
                x = d.setdefault(k, {"original": None, "ajustes": []})
                if f[0].strip() == "Original":
                    x["original"] = partes
                else:
                    x["ajustes"].append(partes)
    return {k: v for k, v in d.items() if v["ajustes"]}


def marcar_ajustes(regs, ajustes, aplicar=True):
    """✏️ Los comprobantes que tuvieron un ajuste posterior: se marca en «📋 Registro SIRE» y en Observaciones va cómo estaba
    en el original y cómo quedó. Con «aplicar», si el registro descargado todavía trae los importes del ORIGINAL, se
    reemplazan por los del ÚLTIMO ajuste (el libro, la liquidación y el grupo toman así el dato corregido). Si el registro
    ya trae el ajuste no se toca. Si no coincide con ninguno de los dos, no se cambia nada y se avisa en Observaciones.
    En r["aj_igv"] queda cuánto IGV cambió por el ajuste (final − original), para la columna informativa de la liquidación.
    → cuántos se marcaron."""
    t = lambda p: (f"gravado {p['gravado']:,.2f} · IGV {p['igv']:,.2f} · no gravado {p['nograv']:,.2f}"  # noqa: E731
                   + (f" · otros {p['otros']:,.2f}" if p["otros"] else "") + f" · total {p['total']:,.2f}") if p else "(no estaba)"
    claves = ("bdg", "idg", "bdgng", "idgng", "bdng", "idng", "ng", "isc", "icb", "otros", "total")

    def con_signo(p, nc):   # la nota de crédito resta (igual que el registro)
        return {k: (-abs(v) if nc else v) for k, v in p["liq"].items()}

    def igual(liq, p, nc):
        if not liq or not p:
            return False
        q = con_signo(p, nc)
        return all(abs((liq.get(k) or 0) - q[k]) < 0.015 for k in claves)

    n = 0
    for r in regs:
        a = ajustes.get(r["clave"])
        if not a:
            continue
        nc = r.get("tipo") == "07"
        fin, ori = a["ajustes"][-1], a["original"]
        r["aj_igv"] = round((-abs(fin["igv"]) if nc else fin["igv"]) - ((-abs(ori["igv"]) if nc else ori["igv"]) if ori else 0), 2)
        nota = ""
        try:
            liq = r.get("liq")
            if igual(liq, fin, nc):
                nota = " (el registro ya trae el ajuste)"
            elif aplicar and liq is not None and (ori is None or igual(liq, ori, nc)):
                q = con_signo(fin, nc)
                r["liq"] = dict(liq, **q)
                r["base"] = round(q["bdg"] + q["bdgng"] + q["bdng"], 2)
                r["igv"] = round(q["idg"] + q["idgng"] + q["idng"], 2)
                r["nograv"] = q["ng"]
                r["otros"] = round(q["isc"] + q["icb"] + q["otros"], 2)
                r["total"] = r["total_pen"] = q["total"]
                nota = " (✅ importes reemplazados por los del ajuste)"
            else:
                nota = " (⚠️ el registro no coincide con el original ni con el ajuste: no se cambió, revisar)"
        except Exception as e:  # noqa: BLE001  — si algo falla se deja el comprobante como vino
            nota = f" (no se pudo aplicar: {e})"
        r["sire_estado"] = (r.get("sire_estado") or "✅ Aceptado") + " · ✏️ con ajuste posterior"
        r["obs"].append("✏️ Ajuste posterior en SUNAT. Original: " + t(ori) + " → ajuste: " + " / ".join(t(x) for x in a["ajustes"]) + nota)
        n += 1
    return n


def indice_fotos(ini, anio):
    """🟡 No anotados de TODO el año (compras). Junta todas las propuestas guardadas en «_sire» de cada mes (la actual, las
    anteriores «(hasta …)» y las fotos traídas una sola vez de la descarga antigua) y todos los registros aceptados.
    Lo que estuvo en alguna propuesta y no quedó en ningún aceptado del año es «No anotado»; va al ÚLTIMO mes en que
    apareció (así sale una sola vez). Si algo falla, se sigue sin esto. → {"ult": {clave: (periodo, fila)}, "acept": set()}"""
    k = (E.get("RUC", ""), anio)
    if k in FOTOS:
        return FOTOS[k]
    res = FOTOS[k] = {"ult": {}, "acept": set()}
    try:
        if anio not in listar_carpetas(ini["c_empresa"]):
            return res
        c_anio = carpeta(anio, ini["c_empresa"])
        meses = listar_carpetas(c_anio)
        if "Compras" in meses:
            c_anio = carpeta("Compras", c_anio)
            meses = listar_carpetas(c_anio)
        n = 0
        for nom_mes in meses:
            m = re.match(r"^(\d\d) · ", nom_mes)
            if not m:
                continue
            per = anio + m.group(1)
            c_mes = carpeta(nom_mes, c_anio)
            if "_sire" not in listar_carpetas(c_mes):
                continue
            for nombre, fid in listar(carpeta("_sire", c_mes)).items():
                es_pro, es_reg = nombre.startswith(f"Propuesta compras {per}"), nombre.startswith(f"Registro aceptado compras {per}")
                if not (es_pro or es_reg):
                    continue
                n += 1
                for f in S.filas_de([bajar(fid)]):
                    r = M.de_sire(f, per, "compra", E["RUC"])
                    if es_reg:
                        res["acept"].add(r["clave"])
                    elif per >= res["ult"].get(r["clave"], ("",))[0]:
                        res["ult"][r["clave"]] = (per, f)
        antes = sum(1 for c in res["ult"] if c not in res["acept"])
        res["acept"] |= aceptados_anio(ini, str(int(anio) - 1))   # lo emitido a fin del año pasado pudo anotarse ese año
        sin = sum(1 for c in res["ult"] if c not in res["acept"])
        log(f"  🟡 propuestas guardadas del {anio}: {n} archivo(s) · {sin} comprobante(s) nunca aceptado(s)"
            + (f" ({antes - sin} ya estaban anotados en {int(anio) - 1})" if antes != sin else ""))
    except Exception as e:  # noqa: BLE001
        log(f"  ⚠️ propuestas guardadas del {anio}: {type(e).__name__} → se sigue sin ellas")
    return res


def aceptados_anio(ini, anio):
    """Claves de todos los «Registro aceptado compras» guardados en «_sire» de un año. Si algo falla → vacío (se sigue igual)."""
    out = set()
    try:
        if anio not in listar_carpetas(ini["c_empresa"]):
            return out
        c_anio = carpeta(anio, ini["c_empresa"])
        meses = listar_carpetas(c_anio)
        if "Compras" in meses:
            c_anio = carpeta("Compras", c_anio)
            meses = listar_carpetas(c_anio)
        for nom_mes in meses:
            m = re.match(r"^(\d\d) · ", nom_mes)
            if not m:
                continue
            per = anio + m.group(1)
            c_mes = carpeta(nom_mes, c_anio)
            if "_sire" not in listar_carpetas(c_mes):
                continue
            for nombre, fid in listar(carpeta("_sire", c_mes)).items():
                if nombre.startswith(f"Registro aceptado compras {per}") and "(hasta" not in nombre:
                    out |= {M.de_sire(f, per, "compra", E["RUC"])["clave"] for f in S.filas_de([bajar(fid)])}
    except Exception as e:  # noqa: BLE001
        log(f"  ⚠️ aceptados del {anio}: {type(e).__name__} → se sigue sin ellos")
    return out


def marcar_sire(regs, versiones, modo, periodo, libro, fotos=None):
    """📋 Registro SIRE de cada comprobante: aceptado, agregado, con otro importe, o solo propuesta. Si el mes ya se presentó,
    los de la propuesta que NO quedaron en el aceptado se agregan al libro como «🟡 No anotado» (no suman en los totales)."""
    v = versiones or {}
    reg, pro = v.get("registro"), v.get("propuesta")
    if v.get("presentado") and reg and reg["filas"] and pro and pro["filas"]:
        rp = {}
        for f in pro["filas"]:
            x = M.de_sire(f, periodo, libro, E["RUC"])
            rp[x["clave"]] = x
        claves = set()
        for r in regs:
            claves.add(r["clave"])
            p = rp.get(r["clave"])
            r["sire_estado"] = ("✅ Aceptado · no estaba en la propuesta" if p is None else
                                "✅ Aceptado · con otro importe que la propuesta" if abs(p["total"] - r["total"]) > 0.01 else "✅ Aceptado")
        for k, x in rp.items():
            if k not in claves:
                if fotos and (k in fotos["acept"] or fotos["ult"].get(k, ("",))[0] > periodo):
                    continue   # se anotó en otro mes, o sigue apareciendo en una propuesta posterior: allí se cuenta
                x["sire_estado"] = "🟡 No anotado (está en la propuesta, no en el aceptado)"
                regs.append(x)
                claves.add(k)
    else:
        t = {"registro": "✅ Aceptado",
             "propuesta": "⚠️ Solo propuesta (el registro presentado vino vacío)" if v.get("presentado") else "🔵 Propuesta (mes sin presentar)"}.get(modo, "")
        for r in regs:
            r["sire_estado"] = t
    agregar_no_anotados(regs, fotos, periodo)


def agregar_no_anotados(regs, fotos, periodo):
    """Los «No anotados» del año que tocan a este mes (último mes en que aparecieron en una propuesta guardada)."""
    if not fotos:
        return
    ya = {r["clave"] for r in regs}
    for k, (per, f) in fotos["ult"].items():
        if per != periodo or k in ya or k in fotos["acept"]:
            continue
        x = M.de_sire(f, periodo, "compra", E["RUC"])
        x["sire_estado"] = "🟡 No anotado (estuvo en una propuesta anterior, no en el aceptado)"
        regs.append(x)
        ya.add(k)


# ============================================================================================ un mes
def respaldo_registro(ini, periodo, libro):
    """🛟 Mes YA PRESENTADO que SUNAT entrega vacío (pasa cuando está cargada): las filas del «Registro aceptado» ya guardado en
    «_sire». Solo busca, no crea carpetas. → (filas, crudo) o (None, None)."""
    try:
        anio, mes = periodo[:4], int(periodo[4:])
        nom = "ventas" if libro == "venta" else "compras"
        c = listar_carpetas_ids(ini["c_empresa"]).get(anio)
        if not c:
            return None, None
        sub = listar_carpetas_ids(c)
        for cand in (["Ventas"] if libro == "venta" else ["Compras", None]):
            base = sub.get(cand) if cand else c
            if not base:
                continue
            cm = listar_carpetas_ids(base).get(f"{mes:02d} · {MESES[mes]}")
            cs = cm and listar_carpetas_ids(cm).get("_sire")
            if not cs:
                continue
            for n, (fid, _md5) in listar_md5(cs).items():
                if re.fullmatch(rf"Registro aceptado {nom} {periodo}\.(zip|txt)", n):
                    crudo = bajar(fid)
                    filas = S.filas_de([crudo], S.CAB_VENTAS if libro == "venta" else None)
                    if filas:
                        return filas, crudo
    except Exception as e:  # noqa: BLE001
        log(f"  ⚠️ respaldo del registro: {type(e).__name__}")
    return None, None


def un_mes(sun, ini, periodo, ssco, libro="compra"):
    """libro: compra | venta. En ventas el emisor es la propia empresa: XML, datos y validez se piden con su RUC."""
    t0 = time.time()
    op = ini["opciones"]
    venta = libro == "venta"
    versiones = None
    if op.get("sire_versiones", True):   # 🗂️ propuesta + registro aceptado (se puede apagar en ⚙️ Configuración)
        try:
            versiones = sun.sire_versiones(periodo, libro)
            filas, modo = versiones["filas"], versiones["modo"]
        except Exception as e:  # noqa: BLE001
            log(f"  ⚠️ versiones del SIRE: {type(e).__name__} → se sigue como antes")
            versiones = None
    if versiones is not None and not venta and versiones.get("presentado") and op.get("sire_ajustes", True):
        try:   # 🗂️ ajustes posteriores / de periodos anteriores / consolidado (⚙️ se puede apagar). Si falla, sigue lo normal.
            versiones["extras"] = sun.sire_extras(periodo)
            for x in versiones["extras"].get("_errores", []):
                log(f"  ⚠️ SIRE compras {periodo}: {re.sub(r'[0-9]{8,}', '#', x)}")
        except Exception as e:  # noqa: BLE001
            log(f"  ⚠️ ajustes del SIRE: {type(e).__name__} → se sigue sin ellos")
    if versiones is None:
        # 🛟 SUNAT no entregó el mes: si en Drive ya está el registro aceptado, se usa ese (no se vuelve a esperar a SUNAT)
        fr, _cr = respaldo_registro(ini, periodo, libro)
        if fr:
            log(f"  🛟 SIRE {libro}s {periodo}: SUNAT no respondió; se usa el registro aceptado ya guardado en Drive ({len(fr)} filas)")
            filas, modo = fr, "registro"
        else:
            filas, modo = sun.sire(periodo, libro)
    if versiones is not None and versiones.get("presentado") and not filas:
        # 🛟 SUNAT dio vacío un mes YA PRESENTADO: antes de dejarlo «sin movimiento», se usa el registro aceptado ya guardado
        fr, cr = respaldo_registro(ini, periodo, libro)
        if fr:
            log(f"  🛟 SIRE {libro}s {periodo}: SUNAT lo entregó vacío; se usa el registro aceptado ya guardado ({len(fr)} filas)")
            filas, modo = fr, "registro"
            versiones["registro"] = {"crudo": [cr], "filas": fr}
            versiones["filas"], versiones["modo"] = fr, "registro"
    regs = [M.de_sire(f, periodo, libro, E["RUC"]) for f in filas]
    fotos = None
    if not venta and op.get("sire_versiones", True) and op.get("no_anotados", True):   # 🟡 se puede apagar en ⚙️ Configuración
        fotos = indice_fotos(ini, periodo[:4])
    marcar_sire(regs, versiones, modo, periodo, libro, fotos)
    n_aj = 0
    if versiones and (versiones.get("extras") or {}).get("Consolidado"):
        try:
            n_aj = marcar_ajustes(regs, ajustes_consolidado(versiones["extras"]["Consolidado"]))
        except Exception as e:  # noqa: BLE001
            log(f"  ⚠️ no se pudieron marcar los ajustes posteriores ({type(e).__name__})")
    for r in regs:
        r["emisor_nombre"] = ini.get("empresa") or ""
    st = {"total": len(regs), "modo": modo, "xml": 0, "json": 0, "pdf": 0, "ya": 0, "sin_xml": 0, "sin_json": 0, "no_electronico": 0,
          "errores": 0, "validados": 0}
    nom = "ventas" if venta else "compras"
    log(f"  📋 SIRE {nom} {periodo}: {len(regs)} comprobantes ({modo}) · {time.time() - t0:.0f}s")
    anio, mes = periodo[:4], int(periodo[4:])
    c_anio = carpeta(anio, ini["c_empresa"])
    if venta:   # ventas y compras en su subcarpeta del año: «Ventas» / «Compras»
        c_anio = carpeta("Ventas", c_anio)
    else:
        sueltos = [n for n in listar_carpetas(c_anio) if re.match(r"^\d\d · ", n)]
        if "Compras" in listar_carpetas(c_anio) or not sueltos:   # orden antiguo (meses sueltos): se sigue usando hasta ordenarlo en la hoja
            c_anio = carpeta("Compras", c_anio)
    c_mes = carpeta(f"{mes:02d} · {MESES[mes]}", c_anio)
    c_dat = carpeta("_datos", c_mes)
    hay, hay_d = listar(c_mes), listar(c_dat)
    info_sire = None
    if versiones:
        try:
            info_sire = guardar_sire(c_mes, nom, periodo, versiones, E["RUC"], op.get("sire_limpiar", True))
            if info_sire.get("extras"):
                info_sire["con_ajuste"] = n_aj
                log(f"  🗂️ SIRE {nom} {periodo}: respaldo " + ", ".join(f"{k} ({v} líneas)" for k, v in info_sire["extras"].items())
                    + f" · {n_aj} comprobante(s) con ajuste posterior")
            log(f"  🗂️ SIRE {nom} {periodo}: {info_sire['estado']}"
                + (f" · {info_sire['versiones_nuevas']} versión(es) anterior(es) guardada(s)" if info_sire["versiones_nuevas"] else ""))
        except Exception as e:  # noqa: BLE001
            log(f"  ⚠️ no se pudieron guardar los archivos del SIRE ({type(e).__name__})")

    def uno(r):
        base = r["clave"]
        res = {"xml": "", "pdf": "", "json": ""}
        try:
            if r["tipo"] not in S.TIPOS_CPE or len(r["emisor"]) != 11:
                r["obs"].append("sin XML: tipo no electrónico en SUNAT")
                return "no_electronico", res
            # datos (JSON): de Drive si ya están; si no, de SUNAT
            dj_raw = None
            if hay_d.get(base + ".json") and not op.get("rehacer"):
                try:
                    dj_raw = json.loads(bajar(hay_d[base + ".json"]))
                except Exception:  # noqa: BLE001
                    dj_raw = None
            nuevo_json = False
            if dj_raw is None:
                dj_raw = sun.datos(r["emisor"], r["tipo"], r["serie"], r["numero"])
                nuevo_json = dj_raw is not None
            xb = None
            if hay.get(base + ".xml") and not op.get("rehacer"):
                try:
                    xb = bajar(hay[base + ".xml"])
                except Exception:  # noqa: BLE001
                    xb = None
            nuevo_xml = False
            if xb is None:
                xb = sun.xml(r["emisor"], r["tipo"], r["serie"], r["numero"])
                nuevo_xml = xb is not None
            dj = M.de_json(dj_raw) if dj_raw else None
            dx = None
            if xb:
                try:
                    dx = M.de_xml(xb)
                except Exception:  # noqa: BLE001
                    r["obs"].append("XML ilegible")
            M.completar(r, dj, dx)
            if not xb:
                r["obs"].append("SUNAT no tiene el XML")
            if not dj_raw:
                r["obs"].append("SUNAT no tiene los datos (JSON)")
            # archivos
            if xb and op.get("xml", True):
                res["xml"] = hay.get(base + ".xml") if not nuevo_xml else subir(c_mes, base + ".xml", xb, "application/xml", hay.get(base + ".xml"))
            if dj_raw and op.get("json", True):
                res["json"] = hay_d.get(base + ".json") if not nuevo_json else subir(
                    c_dat, base + ".json", json.dumps(dj_raw, ensure_ascii=False).encode("utf-8"), "application/json", hay_d.get(base + ".json"))
            if op.get("pdf", True) and (dj or dx):
                if hay.get(base + ".pdf") and not op.get("rehacer") and not op.get("rehacer_pdf"):
                    res["pdf"] = hay[base + ".pdf"]
                else:
                    import cp_pdf  # noqa: PLC0415
                    pdf = cp_pdf.armar(M.datos_pdf(r, dj, dx))
                    res["pdf"] = subir(c_mes, base + ".pdf", pdf, "application/pdf", hay.get(base + ".pdf"))
            elif hay.get(base + ".pdf"):
                res["pdf"] = hay[base + ".pdf"]
            ya = not nuevo_xml and not nuevo_json and bool(hay.get(base + ".pdf"))
            return ("ya" if ya else "ok"), res, nuevo_xml, nuevo_json
        except Exception as e:  # noqa: BLE001
            r["obs"].append("error: " + type(e).__name__)
            return "error", res, (str(e)[:90] if isinstance(e, S.SunatError) else type(e).__name__)   # solo el motivo, sin datos

    par = max(1, min(int(E.get("PARALELO") or 24), 32))
    with ThreadPoolExecutor(par) as ex:
        resultados = list(ex.map(uno, regs))
    for r, x in zip(regs, resultados):
        estado, res = x[0], x[1]
        r["archivos"] = res
        if estado == "no_electronico":
            st["no_electronico"] += 1
        elif estado == "error":
            st["errores"] += 1
            st.setdefault("motivo", re.sub(r"\d{11}", "#", x[2] if len(x) > 2 else ""))
        else:
            st["ya"] += estado == "ya"
            st["xml"] += bool(x[2]) if len(x) > 2 else 0
            st["json"] += bool(x[3]) if len(x) > 3 else 0
            st["pdf"] += bool(res["pdf"]) and estado != "ya"
            st["sin_xml"] += "SUNAT no tiene el XML" in r["obs"]
            st["sin_json"] += "SUNAT no tiene los datos (JSON)" in r["obs"]
    log(f"  ⬇ archivos {nom} {periodo}: XML nuevos {st['xml']} · JSON nuevos {st['json']} · PDF armados {st['pdf']} · ya estaban {st['ya']} · "
        f"sin XML {st['sin_xml']} · no electrónicos {st['no_electronico']} · errores {st['errores']}"
        + (f" (motivo: {st['motivo']})" if st.get("motivo") else "") + f" · {time.time() - t0:.0f}s")

    # validez (Consulta Integrada) y SSCO
    if op.get("validar", True) and sun.validez_cred:
        def val(r):
            if r["tipo"] not in ("01", "03", "04", "07", "08") or len(r["emisor"]) != 11:
                return None
            try:
                return sun.validar(r["emisor"], r["tipo"], r["serie"], r["numero"], M.dmy(r["fecha"]), abs(r["total"]))
            except Exception:  # noqa: BLE001
                return None
        with ThreadPoolExecutor(20) as ex:   # validez: 20 a la vez (más rápido; si SUNAT frena, se regula)
            vals = list(ex.map(val, regs))
        for r, v in zip(regs, vals):
            if v and "estadoCp" in v:
                r["validez"] = {"cp": str(v.get("estadoCp")), "ruc": str(v.get("estadoRuc") or ""), "dom": str(v.get("condDomiRuc") or ""),
                                "obs": "; ".join(v.get("observaciones") or [])[:200], "fecha": time.strftime("%Y-%m-%d")}
                st["validados"] += 1
            elif v and v.get("error"):
                r["validez"] = {"cp": "E", "obs": v["error"], "fecha": time.strftime("%Y-%m-%d")}
        log(f"  ✔ validez {nom} {periodo}: {st['validados']} de {len(regs)} · {time.time() - t0:.0f}s")
    for r in regs:
        r.pop("emisor_nombre", None)
        if not venta and ssco and r["ruc"] in ssco:   # SSCO solo importa en compras (proveedores)
            r["ssco"] = ssco[r["ruc"]]

    paquete = {"v": 1, "sire_soles_compras": True, "ruc": E["RUC"], "periodo": periodo, "libro": libro, "modo": modo, "motor": "GitHub",
               "generado": time.strftime("%Y-%m-%d %H:%M:%S"), "carpeta": c_mes, "ssco_revisado": bool(ssco) and not venta, "comprobantes": regs, "sire": info_sire}
    fid = subir(c_dat, "_paquete.json", json.dumps(paquete, ensure_ascii=False).encode("utf-8"), "application/json",
                listar(c_dat).get("_paquete.json"))
    cuerpo = {"accion": "mes", "ruc": E["RUC"], "periodo": periodo, "libro": libro, "paquete": fid, "resumen": st}
    if HOJA_COLA.activa:   # ⚡ la hoja se llena aparte, mientras se sigue bajando el mes siguiente
        HOJA_COLA.poner(nom, periodo, libro, cuerpo)
        log(f"  📊 hoja {nom} {periodo}: en cola (se llena aparte) · {time.time() - t0:.0f}s")
        return st
    r = hoja(cuerpo)
    log(f"  📊 hoja {nom} {periodo}: {r.get('texto', 'ok')} · {time.time() - t0:.0f}s")
    return st


# ============================================================================================ hoja en paralelo
class _ColaHoja:
    """⚡ Llena la hoja aparte, un mes a la vez y en orden, mientras el robot sigue bajando los meses siguientes.
    Apagar: variable CP_HOJA_APARTE=no (vuelve a llenar mes por mes, esperando). Si un mes falla al llenar la hoja,
    se avisa a la hoja como error de ese mes y los demás siguen normal."""

    def __init__(self):
        self.activa = False
        self.cola = []
        self.cv = threading.Condition()
        self.cerrada = False
        self.fallos = 0
        self.hilo = None

    def iniciar(self):
        self.activa = True
        self.hilo = threading.Thread(target=self._trabajar, daemon=True)
        self.hilo.start()

    def poner(self, nom, periodo, libro, cuerpo):
        with self.cv:
            self.cola.append((nom, periodo, libro, cuerpo))
            self.cv.notify()

    def _trabajar(self):
        while True:
            with self.cv:
                while not self.cola and not self.cerrada:
                    self.cv.wait()
                if not self.cola:
                    return
                nom, periodo, libro, cuerpo = self.cola.pop(0)
            t0 = time.time()
            try:
                r = hoja(cuerpo)
                log(f"  📊 hoja {nom} {periodo}: {r.get('texto', 'ok')} · {time.time() - t0:.0f}s (aparte)")
            except Exception as e:  # noqa: BLE001
                self.fallos += 1
                msg = str(e)[:200]
                log(f"  ❌ hoja {nom} {periodo}: {msg}")
                try:
                    hoja({"accion": "error", "ruc": E["RUC"], "periodo": periodo, "libro": libro, "error": msg})
                except Exception:  # noqa: BLE001
                    pass

    def terminar(self):
        """Espera a que la hoja termine de llenarse con todo lo que está en cola."""
        if not self.activa:
            return 0
        with self.cv:
            pend = len(self.cola)
            self.cerrada = True
            self.cv.notify()
        if pend:
            log(f"⏳ terminando de llenar la hoja: {pend} mes(es) en cola")
        t0 = time.time()
        self.hilo.join()
        if pend:
            log(f"📊 hoja al día · {time.time() - t0:.0f}s más")
        return self.fallos


HOJA_COLA = _ColaHoja()


# ============================================================================================ principal
def main():
    for k in ("DESTINO", "LLAVE"):
        if E.get(k):
            print(f"::add-mask::{E[k]}")
    ruc = E["RUC"]
    if E.get("MODO") == "claves":   # 🔑 llevar las claves de esta empresa a la hoja (para el motor de Apps Script)
        hoja({"accion": "claves", "ruc": ruc, "cred": {"u": E["SUNAT_USUARIO"], "c": E["SUNAT_CLAVE"], "id": E["SIRE_CLIENT_ID"],
                                                       "s": E["SIRE_CLIENT_SECRET"]}})
        log("🔑 claves guardadas en la hoja")
        return 0
    ini = hoja({"accion": "inicio", "ruc": ruc})
    DRV["token"] = ini["drive"]
    print(f"::add-mask::{ini['drive']}")
    sun = S.Sunat(ruc, E["SUNAT_USUARIO"], E["SUNAT_CLAVE"], E["SIRE_CLIENT_ID"], E["SIRE_CLIENT_SECRET"], pool=48)
    vc = ini.get("validez") or None
    if vc and vc.get("id") and vc.get("s"):
        for k in ("id", "s"):
            print(f"::add-mask::{vc[k]}")
        sun.validez_cred = vc
        try:
            sun.tk_validez()
            log("✔ credencial de Consulta Integrada: aceptada")
        except Exception as e:  # noqa: BLE001
            sun.validez_cred = None
            log(f"✔ credencial de Consulta Integrada: SUNAT no la aceptó ({type(e).__name__}) → sin validar")
    elif ini["opciones"].get("validar", True):
        log("✔ sin credencial de Consulta Integrada en la hoja → no se valida (⚙️ Configuración → 🔑 Credencial de validación)")
    ssco = {}
    if ini["opciones"].get("validar", True):
        try:
            ssco = S.ssco()
            log(f"⚠️ padrón SSCO: {len(ssco)} en la lista de SUNAT")
        except Exception as e:  # noqa: BLE001
            log(f"⚠️ padrón SSCO no disponible ({type(e).__name__})")
    fallos = 0
    total = {"total": 0}
    if (E.get("CP_HOJA_APARTE") or "si").strip().lower() not in ("no", "0", "false"):
        HOJA_COLA.iniciar()
    libros = [x for x in (ini["opciones"].get("libros") or ["compra"]) if x in ("compra", "venta")] or ["compra"]
    solo_aj = bool(ini["opciones"].get("solo_ajustes"))
    if solo_aj:   # 🔎 buscar ajustes: solo compras, y solo los meses presentados que tengan ajustes posteriores
        libros = ["compra"]
    con_aj = []
    for periodo in ini["periodos"]:
        if solo_aj:
            try:
                pres, n = sun.cuantos_ajustes(periodo)
            except Exception as e:  # noqa: BLE001
                log(f"🔎 {periodo}: no se pudo consultar ({type(e).__name__}) → se baja el mes por si acaso")
                pres, n = True, -1
            if not pres:
                log(f"🔎 {periodo}: sin presentar → nada que revisar")
                continue
            if n == 0:
                log(f"🔎 {periodo}: sin ajustes posteriores → no se descarga")
                continue
            log(f"🔎 {periodo}: {n if n > 0 else '?'} ajuste(s) posterior(es) → se vuelve a bajar el mes")
            con_aj.append(periodo)
        for libro in libros:
            log(f"########## {periodo} · {'ventas' if libro == 'venta' else 'compras'} ##########")
            try:
                st = un_mes(sun, ini, periodo, ssco, libro)
                total["total"] += st["total"]
            except Exception as e:  # noqa: BLE001
                fallos += 1
                msg = str(e)
                for k in ("SUNAT_RUC", "SUNAT_USUARIO", "SUNAT_CLAVE", "SIRE_CLIENT_ID", "SIRE_CLIENT_SECRET"):
                    if E.get(k):
                        msg = msg.replace(E[k], "***")
                log(f"  ❌ {periodo}: {msg[:200]}")
                try:
                    hoja({"accion": "error", "ruc": ruc, "periodo": periodo, "libro": libro, "error": msg[:300]})
                except Exception:  # noqa: BLE001
                    pass
    fallos += HOJA_COLA.terminar()
    hoja({"accion": "fin", "ruc": ruc, "fallos": fallos})
    if solo_aj:
        log(f"🔎 resumen: {len(con_aj)} de {len(ini['periodos'])} mes(es) con ajustes posteriores" + (f" ({', '.join(con_aj)})" if con_aj else ""))
    log(f"✅ listo: {total['total']} comprobantes en {len(ini['periodos'])} mes(es) × {len(libros)} libro(s), {fallos} con error")
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())
