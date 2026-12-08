"""
directo.py — Proyecto "Declaraciones · Grupo".

Pide la "Consulta de Declaraciones y Pagos" de la Plataforma Única de SUNAT
SIN abrir un navegador: reutiliza la sesión SOL (cookies) y copia el mismo
enganche que ya funciona en detracciones:

  1) Login SOL (clase Sol).
  2) Autenticar el menú NUEVO (cl-ti-itmenu2) con su propio cliente OAuth.
  3) execute&code=55.2.1.1.1&s=ww1 → servletAcceso (deja la cookie de la plataforma).
  4) Pedir los datos con las cabeceras de la pantalla (idCache / idFormulario=*MENU* / lang):
       · factoriaConsulta/<formularios>/-/-/mi/ai/mf/af/false/true   → lista de declaraciones
       · factoriaConstanciaFormulario/<N°> y factoriaDetalleFormulario/<N°>  → datos (JSON)
       · consulta/t/visorconstancia/factoriaGenerarReporteConstancia?codigoEcm=..&numeroOrden=..
         → el PDF OFICIAL de la constancia (application/pdf). ¡Sin navegador!

Modo diagnóstico (--probar): solo pasos, códigos HTTP y conteos; nunca claves, montos ni
RUC de terceros. Las claves SOL llegan por variables de entorno (SUNAT_RUC/USUARIO/CLAVE).
"""
import argparse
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
BASE = f"{PLAT}/v1/recaudacion/tributaria/consultadeclaracion/t/internet/declaracion"
PDF = f"{PLAT}/v1/recaudacion/tributaria/consulta/t/visorconstancia/factoriaGenerarReporteConstancia"
OPCION = "55.2.1.1.1"   # Consulta de Declaraciones y Pagos
FORMULARIOS = "0601,0621,0626,0648,1662,detr"


def _buscar_idcache(texto):
    m = re.search(r'\bidCache\s*=\s*["\'](eyJ[A-Za-z0-9_.\-]+)["\']', texto)
    if m:
        return m.group(1)
    m = re.search(r'(eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,})', texto)
    return m.group(1) if m else ""


def autenticar_menu_plataforma(sol, ruc, usuario, clave):
    _, arm = sol.pedir(f"{MENU2}?pestana=*&agrupacion=*&exe={OPCION}")
    m = re.search(r'redirect\("([^"]+authen[^"]+)"\)', arm) or re.search(r'(https://api-seguridad[^"\']+authen[^"\']+)', arm)
    if not m:
        return
    authen = m.group(1).replace("&amp;", "&")
    q = urllib.parse.parse_qs(urllib.parse.urlparse(authen).query)
    cid, redir, state = q.get("client_id", [""])[0], q.get("redirect_uri", [""])[0], q.get("state", [""])[0]
    sec = f"https://api-seguridad.sunat.gob.pe/v1/clientessol/{cid}/oauth2"
    sol.pedir(f"{sec}/loginMenuSol?lang=es-PE&showDni=true&showLanguages=false"
              f"&originalUrl={urllib.parse.quote(redir, safe='')}&state={urllib.parse.quote(state, safe='')}")
    sol.pedir(f"{sec}/j_security_check", {
        "tipo": "2", "dni": "", "custom_ruc": ruc, "j_username": usuario, "j_password": clave,
        "captcha": "", "originalUrl": redir, "state": state})


def entrar_plataforma(sol, ruc, usuario, clave):
    autenticar_menu_plataforma(sol, ruc, usuario, clave)
    _, t_menu = sol.pedir(f"{MENU2}?pestana=*&agrupacion=*&exe={OPCION}")
    sol.pedir(MENU2, {"action": "activo"})
    sol.pedir(MENU2, {"action": "prevApp"})
    idc = _buscar_idcache(t_menu)
    loc = sol.ubicacion(f"{MENU2}?action=execute&code={OPCION}" + (f"&idCache={idc}" if idc else "") + "&s=ww1")
    if loc:
        sol.pedir(loc if loc.startswith("http") else PLAT + loc)
        sol.pedir(CARRITO, headers={"Referer": loc})
    return idc, sol.ultima_url


def _cab(idc):
    return {"Accept": "application/json, text/plain, */*", "Content-Type": "application/json; charset=utf-8",
            "Referer": CARRITO, "X-Requested-With": "XMLHttpRequest",
            "idCache": idc, "idFormulario": "*MENU*", "lang": "es-PE"}


def consulta(sol, idc, anio_i, mes_i, anio_f, mes_f):
    url = f"{BASE}/factoriaConsulta/{FORMULARIOS}/-/-/{mes_i}/{anio_i}/{mes_f}/{anio_f}/false/true?foobar={int(time.time()*1000)}"
    st, t = sol.pedir(url, headers=_cab(idc), intentos=2)
    try:
        d = json.loads(t)
        return st, d if isinstance(d, list) else []
    except Exception:
        return st, {"_texto": re.sub(r"<[^>]+>", " ", t)[:200]}


def constancia_json(sol, idc, num):
    st, t = sol.pedir(f"{BASE}/factoriaConstanciaFormulario/{num}", headers=_cab(idc), intentos=2)
    try:
        return st, json.loads(t)
    except Exception:
        return st, {}


def constancia_pdf(sol, idc, codigo_ecm, num):
    url = f"{PDF}?codigoEcm={urllib.parse.quote(codigo_ecm)}&numeroOrden={num}"
    st, b = sol.pedir(url, headers=dict(_cab(idc), Accept="application/pdf,*/*"), binario=True, intentos=2)
    return st, b


def _tapar(v):
    return re.sub(r"[0-9]", "#", str(v or ""))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--anio", required=True)
    ap.add_argument("--mes", required=True, help="MM")
    ap.add_argument("--probar", action="store_true")
    a = ap.parse_args()
    ruc, usuario, clave = os.environ["SUNAT_RUC"], os.environ["SUNAT_USUARIO"], os.environ["SUNAT_CLAVE"]

    sol = Sol()
    sol.login(ruc, usuario, clave)
    print("1) Login SOL: OK")
    idc, fin = entrar_plataforma(sol, ruc, usuario, clave)
    print(f"2) Entrar a la plataforma: host '{re.sub(r'https://([^/]+)/.*', r'\\1', fin or '')}' · idCache={'sí' if idc else 'NO'}")

    st, lista = consulta(sol, idc, a.anio, a.mes, a.anio, a.mes)
    if not isinstance(lista, list):
        print(f"3) factoriaConsulta: HTTP {st} · respuesta inesperada: {_tapar(lista)[:160]}")
        return
    print(f"3) factoriaConsulta {a.mes}/{a.anio}: HTTP {st} · {len(lista)} declaración(es)")
    if lista:
        it = lista[0]
        print(f"   campos: {sorted(it.keys())}")
        num = str(it.get("numOrd") or "")
        # buscar el codigoEcm (de la constancia) para bajar el PDF oficial
        ste, cj = constancia_json(sol, idc, num)
        ecm = ""
        for k in ("ecmFormulario", "codigoEcm", "ecmConstancia", "ecmCasillas"):
            if isinstance(cj, dict) and cj.get(k):
                ecm = str(cj[k]); break
        if not ecm and isinstance(cj, dict):
            m = re.search(r"\{[0-9A-Fa-f\-]{30,40}\}", json.dumps(cj))
            ecm = m.group(0) if m else ""
        print(f"4) factoriaConstanciaFormulario N° {_tapar(num)}: HTTP {ste} · codigoEcm {'hallado' if ecm else 'no hallado'}")
        if ecm:
            stp, pdf = constancia_pdf(sol, idc, ecm, num)
            ok = isinstance(pdf, bytes) and pdf[:5] == b"%PDF-"
            print(f"5) PDF oficial de la constancia: HTTP {stp} · {len(pdf) if isinstance(pdf, bytes) else 0} bytes · {'✅ es PDF' if ok else '❌ no es PDF'}")

    print("\nFin. Si salió el listado y el PDF, declaraciones también funciona SIN navegador.")


if __name__ == "__main__":
    main()
