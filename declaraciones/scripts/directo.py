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


def constancia_json_detalle(sol, idc, num):
    st, t = sol.pedir(f"{BASE}/factoriaDetalleFormulario/{num}", headers=_cab(idc), intentos=2)
    try:
        return st, json.loads(t)
    except Exception:
        return st, {}


def reporte_pdf(sol, idc, endpoint, codigo_ecm, num):
    url = f"{PLAT}/v1/recaudacion/tributaria/consulta/t/visorconstancia/{endpoint}?codigoEcm={urllib.parse.quote(codigo_ecm)}&numeroOrden={num}"
    st, b = sol.pedir(url, headers=dict(_cab(idc), Accept="application/pdf,*/*"), binario=True, intentos=2)
    return st, b


def constancia_pdf(sol, idc, codigo_ecm, num):
    return reporte_pdf(sol, idc, "factoriaGenerarReporteConstancia", codigo_ecm, num)


def _ecms(*fuentes):
    """Reúne posibles codigoEcm (GUID) de varios dicts, sin repetir, conservando el nombre del campo."""
    vistos, out = set(), []
    for d in fuentes:
        if not isinstance(d, dict):
            continue
        for k, v in d.items():
            if "ecm" in k.lower() and isinstance(v, str) and len(v) >= 8 and v not in vistos:
                vistos.add(v)
                out.append((k, v))
    return out


def _tapar(v):
    return re.sub(r"[0-9]", "#", str(v or ""))


# nombres de endpoint candidatos para el PDF «Detalle de la declaración» (guardarDeclaracion)
CANDIDATOS_DETALLE = ["factoriaGenerarReporteDetalle", "factoriaGenerarReporteConstancia",
                      "factoriaGenerarReporteDetalleConstancia", "factoriaGenerarReporteDeclaracion",
                      "factoriaGenerarReporteCasillas", "factoriaGenerarReporteFormulario"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--anio", default="")
    ap.add_argument("--mes", default="", help="MM (vacío = escanear el año entero)")
    ap.add_argument("--probar", action="store_true")
    a = ap.parse_args()
    ruc, usuario, clave = os.environ["SUNAT_RUC"], os.environ["SUNAT_USUARIO"], os.environ["SUNAT_CLAVE"]
    hoy = time.localtime()
    anio = a.anio or str(hoy.tm_year)

    sol = Sol()
    sol.login(ruc, usuario, clave)
    print("1) Login SOL: OK")
    idc, fin = entrar_plataforma(sol, ruc, usuario, clave)
    host = urllib.parse.urlparse(fin or "").netloc
    print(f"2) Entrar a la plataforma: host '{host}' · idCache={'sí' if idc else 'NO'}")

    # Escanear: un mes si se dio, o el año entero (y el anterior) para hallar una 0621/0626.
    lista = []
    if a.mes:
        st, lista = consulta(sol, idc, anio, a.mes, anio, a.mes)
        print(f"3) factoriaConsulta {a.mes}/{anio}: HTTP {st} · {len(lista) if isinstance(lista, list) else '?'} declaración(es)")
        lista = lista if isinstance(lista, list) else []
    else:
        for y in (anio, str(int(anio) - 1)):
            st, parte = consulta(sol, idc, y, "01", y, "12")
            n = len(parte) if isinstance(parte, list) else 0
            print(f"3) factoriaConsulta año {y}: HTTP {st} · {n} declaración(es)")
            if isinstance(parte, list):
                lista += parte
            if any(str(x.get("codFor") or "").zfill(4) in ("0621", "0626") for x in lista):
                break

    if lista:
        print(f"   campos de un item: {sorted(lista[0].keys())}")
        print(f"   formularios: {sorted({str(x.get('codFor') or '').zfill(4) for x in lista})}")
        # Constancia oficial de la primera declaración cualquiera (ya probado que funciona)
        it = lista[0]
        num = str(it.get("numOrd") or "")
        ecm = str(it.get("ecmFormulario") or "")
        ste, cj = constancia_json(sol, idc, num)
        if ecm:
            stp, pdf = constancia_pdf(sol, idc, ecm, num)
            ok = isinstance(pdf, bytes) and pdf[:5] == b"%PDF-"
            print(f"4) PDF constancia N° {_tapar(num)}: HTTP {stp} · {len(pdf) if isinstance(pdf, bytes) else 0} bytes · {'✅ es PDF' if ok else '❌'}")

        # DETALLE: primera 0621/0626; reunir codigoEcm del item + de factoriaDetalleFormulario y probar endpoints
        d = next((x for x in lista if str(x.get("codFor") or "").zfill(4) in ("0621", "0626")), None)
        if not d:
            print("5) No hay 0621/0626 en el rango; no se puede resolver el PDF de detalle aquí.")
        else:
            numd = str(d.get("numOrd") or "")
            std, dj = constancia_json_detalle(sol, idc, numd)
            print(f"5) factoriaDetalleFormulario N° {_tapar(numd)} (form {str(d.get('codFor')).zfill(4)}): HTTP {std} · claves {sorted(dj.keys())[:20] if isinstance(dj, dict) else '?'}")
            candidatos_ecm = _ecms(d, cj if isinstance(cj, dict) else {}, dj if isinstance(dj, dict) else {})
            # el ecmFormulario sirve para la constancia; para el detalle probamos primero los OTROS
            candidatos_ecm = [p for p in candidatos_ecm if p[0] != "ecmFormulario"] + [p for p in candidatos_ecm if p[0] == "ecmFormulario"]
            print(f"   codigoEcm candidatos: {[(k, _tapar(v)[:8]+'…') for k, v in candidatos_ecm]}")
            hallado = False
            for ep in CANDIDATOS_DETALLE:
                for k, v in candidatos_ecm:
                    ste2, pdf2 = reporte_pdf(sol, idc, ep, v, numd)
                    es = isinstance(pdf2, bytes) and pdf2[:5] == b"%PDF-"
                    marca = "✅ PDF" if es else (f"HTTP {ste2}" + ("" if isinstance(pdf2, bytes) and len(pdf2) < 400 else ""))
                    print(f"   · {ep} + {k}: {marca}" + (f" · {len(pdf2)} bytes" if es else ""))
                    if es:
                        print(f"   >>> DETALLE RESUELTO: endpoint='{ep}', codigoEcm=campo '{k}'")
                        hallado = True
                        break
                if hallado:
                    break
            if not hallado:
                print("   (ningún candidato devolvió PDF; quizá SUNAT no da detalle para esta declaración)")

    print("\nFin.")


if __name__ == "__main__":
    main()
