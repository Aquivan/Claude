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
    resumen = []
    for cod, nombre in (("09", "GRE Remitente"), ("31", "GRE Transportista")):
        t3 = time.time()
        filas = listar(tk, ruc, cod, ini, fin)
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

        t5 = time.time()
        with ThreadPoolExecutor(max_workers=paralelo) as ex:
            res = list(ex.map(una, filas))
        t6 = time.time()
        cuenta = {}
        for e, _ in res:
            cuenta[e] = cuenta.get(e, 0) + 1
        kb = sum(n for _, n in res) // 1024
        print(f"   📄 XML: {cuenta} · {kb} KB · {t6 - t5:.1f} s ({paralelo} a la vez)")
        resumen.append(f"| {nombre} | {len(filas)} | {cuenta.get('ok', 0)} | {t4 - t3:.1f} s | {t6 - t5:.1f} s |")
    txt = "\n".join([f"## 🚚 Guías {CUALES} SIN navegador · {per}", "",
                     f"Ingreso a SOL {t1 - t0:.1f} s · permiso {t2 - t1:.1f} s · total {time.time() - t0:.1f} s", "",
                     "| Tipo | Guías | XML bien | Lista | XML |", "|---|---|---|---|---|"] + resumen +
                    ["", "_Prueba: no se guardó nada._"])
    print("\n" + txt)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8").write(txt + "\n")


if __name__ == "__main__":
    main()
