"""
guias_recibidas_directo.py — 🧪 PRUEBA: bajar las GUÍAS DE REMISIÓN RECIBIDAS (XML) de SUNAT SIN NAVEGADOR.

Camino (descubierto con sondeo_gre_recibidas.py, 03/12/2026):
  1. Ingreso a SOL con usuario y clave (formulario j_security_check) — el mismo cliente que usa la descarga de retenciones.
  2. Menú «Consulta de GRE» (código 62.1.5.1.1): SUNAT redirige a la página de guías con el PERMISO (token) en la dirección.
  3. Lista de guías recibidas por rango de fechas:  GET api-cpe/v1/contribuyente/gre/comprobantes?…  (paginada)
  4. XML de cada guía:  GET api-cpe/v1/contribuyente/gre/comprobantes/{rucEmisor}-{codCpe}-{serie}-{numero}/descarga/xml
     → JSON {xml: base64}. Esta ruta exige los encabezados que manda un navegador (sec-fetch-*, sec-ch-ua, Origin).

NO guarda nada (prueba): cuenta, mide tiempos y revisa que cada XML sea una guía válida. El registro no muestra RUC,
series ni números (el repositorio es público). Variables: SUNAT_RUC, SUNAT_USUARIO, SUNAT_CLAVE; PERIODO (AAAAMM).
"""
import base64
import calendar
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "retenciones", "scripts"))
from descargar_cre import Sol, MENU, UA   # noqa: E402  (ingreso a SOL sin navegador)

API = "https://api-cpe.sunat.gob.pe/v1/contribuyente/gre/comprobantes"
CODIGO_CONSULTA_GRE = "62.1.5.1.1"
CUALES = os.environ.get("CUALES") or "recibidas"   # recibidas | emitidas
NAVEGADOR = {   # sin estos, SUNAT corta la conexión en /descarga/
    "Accept": "application/json, text/plain, */*", "User-Agent": UA, "Accept-Language": "es-PE,es;q=0.9",
    "Origin": "https://e-factura.sunat.gob.pe", "Referer": "https://e-factura.sunat.gob.pe/",
    "sec-fetch-site": "same-site", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty",
    "sec-ch-ua": '"Chromium";v="129", "Not=A?Brand";v="8"', "sec-ch-ua-mobile": "?0", "sec-ch-ua-platform": '"Windows"'}


def token_gre(sol):
    sol.pedir(MENU, {"action": "prevApp"})
    loc = sol.ubicacion(f"{MENU}?action=execute&code={CODIGO_CONSULTA_GRE}")
    m = re.search(r"token=([^&]+)", loc or "")
    return urllib.parse.unquote(m.group(1)) if m else ""


def pedir(url, tk, intentos=3):
    h = dict(NAVEGADOR, Authorization="Bearer " + tk)
    ultimo = ""
    for i in range(intentos):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=60) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            ultimo = f"HTTP {e.code}"
            if e.code < 500 and e.code != 429:
                return e.code, e.read()
        except Exception as e:
            ultimo = type(e).__name__
        time.sleep(2 * (i + 1))
    return ultimo, b""


def listar(tk, ruc, cod, ini, fin):
    """Todas las guías recibidas de ese tipo y rango (prueba las formas de pedir hasta que una responda)."""
    if os.environ.get("CUALES") == "emitidas":   # nuestro RUC como emisor (prueba las formas hasta que una responda)
        formas = [{"tipBusqueda": t, "numRucEmisor": e, "numRucReceptor": ""} for t in ("1", "2", "3", "4") for e in (ruc, "")]
    else:
        formas = [
            {"tipBusqueda": "2", "numRucEmisor": "", "numRucReceptor": ""},
            {"tipBusqueda": "2", "numRucEmisor": "", "numRucReceptor": ruc},
            {"tipBusqueda": "4", "numRucEmisor": "", "numRucReceptor": ""},
            {"tipBusqueda": "3", "numRucEmisor": "", "numRucReceptor": ""},
        ]
    for f in formas:
        filas, pagina, total = [], 1, None
        while True:
            q = dict(numRucEmisor=f["numRucEmisor"], numRucReceptor=f["numRucReceptor"], codCpe=cod, numSerie="", numCpe="",
                     fecEmisionIni=ini, fecEmisionFin=fin, codEstado="", codSubEstado="", rangoHoras="",
                     page=str(pagina), per_page="100", tipBusqueda=f["tipBusqueda"])
            est, b = pedir(API + "?" + urllib.parse.urlencode(q), tk)
            if est != 200:
                print(f"   forma tipBusqueda={f['tipBusqueda']}{' + RUC receptor' if f['numRucReceptor'] else ''}{' + RUC emisor' if f['numRucEmisor'] else ''}: {est} "
                      f"{re.sub(r'[0-9]{6,}', '#####', b[:150].decode('utf-8', 'replace'))}")
                break
            d = json.loads(b)
            items = d.get("items") or []
            pag = d.get("paginacion") or {}
            if total is None:
                print(f"   forma tipBusqueda={f['tipBusqueda']}{' + RUC receptor' if f['numRucReceptor'] else ''}{' + RUC emisor' if f['numRucEmisor'] else ''}: responde · paginación {list(pag)}")
            total = pag.get("totalRegistros") or pag.get("total") or total
            filas += items
            if not items or len(items) < 100 or (total and len(filas) >= int(total)):
                break
            pagina += 1
        if total is not None and (filas or CUALES != "emitidas"):   # emitidas: si una forma da 0, se prueba la siguiente
            if os.environ.get("CUALES") == "emitidas" and filas:   # control: que de verdad sean nuestras
                propias = sum(1 for x in filas if str(x.get("rucEmisor")) == ruc)
                print(f"   control: {propias} de {len(filas)} tienen nuestro RUC como emisor")
            return filas
    return []


def sondeo_masiva(sol, tk):
    """SONDEO=masiva: lee el código de la página «Consulta de GRE» de SUNAT y lista las direcciones de la API y los textos
    sobre descargar varias/todas (masiva, zip, lote, seleccionadas). Solo lee código público de SUNAT; no muestra datos."""
    loc = sol.ubicacion(f"{MENU}?action=execute&code={CODIGO_CONSULTA_GRE}") or ""
    pagina = loc.split("?")[0].split("#")[0]
    print(f"\n🔎 Página de consulta: {pagina}")
    host = "https://" + pagina.split("/")[2]

    def absoluta(sr, base):
        sr = sr.split("?")[0]
        return sr if sr.startswith("http") else (host + sr if sr.startswith("/") else base + sr)
    # se siguen las páginas (loader → página real → iframes) y se leen sus scripts propios de SUNAT
    pendientes, vistas, codigo, leidos = [loc], set(), "", set()
    re_src = re.compile(r"<script[^>]+src=[\"']([^\"']+)[\"']")
    re_js = re.compile(r"[\"']([^\"'\s]+\.js)(?:\?[^\"']*)?[\"']")
    re_pag = re.compile(r"(?:<iframe[^>]+src=|location(?:\.href)?\s*=\s*|window\.open\()\s*[\"']([^\"']+\.html?[^\"']*)[\"']")
    while pendientes and len(vistas) < 8:
        u = pendientes.pop(0)
        if u.split("?")[0] in vistas:
            continue
        vistas.add(u.split("?")[0])
        try:
            _, html = sol.pedir(u, intentos=2)
        except Exception as e:
            print(f"   no abrió {u.split('?')[0]}: {type(e).__name__}")
            continue
        base = u.split("?")[0].rsplit("/", 1)[0] + "/"
        limpio = re.sub(r"\s+", " ", re.sub(r"token=[^&\"'\s]+", "token=…", html))
        print(f"\n   📄 {u.split('?')[0]} ({len(html)} caracteres):\n{limpio[:1500]}")
        codigo += "\n" + html
        for sr in re_src.findall(html) + re_js.findall(html):
            if "ruxitagent" in sr or "jquery" in sr or "jslibs" in sr:
                continue
            j = absoluta(sr, base)
            if j in leidos or len(leidos) > 40:
                continue
            leidos.add(j)
            try:
                _, js = sol.pedir(j, intentos=2)
                codigo += "\n" + js
                print(f"   leído {j.split('/')[-1]}: {len(js)} caracteres")
            except Exception as e:
                print(f"   no se pudo leer {j}: {type(e).__name__}")
        for fr in re_pag.findall(html):
            pendientes.append(absoluta(fr, base) + ("?" + u.split("?", 1)[1] if "?" in u else ""))
    # direcciones de API
    rutas = sorted(set(re.findall(r"""["'`](/v1/[A-Za-z0-9_/{}\-.$:]+|https://api[^"'`\s]+)["'`]""", codigo)))
    print(f"\n🔗 Direcciones de API en el código ({len(rutas)}):")
    for r in rutas:
        print("   ", r)
    rest = sorted(set(re.findall(r"REST\d+\s*[:=]\s*[\"'`][^\"'`]+[\"'`]", codigo)))
    print(f"\n🔗 Constantes REST ({len(rest)}):")
    for r in rest:
        print("   ", r[:200])
    print("\n🔎 Textos sobre descargar varias/todas:")
    vistos = set()
    for kw in ("masiv", "Masiv", "zip", "ZIP", "lote", "Lote", "seleccionad", "todos", "Todos", "descargas", "Descargas", "multiple", "zipear", "comprimid"):
        for m in list(re.finditer(kw, codigo))[:6]:
            frag = re.sub(r"\s+", " ", codigo[max(0, m.start() - 140): m.end() + 160])
            clave = frag[100:200]
            if clave in vistos:
                continue
            vistos.add(clave)
            print(f"   [{kw}] …{frag}…")


def sondeo(tk, ruc, per):
    """SONDEO=si: (1) por qué falla alguna guía (reintenta y muestra el motivo, sin datos); (2) cuántos días de rango acepta la lista."""
    import datetime as dt
    a, m = int(per[:4]), int(per[4:])
    ini, fin = f"{a}-{m:02d}-01", f"{a}-{m:02d}-{calendar.monthrange(a, m)[1]:02d}"
    tapar = lambda t: re.sub(r"[A-Z0-9]{4}-\d+", "SERIE-NUM", re.sub(r"\d{6,}", "#####", t))  # noqa: E731
    print("\n🔎 1) Guías que no bajan: motivo")
    for cod in ("09", "31"):
        for x in listar(tk, ruc, cod, ini, fin):
            ide = f"{x.get('rucEmisor')}-{x.get('codCpe')}-{x.get('numSerie')}-{x.get('numCpe')}"
            est, b = pedir(f"{API}/{ide}/descarga/xml", tk)
            if est == 200:
                continue
            print(f"   {cod}: {est} · estado en la lista: {x.get('desEstado')} / {x.get('desSubEstado')} · CDR: {'sí' if x.get('fecGenCdr') else 'no'} "
                  f"· por evento: {x.get('cantGreXEvento')}")
            print(f"      respuesta: {tapar(b[:300].decode('utf-8', 'replace'))}")
            for ruta in ("pdf", "XML", "cdr", ""):   # otras formas de pedir el mismo documento
                e2, b2 = pedir(f"{API}/{ide}" + (f"/descarga/{ruta}" if ruta else ""), tk, intentos=1)
                print(f"      /{ruta or '(detalle)'}: {e2}")   # solo el código: el contenido trae serie y número
    print("\n🔎 2) Rango de fechas máximo (guías recibidas remitente, hasta el fin del mes)")
    f_fin = dt.date(a, m, calendar.monthrange(a, m)[1])
    for dias in (31, 45, 62, 92, 183, 366, 730):
        f_ini = f_fin - dt.timedelta(days=dias - 1)
        q = dict(numRucEmisor="", numRucReceptor=ruc, codCpe="09", numSerie="", numCpe="", fecEmisionIni=str(f_ini),
                 fecEmisionFin=str(f_fin), codEstado="", codSubEstado="", rangoHoras="", page="1", per_page="100", tipBusqueda="2")
        t = time.time()
        est, b = pedir(API + "?" + urllib.parse.urlencode(q), tk, intentos=1)
        if est == 200:
            d = json.loads(b)
            print(f"   {dias:>4} días: OK · {(d.get('paginacion') or {}).get('totalRegistros')} guías · {time.time() - t:.1f} s")
        else:
            print(f"   {dias:>4} días: {est} · {tapar(b[:250].decode('utf-8', 'replace'))}")


def main():
    ruc, usuario, clave = (os.environ.get(k, "") for k in ("SUNAT_RUC", "SUNAT_USUARIO", "SUNAT_CLAVE"))
    per = os.environ.get("PERIODO") or time.strftime("%Y%m")
    a, m = int(per[:4]), int(per[4:])
    ini, fin = f"{a}-{m:02d}-01", f"{a}-{m:02d}-{calendar.monthrange(a, m)[1]:02d}"
    paralelo = int(os.environ.get("PARALELO") or "8")
    t0 = time.time()
    sol = Sol()
    sol.login(ruc, usuario, clave)
    t1 = time.time()
    tk = token_gre(sol)
    t2 = time.time()
    if not tk:
        sys.exit("No salió el permiso de Consulta de GRE (¿cambió el código de menú?)")
    print(f"🔑 Ingreso a SOL sin navegador: {t1 - t0:.1f} s · permiso de guías: {t2 - t1:.1f} s")
    if os.environ.get("SONDEO") == "si":
        return sondeo(tk, ruc, per)
    if os.environ.get("SONDEO") == "masiva":
        return sondeo_masiva(sol, tk)
    resumen = []
    for cod, nombre in (("09", "GRE Remitente"), ("31", "GRE Transportista")):
        t3 = time.time()
        # SUNAT acepta como máximo 30 días por consulta (error 2026): el mes va en dos tramos
        filas = listar(tk, ruc, cod, ini, f"{a}-{m:02d}-15") + listar(tk, ruc, cod, f"{a}-{m:02d}-16", fin)
        t4 = time.time()
        print(f"\n📋 {nombre} {CUALES} en {per}: {len(filas)} (lista en {t4 - t3:.1f} s)")
        if filas:
            print(f"   campos de la lista: {list(filas[0])}")
            estados = {}
            for x in filas:
                estados[x.get("desEstado") or "?"] = estados.get(x.get("desEstado") or "?", 0) + 1
            print(f"   estados: {estados}")

        def una(x):
            ide = f"{x.get('rucEmisor')}-{x.get('codCpe')}-{x.get('numSerie')}-{x.get('numCpe')}"
            est, b = pedir(f"{API}/{ide}/descarga/xml", tk)
            if est != 200:
                return str(est), 0
            try:
                xml = base64.b64decode(json.loads(b).get("xml") or "")
            except Exception:
                return "respuesta rara", 0
            ok = b"DespatchAdvice" in xml[:600] or b"DespatchAdvice" in xml
            return ("ok" if ok else "no es guía"), len(xml)

        def pdf(x):   # PDF oficial de SUNAT (sale aunque falte el XML)
            ide = f"{x.get('rucEmisor')}-{x.get('codCpe')}-{x.get('numSerie')}-{x.get('numCpe')}"
            est, b = pedir(f"{API}/{ide}/descarga/pdf", tk)
            if est != 200:
                return str(est), 0
            try:
                p = base64.b64decode(json.loads(b).get("pdf") or "")
            except Exception:
                return "respuesta rara", 0
            return ("ok" if p[:4] == b"%PDF" else "no es PDF"), len(p)

        t5 = time.time()
        with ThreadPoolExecutor(max_workers=paralelo) as ex:
            res = list(ex.map(una, filas))
        t6 = time.time()
        cuenta = {}
        for e, _ in res:
            cuenta[e] = cuenta.get(e, 0) + 1
        kb = sum(n for _, n in res) // 1024
        print(f"   📄 XML: {cuenta} · {kb} KB · {t6 - t5:.1f} s ({paralelo} a la vez)")
        t7 = time.time()
        with ThreadPoolExecutor(max_workers=paralelo) as ex:
            rp = list(ex.map(pdf, filas))
        t8 = time.time()
        cp = {}
        for e, _ in rp:
            cp[e] = cp.get(e, 0) + 1
        print(f"   📕 PDF oficial: {cp} · {sum(n for _, n in rp) // 1024} KB · {t8 - t7:.1f} s")
        sin_nada = sum(1 for a, b in zip(res, rp) if a[0] != "ok" and b[0] != "ok")
        print(f"   guías sin XML ni PDF: {sin_nada}")
        resumen.append(f"| {nombre} | {len(filas)} | {cuenta.get('ok', 0)} | {cp.get('ok', 0)} | {t4 - t3:.1f} s | {t6 - t5:.1f} s | {t8 - t7:.1f} s |")
    txt = "\n".join([f"## 🚚 Guías {CUALES} SIN navegador · {per}", "",
                     f"Ingreso a SOL {t1 - t0:.1f} s · permiso {t2 - t1:.1f} s · total {time.time() - t0:.1f} s", "",
                     "| Tipo | Guías | XML bien | PDF bien | Lista | XML | PDF |", "|---|---|---|---|---|---|---|"] + resumen +
                    ["", "_Prueba: no se guardó nada._"])
    print("\n" + txt)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8").write(txt + "\n")


if __name__ == "__main__":
    main()
