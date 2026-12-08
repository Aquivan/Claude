"""
directo.py — Proyecto "Detracciones · Grupo".

Pide la "Consulta de Pago de Detracciones" de la Plataforma Única de SUNAT
SIN abrir un navegador: reutiliza la sesión SOL (cookies) y copia exactamente
el enganche que hace la pantalla web:

  1) Login SOL normal (clase Sol, solo cookies).
  2) Menú nuevo: POST action=prevApp  → deja la sesión lista.
  3) GET  ...MenuInternetPlataforma.htm?action=execute&code=55.2.1.1.4
     → responde 302 a  e-plataformaunica.sunat.gob.pe/servletAcceso?...&idCache=<JWT>
     que el propio opener sigue y GUARDA la cookie de la plataforma.
  4) GET  e-plataformaunica.sunat.gob.pe/v1/recaudacion/tributaria/declapago/
          detracciones/t/consultar?fechaInicio=..&fechaFin=..&tipoCuenta=1&tipoConsulta=..
     → JSON { cod, msg, resultado }.  NO hay token Bearer: todo va por cookie.

Se confirmó con el navegador (modo "espiar") que NINGÚN pedido lleva Authorization:
la autenticación es 100 % por cookie de sesión. Por eso esto es posible sin Chrome.

Modo diagnóstico (--probar): imprime solo pasos, códigos HTTP, cod/msg y CUÁNTOS
registros (cifras tapadas). No imprime claves, montos ni RUC de terceros.
Las claves SOL llegan por variables de entorno (SUNAT_RUC/USUARIO/CLAVE).
"""
import argparse
import calendar
import functools
import json
import os
import re
import sys

print = functools.partial(print, flush=True)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "retenciones", "scripts"))
from descargar_cre import Sol  # noqa: E402  (login SOL compartido)

MENU2 = "https://e-menu.sunat.gob.pe/cl-ti-itmenu2/MenuInternetPlataforma.htm"
PLAT = "https://e-plataformaunica.sunat.gob.pe"
CARRITO = f"{PLAT}/app/recaudacion/tributaria/internet/html/carrito.html"
API = f"{PLAT}/v1/recaudacion/tributaria/declapago/detracciones/t"
OPCION = "55.2.1.1.4"   # Consulta de Pago de Detracciones


def rango_mes(periodo):
    a, m = int(periodo[:4]), int(periodo[4:6])
    return f"01/{m:02d}/{a}", f"{calendar.monthrange(a, m)[1]:02d}/{m:02d}/{a}"


def _buscar_idcache(texto):
    """Encuentra el idCache (JWT eyJ...) en una respuesta del menú, si viene."""
    m = re.search(r'idCache["\']?\s*[:=]\s*["\']?(eyJ[A-Za-z0-9_.\-]+)', texto)
    if m:
        return m.group(1)
    m = re.search(r'(eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,})', texto)
    return m.group(1) if m else ""


def entrar_plataforma(sol, verbose=False):
    """Copia el enganche del navegador: carga el menú, activo, prevApp (de donde sale el
    idCache), execute con ese idCache (que redirige a servletAcceso y deja la cookie)."""
    sol.pedir(f"{MENU2}?pestana=*&agrupacion=*")
    sol.pedir(MENU2, {"action": "activo"})
    _, t_prev = sol.pedir(MENU2, {"action": "prevApp"})
    idc = _buscar_idcache(t_prev)
    if verbose:
        print(f"   prevApp: {len(t_prev)} bytes · ¿idCache?: {'sí (' + str(len(idc)) + ' car.)' if idc else 'no visible'}")
    # execute: ver a dónde redirige (sin seguir), luego seguirlo
    url_exe = f"{MENU2}?action=execute&code={OPCION}" + (f"&idCache={idc}" if idc else "")
    loc = sol.ubicacion(url_exe)
    if verbose:
        print(f"   execute → Location: {re.sub(r'idCache=[^&]+', 'idCache=<JWT>', (loc or '(ninguna)'))[:150]}")
    if loc:
        sol.pedir(loc if loc.startswith("http") else PLAT + loc)   # servletAcceso: deja la cookie
    else:
        sol.pedir(url_exe)
    return idc, sol.ultima_url


def consultar(sol, fini, ffin, tipo_consulta, tipo_cuenta="1"):
    """Pide el JSON de pagos de detracciones del rango. tipo_consulta: pagosIndividuales / pagosMasivos."""
    params = {"fechaInicio": fini, "fechaFin": ffin, "tipoCuenta": tipo_cuenta, "tipoConsulta": tipo_consulta}
    import urllib.parse
    url = f"{API}/consultar?" + urllib.parse.urlencode(params)
    st, t = sol.pedir(url, headers={
        "Accept": "application/json, text/plain, */*",
        "Referer": CARRITO, "X-Requested-With": "XMLHttpRequest"}, intentos=2)
    try:
        return st, url, json.loads(t)
    except Exception:
        return st, url, {"_texto": re.sub(r"<[^>]+>", " ", t)[:200]}


def valores_iniciales(sol):
    st, t = sol.pedir(f"{API}/obtenervaloresparametrosiniciales", headers={
        "Accept": "application/json, text/plain, */*", "Referer": CARRITO,
        "X-Requested-With": "XMLHttpRequest"}, intentos=2)
    try:
        return st, json.loads(t)
    except Exception:
        return st, {"_texto": re.sub(r"<[^>]+>", " ", t)[:200]}


def tapar(v):
    return re.sub(r"\d", "#", str(v or ""))


def resumen_resultado(res):
    """Describe el 'resultado' sin revelar montos ni RUC: tipo, tamaño y nombres de campos."""
    if isinstance(res, list):
        campos = sorted(res[0].keys()) if res and isinstance(res[0], dict) else []
        return f"lista de {len(res)} registro(s); campos: {campos}"
    if isinstance(res, dict):
        return f"objeto; campos: {sorted(res.keys())}"
    return f"{type(res).__name__}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--periodo", required=True, help="Mes AAAAMM")
    ap.add_argument("--probar", action="store_true", help="Solo diagnóstico (no revela datos)")
    a = ap.parse_args()

    sol = Sol()
    sol.login(os.environ["SUNAT_RUC"], os.environ["SUNAT_USUARIO"], os.environ["SUNAT_CLAVE"])
    print("1) Login SOL: OK")

    idc, fin = entrar_plataforma(sol, verbose=True)
    host = re.sub(r"https://([^/]+)/.*", r"\1", fin or "")
    print(f"2) Entrar a la plataforma: terminó en host '{host}'")
    if "plataformaunica" not in (fin or ""):
        print("   ⚠️ No llegó a la plataforma; el execute no redirigió como se esperaba.")

    st, vi = valores_iniciales(sol)
    print(f"3) Valores iniciales: HTTP {st} · cod={vi.get('cod')} · msg={str(vi.get('msg'))[:60]!r}")

    fini, ffin = rango_mes(a.periodo)
    for tipo in ["pagosIndividuales", "pagosMasivos"]:
        st, url, d = consultar(sol, fini, ffin, tipo)
        corta = url.replace(PLAT, "<plataforma>")
        print(f"4) Consultar {tipo} {a.periodo}: HTTP {st}")
        print(f"   URL enviada: {corta}")
        if isinstance(d, dict) and "cod" in d:
            print(f"   cod={d.get('cod')} · msg={str(d.get('msg'))[:80]!r}")
            print(f"   resultado: {resumen_resultado(d.get('resultado'))}")
        else:
            print(f"   respuesta no-JSON o inesperada: {tapar(d)[:160]}")

    print("\nFin. Si el paso 4 devolvió cod/resultado con registros, detracciones ya funciona SIN navegador.")


if __name__ == "__main__":
    main()
