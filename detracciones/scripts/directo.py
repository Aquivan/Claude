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
import time
import urllib.parse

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
    """Encuentra el idCache (JWT eyJ...) que el menú guarda en su variable global
    (idCache = "eyJ...") — el mismo que logoutAndLoad añade al execute."""
    m = re.search(r'\bidCache\s*=\s*["\'](eyJ[A-Za-z0-9_.\-]+)["\']', texto)   # asignación JS (global)
    if m:
        return m.group(1)
    m = re.search(r'idCache["\']?\s*[:=]\s*["\']?(eyJ[A-Za-z0-9_.\-]+)', texto)   # por si viene como campo
    if m:
        return m.group(1)
    m = re.search(r'(eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,})', texto)
    return m.group(1) if m else ""


def _rastro(nombre, texto, verbose):
    """Imprime pistas de dónde está el idCache en una respuesta (nombre de campo, no el valor)."""
    if not verbose:
        return
    idc = _buscar_idcache(texto)
    campos = sorted(set(re.findall(r'["\']?(\w*(?:idCache|cache|token|ticket|jwt|idEnvio|uuid)\w*)["\']?\s*[:=]', texto, re.I)))
    print(f"   [{nombre}] {len(texto)} bytes · idCache={'SÍ' if idc else 'no'} · campos-pista: {campos[:8]}")


def autenticar_menu_plataforma(sol, ruc, usuario, clave, verbose=False):
    """El menú de la Plataforma Única (cl-ti-itmenu2) tiene su PROPIA sesión (otro cliente
    OAuth que el menú clásico). Al pedir la opción, SUNAT devuelve una armadura que redirige
    a api-seguridad .../<cliente>/oauth2/authen?...&redirect_uri=...AutenticaMenuInternetPlataforma.
    Se inicia sesión en ESE cliente igual que el login normal (loginMenuSol + j_security_check
    con el originalUrl/state que trae la armadura) y queda lista la sesión del menú nuevo."""
    _, arm = sol.pedir(f"{MENU2}?pestana=*&agrupacion=*&exe={OPCION}")
    m = re.search(r'redirect\("([^"]+authen[^"]+)"\)', arm) or re.search(r'(https://api-seguridad[^"\']+authen[^"\']+)', arm)
    if not m:
        if verbose:
            print(f"   (sin armadura OAuth; la sesión del menú nuevo quizá ya existe · {len(arm)} bytes)")
        return False
    authen = m.group(1).replace("&amp;", "&")
    q = urllib.parse.parse_qs(urllib.parse.urlparse(authen).query)
    cid = q.get("client_id", [""])[0]
    redir = q.get("redirect_uri", [""])[0]
    state = q.get("state", [""])[0]
    sec = f"https://api-seguridad.sunat.gob.pe/v1/clientessol/{cid}/oauth2"
    if verbose:
        print(f"   armadura: cliente={cid[:8]}… redirect→{redir.split('//')[-1][:48]}…")
    # Login de ESE cliente (igual que Sol.login, pero con el originalUrl/state de la plataforma)
    sol.pedir(f"{sec}/loginMenuSol?lang=es-PE&showDni=true&showLanguages=false"
              f"&originalUrl={urllib.parse.quote(redir, safe='')}&state={urllib.parse.quote(state, safe='')}")
    sol.pedir(f"{sec}/j_security_check", {
        "tipo": "2", "dni": "", "custom_ruc": ruc, "j_username": usuario, "j_password": clave,
        "captcha": "", "originalUrl": redir, "state": state})
    if verbose:
        print(f"   login menú-plataforma → terminó en {sol.ultima_url.split('?')[0]}")
    return True


def entrar_plataforma(sol, ruc, usuario, clave, verbose=False):
    """Enganche completo: 1) autenticar el menú nuevo (su propio cliente OAuth),
    2) activo + prevApp, 3) execute → servletAcceso (deja la cookie de la plataforma)."""
    autenticar_menu_plataforma(sol, ruc, usuario, clave, verbose)
    _, t_menu = sol.pedir(f"{MENU2}?pestana=*&agrupacion=*&exe={OPCION}")
    _rastro("menu+exe(2)", t_menu, verbose)
    if verbose:   # logoutAndLoad añade el idCache: ver su cuerpo y la variable global idCache
        for fn in ["logoutAndLoad", "cargaSubmenu", "cambiaModoAplicacion"]:
            m = re.search(r"function\s+" + fn + r"\s*\([^)]*\)\s*\{.{0,900}?\n\s*\}", t_menu, re.S)
            if m:
                print(f"   --- {fn} ---")
                print("   " + re.sub(r"[0-9]", "#", re.sub(r"\s+", " ", m.group(0)))[:850])
        for mm in list(re.finditer(r"(var\s+)?idCache\s*=\s*[^;]{0,60}", t_menu))[:4]:
            print("   [idCache=]", re.sub(r"[0-9]", "#", re.sub(r"\s+", " ", mm.group(0)))[:90])
    _, t_act = sol.pedir(MENU2, {"action": "activo"})
    _, t_prev = sol.pedir(MENU2, {"action": "prevApp"})
    _rastro("prevApp(2)", t_prev, verbose)
    idc = _buscar_idcache(t_menu) or _buscar_idcache(t_prev) or _buscar_idcache(t_act)
    if verbose:
        print(f"   cookies en sesión: {sorted({c.name for c in sol.jar})[:24]}")
    # El execute que redirige a servletAcceso lleva idCache Y el selector de servidor &s=ww1
    url_exe = f"{MENU2}?action=execute&code={OPCION}" + (f"&idCache={idc}" if idc else "") + "&s=ww1"
    loc = sol.ubicacion(url_exe)
    if verbose:
        print(f"   execute(idCache={'sí' if idc else 'no'}) → Location: {re.sub(r'idCache=[^&]+', 'idCache=<JWT>', (loc or '(ninguna)'))[:160]}")
        if loc:   # forma de la salida: nombre y largo de cada dato (sin valores), y si su idCache es el mismo
            qs = urllib.parse.parse_qsl(urllib.parse.urlparse(loc).query, keep_blank_values=True)
            print("   salida: " + loc.split("?")[0][:90] + " · " + ", ".join(f"{k}({len(v)})" for k, v in qs)
                  + f" · idCache igual al del menú: {dict(qs).get('idCache') == idc}")
    if loc:
        sol.pedir(loc if loc.startswith("http") else PLAT + loc)   # servletAcceso: deja la cookie
        sol.pedir(CARRITO, headers={"Referer": loc})               # como el navegador: carga el carrito
    else:
        sol.pedir(url_exe)
    if verbose:
        plat = [f"{c.name}@{c.domain}" for c in sol.jar if "plataforma" in c.domain]
        print(f"   cookies de plataforma: {plat or '(ninguna)'}")
    return idc, sol.ultima_url


def _cabeceras(idc):
    """Las cabeceras que la pantalla web manda a la API: el idCache va AQUÍ (no en la URL)."""
    return {
        "Accept": "application/json, text/plain, */*",
        "Content-Type": "application/json; charset=utf-8",
        "Referer": CARRITO, "X-Requested-With": "XMLHttpRequest",
        "idCache": idc, "idFormulario": "*MENU*", "lang": "es",
    }


def consultar(sol, fini, ffin, tipo_consulta, idc="", tipo_cuenta="1"):
    """Pide el JSON de pagos de detracciones del rango. tipo_consulta: pagosIndividuales / pagosMasivos."""
    params = {"fechaInicio": fini, "fechaFin": ffin, "tipoCuenta": tipo_cuenta,
              "tipoConsulta": tipo_consulta, "periodo": "", "_": str(int(time.time() * 1000))}
    url = f"{API}/consultar?" + urllib.parse.urlencode(params)
    st, t = sol.pedir(url, headers=_cabeceras(idc), intentos=2)
    try:
        return st, url, json.loads(t)
    except Exception:
        return st, url, {"_texto": re.sub(r"<[^>]+>", " ", t)[:200]}


def valores_iniciales(sol, idc=""):
    url = f"{API}/obtenervaloresparametrosiniciales?_=" + str(int(time.time() * 1000))
    st, t = sol.pedir(url, headers=_cabeceras(idc), intentos=2)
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

    ruc, usuario, clave = os.environ["SUNAT_RUC"], os.environ["SUNAT_USUARIO"], os.environ["SUNAT_CLAVE"]
    sol = Sol()
    sol.login(ruc, usuario, clave)
    print("1) Login SOL: OK")

    idc, fin = entrar_plataforma(sol, ruc, usuario, clave, verbose=True)
    host = re.sub(r"https://([^/]+)/.*", r"\1", fin or "")
    print(f"2) Entrar a la plataforma: terminó en host '{host}'")
    if "plataformaunica" not in (fin or ""):
        print("   ⚠️ No llegó a la plataforma; el execute no redirigió como se esperaba.")

    st, vi = valores_iniciales(sol, idc)
    print(f"3) Valores iniciales: HTTP {st} · cod={vi.get('cod')} · msg={str(vi.get('msg'))[:60]!r}")

    fini, ffin = rango_mes(a.periodo)
    for tipo in ["pagosIndividuales", "pagosMasivos"]:
        st, url, d = consultar(sol, fini, ffin, tipo, idc)
        corta = re.sub(r"idCache=[^&]+", "idCache=<JWT>", url.replace(PLAT, "<plataforma>"))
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
