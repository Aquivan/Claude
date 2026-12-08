"""
declaraciones_espiar.py — RESERVA (kit de navegador), "Declaraciones · Grupo" (SOLO LECTURA).

Herramienta para INVESTIGAR pantallas de SUNAT. No es parte de la descarga (esa es 100 %
directa). Reutiliza el motor de navegador `motor_decla_navegador.Consulta` (entra a SOL y
maneja el formulario) para observar, con un Chrome real, CÓMO pide la Plataforma Única los
datos de declaraciones:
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
from motor_decla_navegador import Consulta, periodos_por_defecto, UA  # noqa: E402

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
        espiando["on"] = True
        # Buscar en un rango AMPLIO (este año y el anterior) para hallar una 0621/0626
        an = int(anio)
        datos = []
        for y in (an, an - 1):
            try:
                datos += c.buscar(str(y), "01", "12")
            except Exception as e:
                print(f"  (buscar {y} no se pudo: {str(e)[:100]})")
            if any(str(x.get("codFor") or "").zfill(4) in ("0621", "0626") for x in datos):
                break
        print(f"\nfactoriaConsulta devolvió {len(datos)} declaración(es) en el rango amplio.")
        if datos:
            print(f"  campos de un item: {sorted(datos[0].keys())}")
            print(f"  formularios vistos: {sorted({str(x.get('codFor') or '').zfill(4) for x in datos})}")
            # constancia: la primera declaración cualquiera
            num = str(datos[0].get("numOrd") or "")
            if num:
                print(f"\n========== Exportar constancia del N° {re.sub(r'[0-9]', '#', num)} ==========")
                try:
                    pdf, cf, det = c.constancia(num)
                    print(f"  constancia(): PDF {len(pdf)} bytes · empieza con {pdf[:5]!r}")
                except Exception as e:
                    print(f"  (constancia no se pudo: {str(e)[:150]})")
            # detalle: la primera 0621/0626
            d26 = next((x for x in datos if str(x.get("codFor") or "").zfill(4) in ("0621", "0626")), None)
            if d26:
                numd = str(d26.get("numOrd") or "")
                print(f"\n========== Exportar DETALLE del N° {re.sub(r'[0-9]', '#', numd)} (form {str(d26.get('codFor')).zfill(4)}) ==========")
                try:
                    pdfd = c.detalle(numd)
                    print(f"  detalle(): PDF {len(pdfd)} bytes · empieza con {pdfd[:5]!r}")
                except Exception as e:
                    print(f"  (detalle no se pudo: {str(e)[:150]})")
            else:
                print("  (no se halló ninguna 0621/0626 en el rango; no se pudo espiar el detalle)")
        espiando["on"] = False
        ctx.close(); nav.close()


if __name__ == "__main__":
    main()
