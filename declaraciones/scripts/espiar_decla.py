"""
espiar_decla.py — Proyecto "Declaraciones · Grupo" (diagnóstico de SOLO LECTURA).

Reutiliza la clase Consulta (que ya sabe entrar a SOL y manejar el formulario) para
observar, con un Chrome real, CÓMO pide la Plataforma Única los datos de declaraciones:
  · el POST a factoriaConsulta (URL, cuerpo y cabeceras — para replicarlo sin navegador),
  · y qué pide al tocar "exportar constancia" (si el PDF sale de un endpoint del servidor
    o lo arma el navegador) — eso decide si las constancias se pueden bajar sin Chrome.

Todo enmascarado: no imprime claves, ni montos, ni RUC de terceros; del idCache solo su
forma; de las cookies solo los nombres; de las respuestas solo estado y llaves.
Las claves SOL llegan por variables de entorno (SUNAT_RUC/USUARIO/CLAVE).
"""
import functools
import os
import re
import sys

print = functools.partial(print, flush=True)
from playwright.sync_api import sync_playwright  # noqa: E402

sys.path.insert(0, os.path.dirname(__file__))
from descargar_declaraciones import Consulta, periodos_por_defecto, UA  # noqa: E402

RUIDO = {"accept", "accept-encoding", "accept-language", "cache-control", "pragma",
         "sec-ch-ua", "sec-ch-ua-mobile", "sec-ch-ua-platform", "sec-fetch-dest",
         "sec-fetch-mode", "sec-fetch-site", "user-agent", "connection", "host",
         "content-length", "upgrade-insecure-requests", "priority", "dnt", "origin",
         "x-dtpc", "traceparent", "tracestate", "x-dtreferer"}
INTERES = ("factoriaConsulta", "factoriaConstanciaFormulario", "factoriaDetalleFormulario",
           "exportar", "constancia", "/pdf", "generar", "imprimir", "descargar", "reporte", "detalle")


def forma_token(v):
    v = v[7:].strip() if v.lower().startswith("bearer ") else v
    p = v.split(".")
    return f"<oculto> ({'JWT 3 partes '+'/'.join(str(len(x)) for x in p) if len(p)==3 else str(len(v))+' car.'})"


def enmascara(u):
    return re.sub(r"(idCache|token|state|code)=[^&]+", r"\1=<oculto>", u)


def cabeceras(req):
    try:
        todas = req.all_headers()
    except Exception:
        todas = req.headers
    out = []
    for n, val in sorted(todas.items()):
        b = n.lower()
        if b in RUIDO or b.startswith("sec-"):
            continue
        if b == "cookie":
            out.append("cookie: [nombres: " + str(sorted({c.split('=', 1)[0].strip() for c in val.split(';') if '=' in c})) + "]")
        elif "cache" in b or "token" in b or "auth" in b or "ticket" in b:
            out.append(f"{n}: {forma_token(val)}")
        else:
            out.append(f"{n}: {val[:90]}")
    return out


def main():
    ruc, usuario, clave = (os.environ.get(k, "") for k in ["SUNAT_RUC", "SUNAT_USUARIO", "SUNAT_CLAVE"])
    if not (ruc and usuario and clave):
        sys.exit("Faltan SUNAT_RUC / SUNAT_USUARIO / SUNAT_CLAVE")
    desde, hasta = periodos_por_defecto()
    anio, mes = hasta[:4], hasta[4:6]

    with sync_playwright() as p:
        nav = p.chromium.launch()
        ctx = nav.new_context(viewport={"width": 1366, "height": 900}, locale="es-PE", user_agent=UA)
        pag = ctx.new_page()
        espiando = {"on": False}

        def interesa(u):
            return "sunat.gob.pe" in u and any(k in u for k in INTERES)

        def al_pedir(req):
            if not espiando["on"] or not interesa(req.url):
                return
            print(f"\n  @@ {req.method} {enmascara(req.url)}")
            for c in cabeceras(req):
                print(f"       {c}")
            try:
                cuerpo = req.post_data or ""
            except Exception:
                cuerpo = "(binario)"
            if cuerpo:
                print(f"       cuerpo: {re.sub(r'[0-9]', '#', cuerpo)[:400]}")

        def al_responder(r):
            if not espiando["on"] or not interesa(r.url):
                return
            ct = ""
            try:
                ct = r.headers.get("content-type", "").split(";")[0]
            except Exception:
                pass
            print(f"  << HTTP {r.status} [{ct}] {enmascara(r.url)[:150]}")

        ctx.on("request", al_pedir)
        ctx.on("response", al_responder)

        c = Consulta(pag, ruc, usuario, clave)
        print(f"Dentro. Consultando {mes}/{anio} …")
        espiando["on"] = True
        datos = c.buscar(anio, mes, mes)
        print(f"\nfactoriaConsulta devolvió {len(datos)} declaración(es).")
        if datos:
            num = str(datos[0].get("numOrd") or datos[0].get("numOrden") or "")
            print(f"  campos de un item: {sorted(datos[0].keys())}")
            if num:
                print(f"\n========== Exportar constancia del N° {re.sub(r'[0-9]', '#', num)} (ver si el PDF es del servidor) ==========")
                try:
                    pdf, cf, det = c.constancia(num)
                    print(f"  constancia(): PDF {len(pdf)} bytes · empieza con {pdf[:5]!r}")
                except Exception as e:
                    print(f"  (constancia no se pudo: {str(e)[:150]})")
                cod = str(datos[0].get("codFor") or "").zfill(4)
                if cod in ("0621", "0626"):
                    print(f"\n========== Exportar DETALLE del N° {re.sub(r'[0-9]', '#', num)} (ver endpoint del PDF de detalle) ==========")
                    try:
                        pdfd = c.detalle(num)
                        print(f"  detalle(): PDF {len(pdfd)} bytes · empieza con {pdfd[:5]!r}")
                    except Exception as e:
                        print(f"  (detalle no se pudo: {str(e)[:150]})")
        espiando["on"] = False
        ctx.close(); nav.close()


if __name__ == "__main__":
    main()
