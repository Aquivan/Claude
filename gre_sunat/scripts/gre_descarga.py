"""
gre_descarga.py — 🚚 Guías de remisión SUNAT (motor GitHub). Una empresa por corrida (SUNAT_RUC/USUARIO/CLAVE).

1. Ingreso a SOL sin navegador y permiso de «Consulta de GRE».
2. Lista de SUNAT del rango (≤30 días por consulta): Remitente (09) y Transportista (31), emitidas y recibidas.
3. Se la manda a la hoja SIRE (accion 'gre', paso 'lista'): la hoja la anota en ✔ Control y devuelve qué falta bajar
   (lo nuevo + lo que quedó ⏳/❌ antes), la carpeta de Drive de cada archivo y un permiso de Drive de un rato.
4. Baja XML y PDF oficial (varios a la vez; si SUNAT frena, la mitad), revisa cada archivo y lo sube a Drive.
5. Avisa a la hoja (paso 'resultado'): ella marca ✅ / 📕 / ❌ y arma el reporte desde los XML.

MODO=verificar: solo pasos 1-3 (la hoja marca las guías que pasaron a Baja), no baja archivos.
MODO=reporte: solo completa el reporte de la hoja con las guías ya bajadas (lee sus XML de Drive). Con la opción
«📊 Reporte armado por GitHub» encendida en la hoja, cada descarga manda además los datos del reporte ya leídos del XML.
El registro no muestra RUC, series, números ni permisos (el repositorio es público).
Variables: SUNAT_RUC, SUNAT_USUARIO, SUNAT_CLAVE, DESDE, HASTA (AAAA-MM-DD), MODO, PARALELO, HOJA_URL, HOJA_SECRETO.
"""
import base64
import datetime as dt
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from guias_recibidas_directo import API, NAVEGADOR, token_gre   # noqa: E402
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "retenciones", "scripts"))
from descargar_cre import Sol   # noqa: E402
import gre_xml   # noqa: E402


def tapar(t):
    return re.sub(r"\d{6,}", "#####", str(t))


def resumen(linea):
    print(linea, flush=True)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
            f.write(tapar(linea) + "\n")


def tramos(ini, fin):
    """Partes de ≤30 días que no cruzan de mes (1-15 y 16-fin)."""
    d, f, out = dt.date.fromisoformat(ini), dt.date.fromisoformat(fin), []
    while d <= f:
        sig = (d.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
        corte = d.replace(day=15) if d.day <= 15 else sig - dt.timedelta(days=1)
        b = min(corte, f)
        out.append((d.isoformat(), b.isoformat()))
        d = b + dt.timedelta(days=1)
    return out


def get(url, tk, intentos=4, timeout=60):
    h = dict(NAVEGADOR, Authorization="Bearer " + tk)
    ultimo = ""
    for i in range(intentos):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            ultimo = e.code
            if e.code < 500 and e.code != 429:
                return e.code, e.read()
        except Exception as e:
            ultimo = type(e).__name__
        time.sleep(2 * (i + 1))
    return ultimo, b""


PENDIENTES = None   # franjas con más de 100 que esperan a conocer todas las series
SERIES, CANDADO_SERIES = set(), threading.Lock()   # series propias vistas (para partir un día cargado serie por serie)
INCOMPLETOS = []   # días que SUNAT no quiso dar (más de 100 en un solo día y serie): se avisan, no detienen el resto


def _lista_tramo(tk, ruc, cuales, tip, cod, a, b, todas, serie="", horas=""):
    """Un tramo de fechas. SUNAT no da más de 100 por pedido (error 2021): el tramo se pide día por día; un día
    se pide por franjas de horas (rangoHoras 1…6, comprobado el 03/12/2026); una franja con más de 100, serie por serie
    (las ya vistas). Si aun así no se puede, se avisa y se sigue con lo demás."""
    pag = 1
    while pag < 50:
        q = dict(numRucEmisor=ruc if cuales == "emitidas" else "", numRucReceptor=ruc if cuales == "recibidas" else "",
                 codCpe=cod, numSerie=serie, numCpe="", fecEmisionIni=a, fecEmisionFin=b, codEstado="", codSubEstado="",
                 rangoHoras=horas, page=str(pag), per_page="100", tipBusqueda=tip)
        est, cuerpo = get(API + "?" + urllib.parse.urlencode(q), tk)
        demasiadas = est == 422 and b'"cod":2021' in cuerpo
        if demasiadas and a < b:   # SUNAT no dice cuántas hay si pasan de 100: se va directo día por día (sin partir en mitades)
            da, db = dt.date.fromisoformat(a), dt.date.fromisoformat(b)
            for n in range((db - da).days + 1):
                dia = (da + dt.timedelta(days=n)).isoformat()
                _lista_tramo(tk, ruc, cuales, tip, cod, dia, dia, todas)
            return
        if demasiadas and not horas and not serie:
            for h in range(1, 7):   # SUNAT acepta las franjas 1…6
                _lista_tramo(tk, ruc, cuales, tip, cod, a, b, todas, "", str(h))
            return
        if demasiadas and not serie and PENDIENTES is not None:   # se deja para el final, cuando ya se conocen todas las series
            PENDIENTES.append((cuales, tip, cod, a, b, horas, todas))
            return
        if demasiadas and not serie:
            series = set()
            if cuales == "emitidas":
                with CANDADO_SERIES:
                    series = {s for (c, s) in SERIES if c == cod}
            for se in sorted(series):
                _lista_tramo(tk, ruc, cuales, tip, cod, a, b, todas, se, horas)
            if not series:
                INCOMPLETOS.append(f"{cuales} {cod} {a} franja {horas}")
            return
        if demasiadas:
            INCOMPLETOS.append(f"{cuales} {cod} {a} franja {horas} serie {serie}")
            print(f"⚠️ más de 100 guías ({cuales} {cod}) el {a} en una misma franja y serie: quedan incompletas", flush=True)
            return
        if est == 422 and horas:   # franja que SUNAT no reconoce (p. ej. 7 u 8): no hay más franjas
            return
        if est != 200:
            raise SystemExit(f"SUNAT no dio la lista ({cuales} {cod}, {a} a {b}): {est} {tapar(cuerpo[:200])}")
        items = json.loads(cuerpo).get("items") or []
        for x in items:
            todas[f"{x['rucEmisor']}-{x['codCpe']}-{x['numSerie']}-{x['numCpe']}"] = x
            if str(x.get("rucEmisor")) == ruc:
                with CANDADO_SERIES:
                    SERIES.add((x.get("codCpe"), x["numSerie"]))
        if len(items) < 100:
            break
        pag += 1


def listar(tk, ruc, ini, fin, a_la_vez=6):
    """Varios meses a la vez (6 por defecto); cada mes pide sus quincenas una tras otra."""
    meses = {}
    for a, b in tramos(ini, fin):
        meses.setdefault(a[:7], []).append((a, b))

    def un_mes(tr):
        propias = {}
        for a, b in tr:
            for cuales, tip in (("emitidas", "2"), ("recibidas", "2")):   # «2» = por fechas (la «1» no trae nada)
                for cod in ("09", "31"):
                    _lista_tramo(tk, ruc, cuales, tip, cod, a, b, propias)
        return propias

    global PENDIENTES
    PENDIENTES = []
    with ThreadPoolExecutor(max_workers=max(1, min(a_la_vez, len(meses) or 1))) as ex:
        resultados = list(ex.map(un_mes, list(meses.values())))
    pend, PENDIENTES = PENDIENTES, None
    for cuales, tip, cod, a, b, horas, propias in pend:   # franjas cargadas: serie por serie, con todas las series del año
        _lista_tramo(tk, ruc, cuales, tip, cod, a, b, propias, "", horas)
    todas = {}
    for propias in resultados:
        todas.update(propias)
    if INCOMPLETOS and os.environ.get("GRE_HUECOS", "si").lower() not in ("no", "0", "false"):
        try:
            rellenar_huecos(tk, ruc, todas)
        except Exception as e:   # opcional: si falla, queda como antes (avisado en INCOMPLETOS)
            print(f"⚠️ rellenar huecos: {type(e).__name__}", flush=True)
    return list(todas.values())


RELLENADOS = [0, 0]   # [pedidos, guías encontradas]


def rellenar_huecos(tk, ruc, todas, tope=None):
    """Días con más de 100 guías en una misma franja y serie: SUNAT no las entrega todas. Las guías propias van
    numeradas seguidas, así que los números que faltan entre dos guías vistas se piden UNO POR UNO (serie + número),
    entre las fechas de esas dos guías. Se puede apagar con GRE_HUECOS=no."""
    vistos = {}
    for x in todas.values():
        if str(x.get("rucEmisor")) != ruc:
            continue
        try:
            n = int(x["numCpe"])
        except (TypeError, ValueError, KeyError):
            continue
        d = str(x.get("fecEmision") or "")[:10]
        if not re.match(r"\d{4}-\d\d-\d\d$", d):
            m = re.match(r"(\d\d)/(\d\d)/(\d{4})", d)
            d = f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else ""
        if d:
            vistos.setdefault((x["codCpe"], x["numSerie"]), {})[n] = d
    pedidos = []
    for (cod, serie), nums in vistos.items():
        orden = sorted(nums)
        for n1, n2 in zip(orden, orden[1:]):
            if n2 - n1 <= 1 or n2 - n1 > 1500:
                continue
            a, b = nums[n1], nums[n2]
            if a > b:
                a, b = b, a
            if (dt.date.fromisoformat(b) - dt.date.fromisoformat(a)).days > 30:
                continue
            pedidos += [(cod, serie, n, a, b) for n in range(n1 + 1, n2)]
    if tope is None:   # tope de números a pedir uno por uno (GRE_HUECOS_TOPE; por defecto 15000)
        try:
            tope = int(os.environ.get("GRE_HUECOS_TOPE") or 15000)
        except ValueError:
            tope = 15000
    if len(pedidos) > tope:
        print(f"⚠️ huecos: {len(pedidos)} números por pedir; se piden {tope} (el resto en la próxima corrida)", flush=True)
    pedidos = pedidos[:tope]
    if not pedidos:
        return

    def uno(pq):
        cod, serie, n, a, b = pq
        q = dict(numRucEmisor=ruc, numRucReceptor="", codCpe=cod, numSerie=serie, numCpe=str(n), fecEmisionIni=a, fecEmisionFin=b,
                 codEstado="", codSubEstado="", rangoHoras="", page="1", per_page="100", tipBusqueda="2")
        try:
            est, cuerpo = get(API + "?" + urllib.parse.urlencode(q), tk)
        except SystemExit:
            return []
        if est != 200:
            return []
        return [x for x in (json.loads(cuerpo).get("items") or []) if str(x.get("numCpe")) == str(n) and x.get("numSerie") == serie]

    with ThreadPoolExecutor(max_workers=12) as ex:
        for items in ex.map(uno, pedidos):
            RELLENADOS[0] += 1
            for x in items:
                k = f"{x['rucEmisor']}-{x['codCpe']}-{x['numSerie']}-{x['numCpe']}"
                if k not in todas:
                    todas[k] = x
                    RELLENADOS[1] += 1
    print(f"🧩 huecos: {RELLENADOS[0]} números pedidos uno por uno · {RELLENADOS[1]} guías encontradas", flush=True)


def hoja(cuerpo, intentos=5):
    """POST a la hoja SIRE (web app). Devuelve el JSON de respuesta."""
    datos = json.dumps(cuerpo).encode("utf-8")
    ultimo = ""
    for i in range(intentos):
        try:
            req = urllib.request.Request(os.environ["HOJA_URL"], data=datos, headers={"Content-Type": "application/json"})
            txt = ""
            with urllib.request.urlopen(req, timeout=380) as r:
                txt = r.read().decode("utf-8", "replace")
            return json.loads(txt)
        except Exception as e:   # sin JSON = la hoja dio una página de error (ocupada o falló): se muestra su título
            titulo = re.sub(r"<[^>]+>|\s+", " ", (re.search(r"<title>(.*?)</title>|<div[^>]*>(.*?)</div>", txt or "", re.S | re.I) or [None, ""])[0] or "")
            ultimo = f"{type(e).__name__} {tapar(str(e))[:100]} {tapar(titulo)[:200]}"
        time.sleep(15 * (i + 1))
    raise SystemExit(f"La hoja no respondió: {ultimo}")


def subir(drive_tk, carpeta, nombre, contenido, tipo):
    """Sube un archivo a Drive (multipart) y devuelve su id."""
    limite = "gre" + uuid.uuid4().hex
    meta = json.dumps({"name": nombre, "parents": [carpeta]})
    cuerpo = (f"--{limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n"
              f"--{limite}\r\nContent-Type: {tipo}\r\n\r\n").encode("utf-8") + contenido + f"\r\n--{limite}--".encode()
    req = urllib.request.Request("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id&supportsAllDrives=true",
                                 data=cuerpo, headers={"Authorization": "Bearer " + drive_tk, "Content-Type": f"multipart/related; boundary={limite}"})
    for i in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.loads(r.read())["id"]
        except urllib.error.HTTPError as e:
            if e.code < 500 and e.code not in (403, 429):
                raise
        except Exception:
            pass
        time.sleep(3 * (i + 1))
    raise RuntimeError("Drive no aceptó el archivo")


def bajar_drive(drive_tk, fid):
    req = urllib.request.Request(f"https://www.googleapis.com/drive/v3/files/{fid}?alt=media&supportsAllDrives=true",
                                 headers={"Authorization": "Bearer " + drive_tk})
    for i in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code < 500 and e.code not in (403, 429):
                return None
        except Exception:
            pass
        time.sleep(2 * (i + 1))
    return None


def datos_de(b):
    """Datos del reporte desde el XML (alternativa «📊 Reporte armado por GitHub»); si no se puede, None y la hoja lo lee."""
    try:
        return gre_xml.datos(b)
    except Exception:
        return None


def reporte_atrasado(base, drive_tk, paralelo):
    """Guías ya bajadas que aún no están en el reporte de la hoja: se leen sus XML desde Drive y se mandan los datos."""
    t = time.time()
    r = hoja(dict(base, paso="faltan"))
    xs = r.get("xmls") or []
    if not r.get("ok") or not xs:
        return 0
    drive_tk = r.get("drive") or drive_tk

    def uno(x):
        b = bajar_drive(drive_tk, x["id"])
        d = datos_de(b) if b else None
        return {"clave": x["clave"], "anio": x.get("anio"), "datos": d} if d else None

    with ThreadPoolExecutor(max_workers=paralelo) as ex:
        filas = [f for f in ex.map(uno, xs) if f]
    for i in range(0, len(filas), 1000):
        hoja(dict(base, paso="filas", filas=filas[i:i + 1000], ultimo=i + 1000 >= len(filas)))
    resumen(f"- 📊 Reporte atrasado (leído por GitHub): {len(filas)} de {len(xs)} guías · {time.time() - t:.0f} s")
    return len(filas)


class Freno:
    """Cuántos a la vez: empieza en PARALELO y baja a la mitad si SUNAT frena (429, 5xx, cortes)."""

    def __init__(self, n):
        self.n, self.lock = n, threading.Lock()
        self.sem = threading.BoundedSemaphore(n)
        self.activos_max = n

    def frenar(self):
        with self.lock:
            if self.activos_max > 4:
                quitar = self.activos_max // 2
                self.activos_max -= quitar
                for _ in range(quitar):
                    threading.Thread(target=self.sem.acquire, daemon=True).start()   # se quedan esos lugares
                print(f"   ⚠️ SUNAT frena: ahora {self.activos_max} a la vez", flush=True)


# Hora tope para BAJAR archivos (segundos desde time.time()); la pone main(). Pasada la hora, lo que falta queda
# «por reintentar» y la hoja lo pide en la siguiente corrida: así el trabajo no se corta por el límite de GitHub.
TOPE = [None]


def bajar(p, tk, drive_tk, freno, con_datos=False):
    clave, tip = p["clave"], p["tip"]
    motivo, intentos = "", 0
    if TOPE[0] and time.time() > TOPE[0]:
        return {"clave": clave, "tip": tip, "estado": "error", "motivo": "tiempo", "intentos": 0}
    for intento in range(4):
        intentos += 1
        with freno.sem:
            est, cuerpo = get(f"{API}/{clave}/descarga/{tip}", tk, intentos=1, timeout=90)
        if est == 200:
            try:
                b = base64.b64decode(json.loads(cuerpo).get(tip) or "")
            except Exception:
                b = b""
            if tip == "xml":
                s = re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", b.decode("utf-8", "replace"), flags=re.S)   # las del portal SUNAT usan CDATA
                num = re.sub(r"-0*(\d+)$", r"-\1", "-".join(clave.split("-")[2:]))
                ides = [re.sub(r"-0*(\d+)$", r"-\1", i.strip()) for i in re.findall(r"<(?:\w+:)?ID(?:\s[^>]*)?>([^<]+)</", s)]
                bien = "DespatchAdvice" in s and num.upper() in [i.upper() for i in ides]
                forma = lambda t: re.sub(r"[A-Za-z]", "A", re.sub(r"\d", "9", t))   # solo la forma (sin datos reales)
                motivo = "" if bien else (f"el XML no corresponde a la guía (raíz {'sí' if 'DespatchAdvice' in s else 'no'}, "
                                          f"esperado {forma(num)}, en el XML {[forma(i) for i in ides[:3]]}, {len(b)} bytes)")
            else:
                bien = len(b) > 100 and b[:4] == b"%PDF"
                motivo = "" if bien else "el PDF llegó dañado"
            if bien:
                try:
                    fid = subir(drive_tk, p["carpeta"], f"{clave}.{tip}", b, "application/xml" if tip == "xml" else "application/pdf")
                    out = {"clave": clave, "tip": tip, "estado": "ok", "id": fid, "intentos": intentos}
                    if con_datos and tip == "xml":
                        d = datos_de(b)
                        if d:
                            out["datos"] = d
                    return out
                except Exception as e:
                    motivo = f"Drive: {type(e).__name__}"
        elif tip == "xml" and est == 422 and b"2101" in cuerpo:
            return {"clave": clave, "tip": tip, "estado": "no_xml", "intentos": intentos}
        else:
            motivo = f"HTTP {est}" if isinstance(est, int) else f"sin respuesta ({est})"
            if not isinstance(est, int) or est == 429 or est >= 500:
                freno.frenar()
            elif est in (401, 403, 404):
                break
        time.sleep(2 * (intento + 1))
    return {"clave": clave, "tip": tip, "estado": "error", "motivo": motivo, "intentos": intentos}


def main():
    ruc, usuario, clave = (os.environ.get(k, "").strip() for k in ("SUNAT_RUC", "SUNAT_USUARIO", "SUNAT_CLAVE"))
    if not (ruc and usuario and clave):
        raise SystemExit("Faltan las claves SOL de la empresa")
    hoy = dt.datetime.utcnow() - dt.timedelta(hours=5)
    ini = os.environ.get("DESDE") or (hoy - dt.timedelta(days=14)).date().isoformat()
    fin = os.environ.get("HASTA") or hoy.date().isoformat()
    modo = os.environ.get("MODO") or "dias"
    paralelo = max(2, min(int(os.environ.get("PARALELO") or "20"), 30))
    t0 = time.time()
    try:   # GUIAS_TOPE_MIN (minutos; 0 = sin tope). Por defecto 75: el trabajo de una empresa tiene 100 minutos.
        tope_min = float(os.environ.get("GUIAS_TOPE_MIN") or "75")
    except ValueError:
        tope_min = 75
    TOPE[0] = t0 + tope_min * 60 if tope_min > 0 else None
    sol = Sol()
    sol.login(ruc, usuario, clave)
    tk = token_gre(sol)
    if not tk:
        raise SystemExit("SOL no entregó el permiso de «Consulta de GRE»")
    print(f"::add-mask::{tk}", flush=True)
    if modo == "horas":   # 🧪 sondeo: ¿SUNAT deja partir un día por horas (rangoHoras)? Solo imprime códigos y cantidades.
        dia = ini
        for rh in ("", "1", "2", "3", "4", "5", "6", "01", "00-06", "0-6", "00:00-06:00", "0006", "06", "6", "M", "T", "N"):
            q = dict(numRucEmisor=ruc, numRucReceptor="", codCpe="09", numSerie="", numCpe="", fecEmisionIni=dia, fecEmisionFin=dia,
                     codEstado="", codSubEstado="", rangoHoras=rh, page="1", per_page="100", tipBusqueda="2")
            est, cuerpo = get(API + "?" + urllib.parse.urlencode(q), tk)
            n = len(json.loads(cuerpo).get("items") or []) if est == 200 else 0
            cod = re.search(rb'"cod"\s*:\s*"?(\d+)', cuerpo or b"")
            print(f"rangoHoras={rh!r}: HTTP {est} · {n} guías · cod {cod.group(1).decode() if cod else '-'}", flush=True)
        for ce in ("01", "02", "03", "04", "05", "06", "07", "08"):
            q = dict(numRucEmisor=ruc, numRucReceptor="", codCpe="09", numSerie="", numCpe="", fecEmisionIni=dia, fecEmisionFin=dia,
                     codEstado=ce, codSubEstado="", rangoHoras="", page="1", per_page="100", tipBusqueda="2")
            est, cuerpo = get(API + "?" + urllib.parse.urlencode(q), tk)
            n = len(json.loads(cuerpo).get("items") or []) if est == 200 else 0
            print(f"codEstado={ce}: HTTP {est} · {n} guías", flush=True)
        return
    if modo == "reporte":   # solo completar el reporte de la hoja con las guías ya bajadas (sin pedir nada a SUNAT)
        base = {"accion": "gre", "secreto": os.environ["HOJA_SECRETO"], "ruc": ruc, "ini": ini, "fin": fin, "modo": modo}
        resumen(f"## 🚚 Guías SUNAT · reporte · {ini[:4]}\n")
        reporte_atrasado(base, "", paralelo)
        return
    t1 = time.time()
    items = listar(tk, ruc, ini, fin)
    t2 = time.time()
    emi = sum(1 for x in items if str(x.get("rucEmisor")) == ruc)
    baja = sum(1 for x in items if re.search(r"baja|anul|revert", f"{x.get('desEstado')} {x.get('desSubEstado')}", re.I))
    resumen(f"## 🚚 Guías SUNAT · {ini} a {fin} · {modo}\n")
    resumen(f"- 🔑 Ingreso a SOL: {t1 - t0:.0f} s · 📋 lista de SUNAT: {len(items)} guías ({emi} emitidas, {len(items) - emi} recibidas, "
            f"{baja} de baja) en {t2 - t1:.0f} s")
    if INCOMPLETOS:
        resumen(f"- ⚠️ Días con más de 100 guías (SUNAT no da más de 100 por pedido): {len(INCOMPLETOS)} → " + ", ".join(INCOMPLETOS[:10]))
        if RELLENADOS[0]:
            resumen(f"- 🧩 Rellenadas pidiendo número por número: {RELLENADOS[1]} guías ({RELLENADOS[0]} números revisados)")
    base = {"accion": "gre", "secreto": os.environ["HOJA_SECRETO"], "ruc": ruc, "ini": ini, "fin": fin, "modo": modo}
    r = hoja(dict(base, paso="lista", items=items))
    if not r.get("ok"):
        raise SystemExit(f"La hoja respondió con error: {tapar(r.get('error'))}")
    t3 = time.time()
    resumen(f"- ✔ Control en la hoja: {t3 - t2:.0f} s · cambios de estado: {r.get('novedades', 0)}")
    if modo == "verificar":
        return
    pedidos, drive_tk = r.get("pedidos") or [], r.get("drive") or ""
    if drive_tk:
        print(f"::add-mask::{drive_tk}", flush=True)
    resumen(f"- ⬇️ Por bajar: {sum(1 for p in pedidos if p['tip'] == 'xml')} XML · {sum(1 for p in pedidos if p['tip'] == 'pdf')} PDF "
            f"({paralelo} a la vez)")
    resultados = []
    if pedidos:
        freno = Freno(paralelo)
        with ThreadPoolExecutor(max_workers=paralelo) as ex:
            resultados = list(ex.map(lambda p: bajar(p, tk, drive_tk, freno, bool(r.get("reporte_github"))), pedidos))
    t4 = time.time()
    ok = sum(1 for x in resultados if x["estado"] == "ok")
    nx = sum(1 for x in resultados if x["estado"] == "no_xml")
    mal = [x for x in resultados if x["estado"] == "error"]
    resumen(f"- ✅ Bajados y guardados en Drive: {ok} · 📕 SUNAT no tiene XML: {nx} · ❌ por reintentar: {len(mal)} · {t4 - t3:.0f} s")
    portope = sum(1 for x in mal if x.get("motivo") == "tiempo")
    if portope:
        resumen(f"- ⏱ Se llegó a la hora tope: {portope} archivo(s) quedan para la siguiente corrida (no se pierde nada)")
    for x in [m for m in mal if m.get("motivo") != "tiempo"][:10]:
        print(f"   ❌ {x['tip']}: {x.get('motivo')}", flush=True)
    # la hoja anota todo (en partes, para no pasar su tiempo) y arma el reporte
    parte = 1000   # la hoja anota cada parte rápido; el reporte se arma una sola vez, al final
    for i in range(0, max(len(resultados), 1), parte):
        rr = hoja(dict(base, paso="resultado", resultados=resultados[i:i + parte], total=len(items),
                       ultimo=i + parte >= len(resultados), okTotal=ok, malTotal=len(mal)))
        if not rr.get("ok"):
            raise SystemExit(f"La hoja respondió con error: {tapar(rr.get('error'))}")
    if r.get("reporte_github"):
        try:
            reporte_atrasado(base, drive_tk, paralelo)
        except Exception as e:  # noqa: BLE001  (si falla, la hoja arma el reporte como siempre)
            resumen(f"- 📊 Reporte atrasado: no se pudo ({type(e).__name__}); la hoja lo arma sola")
    resumen(f"- 📊 Reporte de la hoja: {rr.get('reporte')} · total {time.time() - t0:.0f} s")
    if mal:
        resumen(f"\n⏳ {len(mal)} archivo(s) quedan pendientes: se reintentan solos en la siguiente corrida.")


if __name__ == "__main__":
    main()
