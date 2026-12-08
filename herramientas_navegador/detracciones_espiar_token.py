"""
espiar_token.py — Proyecto "Detracciones · Grupo".

Abre con un navegador Chrome real la opción de "Consulta de Pago de Detracciones"
de la NUEVA PLATAFORMA (Plataforma Única) y ANOTA, solo para entender el mecanismo,
cómo esa pantalla consigue su permiso (token) y qué cabecera manda al pedir los datos,
con el fin de construir un descargador rápido SIN navegador.

Todo va enmascarado: el valor del token nunca se imprime (solo su forma: cuántas
partes y cuántos caracteres), de las cookies solo se listan los NOMBRES, y de las
respuestas solo se imprime el estado y qué llaves trae el JSON — NUNCA montos ni
RUC de terceros (regla del repositorio público). Las claves SOL llegan por variables
de entorno (SUNAT_RUC, SUNAT_USUARIO, SUNAT_CLAVE) y nunca se imprimen.

Uso:  python espiar_token.py --codigo 55.2.1.1.4 --periodo 202610
"""
import argparse
import calendar
import json
import os
import re
import sys

from playwright.sync_api import sync_playwright

PLATAFORMA = "https://e-menu.sunat.gob.pe/cl-ti-itmenu2/MenuInternetPlataforma.htm?pestana=*&agrupacion=*"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36")
ESTATICO = re.compile(r"\.(js|css|png|gif|jpg|jpeg|svg|woff2?|ttf|ico|map)(\?|$)", re.I)
# Cabeceras del navegador que no dicen nada del mecanismo (ruido)
RUIDO = {"accept", "accept-encoding", "accept-language", "cache-control", "pragma",
         "sec-ch-ua", "sec-ch-ua-mobile", "sec-ch-ua-platform", "sec-fetch-dest",
         "sec-fetch-mode", "sec-fetch-site", "user-agent", "connection", "host",
         "content-length", "upgrade-insecure-requests", "priority", "dnt"}


def forma_token(valor):
    """Describe un token SIN revelarlo: cuántas partes separadas por punto y su largo."""
    v = valor.strip()
    if v.lower().startswith("bearer "):
        v = v[7:].strip()
        pre = "Bearer "
    else:
        pre = ""
    partes = v.split(".")
    if len(partes) == 3:                         # parece un JWT: encabezado.datos.firma
        detalle = " (parece JWT: 3 partes " + "/".join(str(len(p)) for p in partes) + " caracteres)"
    else:
        detalle = f" ({len(v)} caracteres, {len(partes)} parte/s)"
    return f"{pre}<oculto>{detalle}"


def resumir_cabeceras(headers):
    """Devuelve las cabeceras que SÍ importan para replicar, enmascarando lo sensible."""
    fuera = []
    for nombre, valor in sorted(headers.items()):
        bajo = nombre.lower()
        if bajo in RUIDO or bajo.startswith("sec-"):
            continue
        if bajo == "cookie":
            nombres = sorted({c.split("=", 1)[0].strip() for c in valor.split(";") if "=" in c})
            fuera.append(f"cookie: [nombres: {', '.join(nombres)}]")
        elif bajo in ("authorization", "x-access-token", "x-auth-token", "x-token", "token",
                      "ticket", "x-csrf-token", "x-xsrf-token") or "token" in bajo or "auth" in bajo:
            fuera.append(f"{nombre}: {forma_token(valor)}")
        else:
            # cabecera informativa (content-type, referer, origin, x-*): se puede ver,
            # pero recortada por si acaso
            fuera.append(f"{nombre}: {valor[:120]}")
    return fuera


def resumir_cuerpo_token(texto):
    """Si una respuesta trae un token, muestra solo las LLAVES del JSON y la forma del token."""
    try:
        d = json.loads(texto)
    except Exception:
        return None
    if not isinstance(d, dict):
        return None
    llaves = set(d.keys())
    pistas = {"access_token", "token", "id_token", "refresh_token", "ticket", "jwt", "accessToken"}
    if not (llaves & pistas) and not any("token" in k.lower() for k in llaves):
        return None
    salida = []
    for k, v in d.items():
        if isinstance(v, str) and (len(v) > 40 or "token" in k.lower() or "." in v and v.count(".") == 2):
            salida.append(f"{k}={forma_token(v)}")
        elif isinstance(v, (str, int, float, bool)):
            salida.append(f"{k}={v}")
        else:
            salida.append(f"{k}=<{type(v).__name__}>")
    return "{ " + ", ".join(salida) + " }"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--codigo", default="55.2.1.1.4")
    ap.add_argument("--periodo", default="")
    ap.add_argument("--salida", default="pantallas")
    a = ap.parse_args()
    ruc, usuario, clave = (os.environ.get(k, "") for k in ["SUNAT_RUC", "SUNAT_USUARIO", "SUNAT_CLAVE"])
    if not (ruc and usuario and clave):
        sys.exit("Faltan SUNAT_RUC / SUNAT_USUARIO / SUNAT_CLAVE")
    os.makedirs(a.salida, exist_ok=True)
    activo = {"on": False}
    pedidos = []          # resumen de cada pedido relevante (para el recetario final)

    with sync_playwright() as p:
        nav = p.chromium.launch()
        ctx = nav.new_context(viewport={"width": 1366, "height": 900}, locale="es-PE", user_agent=UA)
        pag = ctx.new_page()

        def interesa(url):
            return ("sunat.gob.pe" in url and not ESTATICO.search(url)
                    and "about:blank" not in url and "/rb_" not in url)

        def al_pedir(req):
            if not activo["on"] or not interesa(req.url):
                return
            # PETICIÓN COMPLETA a los endpoints de datos (para ver dónde va el idCache)
            if any(k in req.url for k in ("/consultar", "obtenervaloresparametrosiniciales", "obtenerconstancia", "descargarconstancia", "constancia")):
                print(f"\n  @@ {req.method} {enmascara_url(req.url)}")
                try:
                    todas = req.all_headers()
                except Exception:
                    todas = req.headers
                for nombre, valor in sorted(todas.items()):
                    bajo = nombre.lower()
                    if bajo == "cookie":
                        print(f"       cookie: [nombres: {sorted({c.split('=',1)[0].strip() for c in valor.split(';') if '=' in c})}]")
                    elif bajo in RUIDO or bajo.startswith("sec-"):
                        continue
                    elif "cache" in bajo or "token" in bajo or "auth" in bajo or "ticket" in bajo:
                        print(f"       {nombre}: {forma_token(valor)}")
                    else:
                        print(f"       {nombre}: {valor[:100]}")
            if req.resource_type not in ("xhr", "fetch", "document"):
                return
            cabs = resumir_cabeceras(req.headers)
            # ¿manda un token en el pedido?
            lleva_token = any(re.search(r"token|authorization|ticket", c, re.I) for c in cabs)
            print(f"\n  >> {req.method} {req.url[:190]}")
            for c in cabs:
                print(f"       {c}")
            try:
                env = req.post_data or ""
            except Exception:
                env = "(binario)"
            if env:
                print(f"       cuerpo-enviado: {env[:300].replace(clave, '***')}")
            pedidos.append({"metodo": req.method, "url": req.url.split("?")[0],
                            "token_en_pedido": lleva_token, "tipo": req.resource_type})

        def enmascara_url(u):
            return re.sub(r"(idCache|code|token|state)=[^&]+", r"\1=<oculto>", u)

        def al_responder(r):
            if not activo["on"] or not interesa(r.url):
                return
            # ENGANCHE CRUDO: execute y servletAcceso completos, con su Location (idCache tapado)
            if "action=execute" in r.url or "servletAcceso" in r.url or "AutenticaMenuInternetPlataforma" in r.url:
                try:
                    loc = r.headers.get("location", "")
                except Exception:
                    loc = ""
                print(f"  ## {r.request.method} HTTP {r.status}  {enmascara_url(r.url)}")
                if loc:
                    print(f"       Location: {enmascara_url(loc)}")
            if r.request.resource_type not in ("xhr", "fetch", "document"):
                return
            ct = ""
            try:
                ct = r.headers.get("content-type", "")
            except Exception:
                pass
            extra = ""
            # Si la respuesta ENTREGA un token, mostrar solo sus llaves (no montos)
            if "json" in ct:
                try:
                    tok = resumir_cuerpo_token(r.text())
                    if tok:
                        extra = f"  ← ENTREGA TOKEN: {tok}"
                    else:
                        # solo las llaves de primer nivel, nunca los valores (pueden ser montos)
                        d = json.loads(r.text())
                        if isinstance(d, dict):
                            extra = f"  llaves: {sorted(d.keys())}"
                        elif isinstance(d, list):
                            extra = f"  (lista de {len(d)} elementos)"
                except Exception:
                    pass
            print(f"  << HTTP {r.status} [{ct.split(';')[0]}]{extra}  {r.url[:150]}")

        ctx.on("request", al_pedir)
        ctx.on("response", al_responder)

        # 1) Ingreso a la Plataforma Única
        pag.goto(PLATAFORMA, wait_until="networkidle", timeout=60000)
        pag.wait_for_timeout(2000)
        if pag.locator("#txtRuc").count():
            pag.fill("#txtRuc", ruc); pag.fill("#txtUsuario", usuario); pag.fill("#txtContrasena", clave)
            pag.click("#btnAceptar")
            pag.wait_for_load_state("networkidle", timeout=60000)
        pag.wait_for_timeout(6000)
        print("Dentro de la plataforma:", pag.url[:140], "|", pag.title())

        # 2) Abrir la opción espiando TODO el enganche (aquí nace el token)
        print(f"\n========== Abriendo opción {a.codigo} (espiando enganche) ==========")
        activo["on"] = True
        pag.goto(PLATAFORMA.replace("pestana=*&agrupacion=*", "pestana=*&agrupacion=*&exe=" + a.codigo),
                 wait_until="networkidle", timeout=60000)
        pag.wait_for_timeout(9000)

        # 3) Si hay periodo, llenar el formulario y Consultar (dispara el pedido real de datos)
        if a.periodo:
            anio, mes = int(a.periodo[:4]), int(a.periodo[4:6])
            ult = calendar.monthrange(anio, mes)[1]
            fr = next((f for f in pag.frames if "plataformaunica" in f.url and f.locator("#btnConsultar").count()), None)
            if fr:
                print(f"\n========== Consultando {a.periodo} (espiando el pedido de datos) ==========")
                try:
                    for sel, val in [("#fechaInicio", f"01/{mes:02d}/{anio}"), ("#fechaFin", f"{ult:02d}/{mes:02d}/{anio}")]:
                        fr.evaluate("([s, v]) => { const e = document.querySelector(s); if(e){ e.removeAttribute('readonly'); e.value = v; e.dispatchEvent(new Event('change', {bubbles: true})); } }", [sel, val])
                    if fr.locator("#tipoCuenta").count():
                        fr.select_option("#tipoCuenta", "1")
                    if fr.locator("#tipoConsulta").count():
                        fr.select_option("#tipoConsulta", "pagosIndividuales")
                    fr.click("#btnConsultar")
                    pag.wait_for_timeout(9000)
                    # 3b) Abrir la PRIMERA constancia de depósito (ver endpoints obtenerconstancia/descargarconstancia)
                    print("\n========== Abriendo la primera Constancia de Depósito ==========")
                    try:
                        num = fr.evaluate("""() => { const a = [...document.querySelectorAll('a,button')].find(e => /^\\d{8,}$/.test((e.innerText||'').trim())); return a ? a.innerText.trim() : ''; }""")
                        if num:
                            fr.evaluate("([n]) => { try { constancia(n, 0); } catch(e){} }", [num])
                            pag.wait_for_timeout(6000)
                            try:
                                with pag.expect_download(timeout=20000):
                                    fr.evaluate("() => { try { guardarConstancia(); } catch(e){} }")
                            except Exception:
                                fr.evaluate("() => { try { guardarConstancia(); } catch(e){} }")
                            pag.wait_for_timeout(5000)
                        else:
                            print("  (no se vio ningún número de constancia en la tabla)")
                    except Exception as e:
                        print("  (no se pudo abrir la constancia:", str(e)[:150], ")")
                except Exception as e:
                    print("  (no se pudo consultar:", str(e)[:150], ")")
            else:
                print("  (no apareció el formulario #btnConsultar; mira las fotos)")
        activo["on"] = False

        # 4) Recetario: resumen de qué host/ruta trae los datos y si viaja con token
        print("\n========== RESUMEN DEL ENGANCHE ==========")
        vistos = set()
        for d in pedidos:
            llave = (d["metodo"], d["url"])
            if llave in vistos:
                continue
            vistos.add(llave)
            print(f"  {d['metodo']:4} {d['url']:90} token_en_pedido={d['token_en_pedido']} ({d['tipo']})")

        ctx.close(); nav.close()


if __name__ == "__main__":
    main()
