"""
sondeo_gre_recibidas.py — Proyecto "GRE por SUNAT". Sondeo de SOLO LECTURA de «Consulta de GRE → GRE recibidas».

Objetivo: saber si las guías de remisión RECIBIDAS (las que nos emiten proveedores y transportistas) se pueden bajar
en XML de forma directa (sin navegador), como ya se hace con las facturas por la vía «controlcpe».

Qué hace (no cambia nada en SUNAT):
  1. Entra a SOL con la empresa y abre Consulta de GRE (como una persona, con clics).
  2. Elige «GRE recibidas», anota las opciones (individual / por fechas …) y busca por un rango de fechas.
  3. GRABA las direcciones internas que usa la página (método, ruta, respuesta) y lee del código de la página
     los nombres de sus servicios (rutas /v1/…): son las pistas para pedirlo directo.
  4. Intenta bajar el XML de la primera guía de la lista (desde la página).
  5. REPITE esos pedidos directo, fuera del navegador, con el mismo permiso, para ver si funcionan solos.

El repositorio es público: no se imprimen claves ni permisos (tokens); números largos y series se tapan.
Variables: SUNAT_RUC, SUNAT_USUARIO, SUNAT_CLAVE; opcional DESDE/HASTA (dd/mm/aaaa).
"""
import datetime as dt
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gre_robot as G   # noqa: E402  (reusa el ingreso a SOL y las ayudas de pantalla)


def tapar(t):
    t = re.sub(r"\b\d{6,}\b", "#####", str(t))
    t = re.sub(r"\b[A-Z]{1,2}[A-Z0-9]{2,3}-\d+\b", "XXXX-9", t)   # serie-número
    t = re.sub(r"eyJ[\w-]+\.[\w-]+\.[\w-]+", "<permiso>", t)        # tokens
    return re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "***@***", t)


def ruta(u):
    """Dirección sin datos: dominio + ruta, con números y series tapados; parámetros solo por nombre."""
    base, _, q = u.partition("?")
    nombres = ",".join(sorted({p.split("=")[0] for p in q.split("&") if p})) if q else ""
    return tapar(base) + (f"?[{nombres}]" if nombres else "")


LLAMADAS = []      # (método, url completa, estado, tipo, encabezados del pedido, cuerpo del pedido, claves de la respuesta)
PW = {}            # playwright y el contexto (para probar su cliente HTTP)
CODIGO_JS = {}     # url → texto del código de la página (para buscar nombres de servicios)
DATOS = []         # (url, json) de las respuestas de api-cpe (solo en memoria; nunca se imprimen)


def grabar(ctx):
    def al_responder(r):
        try:
            req = r.request
            u = r.url
            tipo = (r.headers.get("content-type") or "").split(";")[0]
            if req.resource_type == "script" or u.endswith(".js"):
                if "sunat" in u and len(CODIGO_JS) < 40:
                    try:
                        CODIGO_JS[u] = r.text()
                    except Exception:
                        pass
                return
            if req.resource_type in ("image", "stylesheet", "font", "media"):
                return
            if not re.search(r"sunat\.gob\.pe", u):
                return
            claves = ""
            if "json" in tipo:
                try:
                    d = r.json()
                    if "api-cpe" in u:
                        DATOS.append((u, d))
                    if isinstance(d, dict):
                        claves = "{" + ", ".join(list(d)[:15]) + "}"
                        for k, v in d.items():   # una lista adentro: cuántos y qué campos
                            if isinstance(v, list) and v and isinstance(v[0], dict):
                                claves += f" · {k}: {len(v)} × {{{', '.join(list(v[0])[:25])}}}"
                                break
                    elif isinstance(d, list):
                        claves = f"[{len(d)}]" + (f" × {{{', '.join(list(d[0])[:25])}}}" if d and isinstance(d[0], dict) else "")
                except Exception:
                    pass
            LLAMADAS.append((req.method, u, r.status, tipo, dict(req.headers), req.post_data or "", claves))
        except Exception:
            pass
    ctx.on("response", al_responder)


def texto_visible(fr, n=1500):
    try:
        return tapar(fr.inner_text("body")[:n]).replace("\n", " / ")
    except Exception:
        return ""


def mostrar_pantalla(fr, titulo):
    print(f"\n--- {titulo}: «{tapar(G.pantalla(fr))}»")
    try:
        campos = fr.evaluate(G.CAMPOS_JS)
        print("   campos:", [(c.get("n"), c.get("l")) for c in campos][:25])
    except Exception:
        pass
    try:
        print("   botones:", [b.strip() for b in fr.locator("button:visible").all_inner_texts() if b.strip()][:25])
        print("   opciones (radio/etiquetas):", [tapar(t.strip()) for t in fr.locator("label:visible").all_inner_texts() if t.strip()][:30])
    except Exception:
        pass
    print("   texto:", texto_visible(fr, 900))


def clic_texto(fr, pag, t):
    try:
        fr.get_by_text(t, exact=True).first.click(timeout=5000)
        G.esperar(pag, 800)
        return True
    except Exception:
        return False


def fecha_fc(fr, pag, fc, valor):
    """Fecha en el calendario de SUNAT (ngbDatepicker): con el botón 📅 (mes, año, día); si no, escribiéndola."""
    f = fr.locator(f"input[formcontrolname={fc}]").first
    d, mes, a = (int(x) for x in valor.split("/"))
    try:
        print(f"   campo {fc}:", tapar(f.evaluate("e => { let p = e; for (let i = 0; i < 3 && p.parentElement; i++) p = p.parentElement; return p.outerHTML.replace(/\\s+/g, ' ').slice(0, 900); }")))
    except Exception:
        pass
    # 0) campo «date» del navegador: se llena con AAAA-MM-DD
    try:
        f.fill(f"{a:04d}-{mes:02d}-{d:02d}", timeout=4000)
        f.dispatch_event("change")
        f.press("Tab")
        G.esperar(pag, 500)
        if (f.input_value() or "").strip() == f"{a:04d}-{mes:02d}-{d:02d}":
            print(f"   fecha {fc}: puesta (AAAA-MM-DD)")
            return
    except Exception as e:
        print(f"   fecha {fc} (AAAA-MM-DD): {type(e).__name__}")
    # 1) teclado real (como una persona): clic, borrar y escribir
    try:
        f.click(timeout=3000)
        pag.keyboard.press("Control+A")
        pag.keyboard.press("Backspace")
        pag.keyboard.type(valor, delay=80)
        pag.keyboard.press("Tab")
        G.esperar(pag, 500)
        if (f.input_value() or "").strip() == valor:
            print(f"   fecha {fc}: puesta (teclado)")
            return
    except Exception as e:
        print(f"   teclado {fc}: {type(e).__name__}")
    try:
        bt = f.locator("xpath=ancestor::*[.//button or .//*[contains(@class,'calendar') or contains(@class,'fa-')]][1]").locator("button, i, span[class*=calendar], [class*=fa-calendar]").first
        bt.click(timeout=4000)
        G.esperar(pag, 900)
        cal = fr.locator("ngb-datepicker:visible").last
        cal.wait_for(timeout=4000)
        sel = cal.locator("select")
        if sel.count() >= 2:
            sel.nth(0).select_option(str(mes))
            sel.nth(1).select_option(str(a))
            G.esperar(pag, 500)
        cal.locator(".ngb-dp-day:not(.disabled) > div:not(.outside)", has_text=re.compile(rf"^\s*{d}\s*$")).first.click(timeout=4000)
        G.esperar(pag, 900)
    except Exception as e:
        print(f"   calendario {fc}: {type(e).__name__}; pruebo escribiendo")
        try:
            f.evaluate("e => { e.removeAttribute('readonly'); e.readOnly = false; e.disabled = false; }")
            f.click(timeout=3000)
            f.fill("", timeout=3000)
            f.type(valor, delay=60)
            f.press("Tab")
        except Exception as e2:
            print(f"   escribir {fc}: {type(e2).__name__}")
    pag.keyboard.press("Escape")
    G.esperar(pag, 400)
    try:
        print(f"   fecha {fc}: {'puesta' if (f.input_value() or '').strip() == valor else 'NO quedó («' + (f.input_value() or '') + '»)'}")
    except Exception:
        pass


def llenar_fechas(fr, pag, desde, hasta):
    if fr.locator("input[formcontrolname=fechaInicio]").count():
        fecha_fc(fr, pag, "fechaInicio", desde)
        fecha_fc(fr, pag, "fechaFin", hasta)
        return ["fechaInicio", "fechaFin"]
    """Llena los campos de fecha que encuentre (desde / hasta), sin tocar otra cosa."""
    marcados = fr.evaluate("""() => {
      const vis = e => e.offsetParent !== null;
      const xs = [...document.querySelectorAll('input')].filter(vis).filter(e => {
        const n = ((e.getAttribute('formcontrolname') || '') + ' ' + (e.name || '') + ' ' + (e.id || '') + ' ' + (e.placeholder || '')).toLowerCase();
        return /fec|date|desde|hasta|inicio|fin/.test(n) || /dd\\/mm/.test(n);
      });
      xs.forEach((e, i) => e.setAttribute('data-fecha', String(i)));
      return xs.map(e => (e.getAttribute('formcontrolname') || e.name || e.id || e.placeholder || '?'));
    }""")
    print("   campos de fecha:", marcados)
    for i, v in enumerate([desde, hasta][:len(marcados)]):
        try:
            G.llenar(fr.locator(f"[data-fecha='{i}']").first, v)
            fr.locator(f"[data-fecha='{i}']").first.press("Tab")
            G.esperar(pag, 500)
        except Exception as e:
            print(f"   no pude llenar la fecha {i}: {type(e).__name__}")
    return marcados


def contexto_servicios():
    """Trozos del código donde se arma cada dirección de la API (qué ruta, con qué datos)."""
    out = []
    for u, t in CODIGO_JS.items():
        if not re.search(r"main\.|common\.|^\d+\.", u.split("/")[-1]):
            continue
        for m in re.finditer(r"REST12\b|REST11\b|tipArchivo|consulta\(e,t\)\{|recibidas|fecEmisionIni", t):
            ini = max(0, m.start() - 160)
            out.append(re.sub(r"\s+", " ", t[ini:m.end() + 120]))
    vistos, res = set(), []
    for x in out:
        k = re.sub(r"[^a-z/]", "", x.lower())[:120]
        if k not in vistos:
            vistos.add(k)
            res.append(x)
    return res


def nombres_de_servicios():
    """Lee el código de la página y saca las rutas de servicios (/v1/…, …/consulta…, api-…sunat…)."""
    rutas = set()
    for u, t in CODIGO_JS.items():
        for m in re.finditer(r"""["'`]((?:https://[a-z0-9.-]*sunat\.gob\.pe)?/v\d+/[A-Za-z0-9_./{}$-]{3,120})["'`]""", t):
            rutas.add(m.group(1))
        for m in re.finditer(r"""["'`](https://[a-z0-9.-]*sunat\.gob\.pe[A-Za-z0-9_./-]{0,80})["'`]""", t):
            rutas.add(m.group(1))
        for m in re.finditer(r"""["'`]([A-Za-z0-9_./-]*(?:xml|XML|descarg|consulta|recibid|guia|gre)[A-Za-z0-9_./-]*)["'`]""", t):
            s = m.group(1)
            if "/" in s and 4 < len(s) < 120 and not s.startswith("./") and not s.endswith((".png", ".svg", ".css")):
                rutas.add(s)
    return sorted(rutas)


def repetir_directo(llamadas):
    """Repite cada pedido de datos fuera del navegador, con los mismos encabezados (permiso incluido). Solo GET/POST de consulta."""
    print("\n================ Pedidos repetidos DIRECTO (sin navegador)")
    vistos = set()
    for met, u, est, tipo, hdr, cuerpo, _ in llamadas:
        if est >= 400 or met not in ("GET", "POST") or not re.search(r"/v\d+/|api", u):
            continue
        if (met, u.split("?")[0]) in vistos:
            continue
        vistos.add((met, u.split("?")[0]))
        h = {k: v for k, v in hdr.items() if k.lower() in ("authorization", "content-type", "accept", "x-requested-with")}
        h["User-Agent"] = G.UA
        try:
            req = urllib.request.Request(u, data=cuerpo.encode() if met == "POST" and cuerpo else None, method=met, headers=h)
            with urllib.request.urlopen(req, timeout=60) as r:
                b = r.read()
                print(f"   ✅ {met} {ruta(u)} → {r.status} · {(r.headers.get('content-type') or '')[:40]} · {len(b)} bytes"
                      f" · con permiso: {'sí' if any(k.lower() == 'authorization' for k in h) else 'no (solo cookies del navegador)'}")
        except urllib.error.HTTPError as e:
            print(f"   ❌ {met} {ruta(u)} → HTTP {e.code} · {tapar(e.read()[:160].decode('utf-8', 'replace'))}")
        except Exception as e:
            print(f"   ❌ {met} {ruta(u)} → {type(e).__name__}")


def jwt_claims(tk):
    import base64
    try:
        p = tk.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))
    except Exception:
        return {}


def permiso_de_la_pagina():
    """Qué permiso usa la página (sin mostrarlo): para qué recursos sirve y de qué aplicación es."""
    for met, u, est, tipo, hdr, cuerpo, _ in LLAMADAS:
        a = next((v for k, v in hdr.items() if k.lower() == "authorization"), "")
        if a.startswith("Bearer "):
            c = jwt_claims(a[7:])
            print("\n================ Permiso que usa la página (solo su descripción)")
            for k in ("iss", "aud", "scope", "client_id", "clientId", "userdata"):
                if k in c:
                    v = c[k]
                    if k in ("client_id", "clientId"):
                        v = str(v)[:8] + "…"
                    if k == "userdata":
                        v = sorted(v) if isinstance(v, dict) else "…"
                    print(f"   {k}: {tapar(json.dumps(v, ensure_ascii=False))[:900]}")
            print(f"   dura: {(c.get('exp', 0) - c.get('iat', 0)) // 60} min")
            return


def con_permiso_api(llamadas):
    """¿Las mismas direcciones responden con NUESTRO permiso de API (client_id/secret, sin navegador)?"""
    cid, sec = os.environ.get("SIRE_CLIENT_ID"), os.environ.get("SIRE_CLIENT_SECRET")
    if not (cid and sec):
        return
    print("\n================ Las mismas direcciones con el permiso de API (sin navegador ni página)")
    for scope in ("https://api-cpe.sunat.gob.pe", "https://api-cpe.sunat.gob.pe/v1/contribuyente/controlcpe/consultaxml",
                  "https://api-cpe.sunat.gob.pe/v1/contribuyente/gre"):
        try:
            datos = urllib.parse.urlencode({"grant_type": "password", "username": os.environ["SUNAT_RUC"] + os.environ["SUNAT_USUARIO"],
                                            "password": os.environ["SUNAT_CLAVE"], "client_id": cid, "client_secret": sec, "scope": scope}).encode()
            with urllib.request.urlopen(urllib.request.Request(f"https://api-seguridad.sunat.gob.pe/v1/clientessol/{cid}/oauth2/token/", data=datos,
                                        method="POST", headers={"Content-Type": "application/x-www-form-urlencoded"}), timeout=30) as r:
                tk = json.loads(r.read())["access_token"]
        except Exception as e:
            print(f"   alcance {scope.split('.pe')[1] or '/'}: sin permiso ({type(e).__name__})")
            continue
        aud = jwt_claims(tk).get("aud", "")
        try:
            aud = json.loads(aud) if isinstance(aud, str) else aud
            aud = [f"{x.get('api', '').split('//')[-1]}{r.get('id')}" for x in aud for r in x.get("recurso", [])]
        except Exception:
            pass
        print(f"   alcance {scope.split('.pe')[1] or '/'}: recursos de NUESTRO permiso de API: {aud}")
        vistos = set()
        for met, u, est, tipo, hdr, cuerpo, _ in llamadas:
            if "api-cpe" not in u or est >= 400 or (met, u.split("?")[0]) in vistos:
                continue
            vistos.add((met, u.split("?")[0]))
            h = {"Authorization": "Bearer " + tk, "User-Agent": G.UA, "Accept": "application/json"}
            if met == "POST":
                h["Content-Type"] = "application/json"
            try:
                with urllib.request.urlopen(urllib.request.Request(u, data=cuerpo.encode() if met == "POST" and cuerpo else None, method=met, headers=h), timeout=60) as r:
                    b = r.read()
                    print(f"      ✅ {met} {ruta(u)} → {r.status} · {len(b)} bytes")
            except urllib.error.HTTPError as e:
                print(f"      ❌ {met} {ruta(u)} → HTTP {e.code} · {tapar(e.read()[:160].decode('utf-8', 'replace'))}")
            except Exception as e:
                print(f"      ❌ {met} {ruta(u)} → {type(e).__name__}")


def registros(d):
    """Filas de una respuesta (lista directa o la primera lista de dicts dentro)."""
    if isinstance(d, list):
        return [x for x in d if isinstance(x, dict)]
    if isinstance(d, dict):
        for v in d.values():
            if isinstance(v, list) and v and isinstance(v[0], dict):
                return v
            if isinstance(v, dict):
                x = registros(v)
                if x:
                    return x
    return []


def descarga_directa(tk):
    """Con el permiso de la página, sin navegador: lista de guías recibidas y descarga del XML de la primera (REST12)."""
    print("\n================ Descarga DIRECTA de guías con el permiso de la página")
    filas = []
    for u, d in DATOS:
        if "parametros" in u:
            continue
        f = registros(d)
        if f:
            print(f"   lista de {ruta(u)}: {len(f)} filas · campos {list(f[0])[:30]}")
            filas = filas or f
    if not filas:
        print("   (no hay lista de guías grabada)")
        return
    x = filas[0]
    k = {kk.lower(): vv for kk, vv in x.items()}
    def campo(*nombres):
        for n in nombres:
            for kk, vv in k.items():
                if kk == n.lower():
                    return str(vv)
        return ""
    ruc = campo("rucEmisor", "numRuc", "numRucEmisor", "numRucRemitente")
    cod = campo("codCpe", "codTipoCpe", "codComprobante") or "09"
    serie = campo("numSerie", "numSerieCpe", "serie")
    num = campo("numCpe", "numComprobante", "numero")
    print(f"   1.ª guía: ruc {'sí' if ruc else 'NO'} · tipo {cod} · serie {'sí' if serie else 'NO'} · número {'sí' if num else 'NO'}")
    if not (ruc and serie and num):
        return
    base = f"https://api-cpe.sunat.gob.pe/v1/contribuyente/gre/comprobantes/{ruc}-{cod}-{serie}-{num}"
    # encabezados que manda la página al bajar el XML (sin cookies)
    hx = next((hdr for met, u, est, tipo, hdr, c_, _ in LLAMADAS if "/descarga/" in u), {})
    print(f"   encabezados que usa la página al bajar: {sorted(k for k in hx if k.lower() not in ('authorization', 'cookie'))}")
    juegos = {
        "como la página": {k: v for k, v in hx.items() if k.lower() not in ("cookie", "host", "content-length") and not k.startswith(":")},
        "mínimo + Content-Type json": {"Authorization": "Bearer " + tk, "Content-Type": "application/json", "Accept": "application/json, text/plain, */*", "User-Agent": G.UA},
        "mínimo + Origin": {"Authorization": "Bearer " + tk, "Content-Type": "application/json", "Accept": "application/json, text/plain, */*", "User-Agent": G.UA,
                            "Origin": "https://e-factura.sunat.gob.pe", "Referer": "https://e-factura.sunat.gob.pe/"},
    }
    for nom, h in juegos.items():
        if not h:
            continue
        h = dict(h)
        h["Authorization"] = "Bearer " + tk
        for tip in ("xml", "pdf"):
            try:
                with urllib.request.urlopen(urllib.request.Request(f"{base}/descarga/{tip}", headers=h), timeout=90) as rr:
                    b = rr.read()
                    det = ""
                    try:
                        j = json.loads(b)
                        import base64
                        for kk, vv in (j.items() if isinstance(j, dict) else []):
                            if isinstance(vv, str) and len(vv) > 100:
                                raw = base64.b64decode(vv)
                                det += f" · «{kk}» = {len(raw)} bytes, empieza {raw[:5]!r}"
                    except Exception:
                        pass
                    print(f"   ✅ [{nom}] descarga/{tip} → {rr.status} · {len(b)} bytes{det}")
            except urllib.error.HTTPError as e:
                print(f"   ❌ [{nom}] descarga/{tip} → HTTP {e.code} · {tapar(e.read()[:120].decode('utf-8', 'replace'))}")
            except Exception as e:
                print(f"   ❌ [{nom}] descarga/{tip} → {type(e).__name__}")
    # ¿es la forma de conectarse? curl (HTTP/1.1 y HTTP/2) y el cliente HTTP de Playwright (con y sin cookies)
    import subprocess
    for nom, extra in (("curl HTTP/1.1", ["--http1.1"]), ("curl HTTP/2", ["--http2"])):
        try:
            out = subprocess.run(["curl", "-sS", "-m", "60", *extra, "-o", "/tmp/gx", "-w", "%{http_code} %{size_download} %{http_version}",
                                  "-H", "Authorization: Bearer " + tk, "-H", "Accept: application/json, text/plain, */*",
                                  "-H", "Referer: https://e-factura.sunat.gob.pe/", "-A", G.UA, f"{base}/descarga/xml"],
                                 capture_output=True, text=True, timeout=90)
            print(f"   [{nom}] → {out.stdout.strip()} {tapar(out.stderr.strip())[:150]}")
        except Exception as e:
            print(f"   [{nom}] → {type(e).__name__}")
    for nom, rc in (("Playwright sin cookies", PW["p"].request.new_context(user_agent=G.UA)), ("Playwright con cookies", PW["ctx"].request)):
        try:
            rr = rc.get(f"{base}/descarga/xml", headers={"Authorization": "Bearer " + tk, "Accept": "application/json, text/plain, */*",
                                                          "Referer": "https://e-factura.sunat.gob.pe/"}, timeout=60000)
            b = rr.body()
            print(f"   [{nom}] → {rr.status} · {len(b)} bytes · {list(json.loads(b))[:5] if rr.ok else tapar(b[:100])}")
        except Exception as e:
            print(f"   [{nom}] → {type(e).__name__}: {tapar(str(e))[:150]}")
    # encabezados de navegador (sec-fetch-*) desde Python
    hs = {"Authorization": "Bearer " + tk, "Accept": "application/json, text/plain, */*", "User-Agent": G.UA,
          "Referer": "https://e-factura.sunat.gob.pe/", "Origin": "https://e-factura.sunat.gob.pe", "Accept-Language": "es-PE,es;q=0.9",
          "sec-fetch-site": "same-site", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty",
          "sec-ch-ua": '"Chromium";v="129", "Not=A?Brand";v="8"', "sec-ch-ua-mobile": "?0", "sec-ch-ua-platform": '"Windows"'}
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{base}/descarga/xml", headers=hs), timeout=60) as rr:
            print(f"   ✅ [Python + sec-fetch] → {rr.status} · {len(rr.read())} bytes")
    except Exception as e:
        print(f"   ❌ [Python + sec-fetch] → {type(e).__name__}")
    # desde DENTRO de la página (fetch del navegador), varios a la vez
    try:
        fr = next(f for pg in PW["ctx"].pages for f in pg.frames if "consultagre" in f.url)
        ids = [f"{x.get('rucEmisor')}-{x.get('codCpe')}-{x.get('numSerie')}-{x.get('numCpe')}" for x in filas]
        r = fr.evaluate("""async ([ids, tk]) => {
          const t0 = performance.now();
          const una = async id => { try { const r = await fetch('https://api-cpe.sunat.gob.pe/v1/contribuyente/gre/comprobantes/' + id + '/descarga/xml',
              {headers: {Authorization: 'Bearer ' + tk, Accept: 'application/json, text/plain, */*'}});
            const j = r.ok ? await r.json() : null; return r.status + ':' + (j && j.xml ? j.xml.length : 0); } catch (e) { return 'error:' + e.message; } };
          const res = [];
          for (let i = 0; i < ids.length; i += 8) res.push(...await Promise.all(ids.slice(i, i + 8).map(una)));
          return {res, s: (performance.now() - t0) / 1000}; }""", [ids, tk])
        bien = sum(1 for x in r["res"] if x.startswith("200:") and int(x.split(":")[1]) > 100)
        malos = {}
        for x in r["res"]:
            if not x.startswith("200:"):
                malos[x.split(":")[0]] = malos.get(x.split(":")[0], 0) + 1
        print(f"   ⚡ [fetch dentro de la página, 8 a la vez] {bien} de {len(ids)} XML bien en {r['s']:.1f} s · otros: {malos}")
    except Exception as e:
        print(f"   [fetch dentro de la página] → {type(e).__name__}: {tapar(str(e))[:200]}")
    # velocidad: las primeras 10 guías de la lista, una tras otra, con el juego que funcione
    import time as _t
    h = {"Authorization": "Bearer " + tk, "Content-Type": "application/json", "Accept": "application/json, text/plain, */*", "User-Agent": G.UA,
         "Origin": "https://e-factura.sunat.gob.pe", "Referer": "https://e-factura.sunat.gob.pe/"}
    ok, t0 = 0, _t.time()
    for x in filas[:10]:
        kx = {kk.lower(): vv for kk, vv in x.items()}
        u = f"https://api-cpe.sunat.gob.pe/v1/contribuyente/gre/comprobantes/{kx.get('rucemisor')}-{kx.get('codcpe')}-{kx.get('numserie')}-{kx.get('numcpe')}/descarga/xml"
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=90) as rr:
                ok += rr.status == 200 and len(rr.read()) > 100
        except Exception:
            pass
    print(f"   ⏱ 10 XML seguidos: {ok} bien en {_t.time() - t0:.1f} s")
    return
    for tip in []:
        try:
            req = urllib.request.Request(f"{base}/descarga/{tip}", headers={"Authorization": "Bearer " + tk, "User-Agent": G.UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=60) as rr:
                b = rr.read()
                tipo = rr.headers.get("content-type") or ""
                det = ""
                if "json" in tipo:
                    try:
                        j = json.loads(b)
                        det = f" · JSON {list(j)[:10] if isinstance(j, dict) else type(j).__name__}"
                        for kk, vv in (j.items() if isinstance(j, dict) else []):
                            if isinstance(vv, str) and len(vv) > 200:
                                import base64
                                try:
                                    raw = base64.b64decode(vv)
                                    det += f" · «{kk}» en base64 = {len(raw)} bytes, empieza {raw[:2]!r}"
                                except Exception:
                                    pass
                    except Exception:
                        pass
                print(f"   ✅ descarga/{tip} → {rr.status} · {tipo[:40]} · {len(b)} bytes · empieza {b[:2]!r}{det}")
        except urllib.error.HTTPError as e:
            print(f"   ❌ descarga/{tip} → HTTP {e.code} · {tapar(e.read()[:120].decode('utf-8', 'replace'))}")
        except Exception as e:
            print(f"   ❌ descarga/{tip} → {type(e).__name__}")


def grabar_login(nav, ruc, usuario, clave):
    """Graba CÓMO SUNAT entrega el permiso al ingresar (direcciones, redirecciones, formularios; sin valores)."""
    ctx = nav.new_context(viewport={"width": 1366, "height": 1000}, locale="es-PE", user_agent=G.UA)
    pasos = []

    def req(r):
        if r.resource_type in ("image", "stylesheet", "font", "media", "script"):
            return
        if not re.search(r"sunat\.gob\.pe", r.url):
            return
        cuerpo = r.post_data or ""
        campos = sorted({x.split("=")[0] for x in cuerpo.split("&") if "=" in x})[:20] if cuerpo and "{" not in cuerpo[:2] else (
            "JSON" if cuerpo else "")
        pasos.append(f"→ {r.method} {ruta(r.url)}" + (f" · campos {campos}" if campos else ""))

    def resp(r):
        if r.request.resource_type in ("image", "stylesheet", "font", "media", "script") or not re.search(r"sunat\.gob\.pe", r.url):
            return
        loc = r.headers.get("location", "")
        extra = f" · va a {ruta(loc)}" if loc else ""
        ck = r.headers.get("set-cookie", "")
        if ck:
            extra += f" · cookies {sorted({c.split('=')[0].strip() for c in ck.split(chr(10))})[:8]}"
        tipo = (r.headers.get("content-type") or "").split(";")[0]
        if "json" in tipo:
            try:
                d = r.json()
                extra += f" · JSON {list(d)[:10] if isinstance(d, dict) else type(d).__name__}"
            except Exception:
                pass
        pasos.append(f"   ← {r.status} {tipo}{extra}")
    ctx.on("request", req)
    ctx.on("response", resp)
    pag = ctx.new_page()
    pag.goto(f"{G.SEC}/loginMenuSol?lang=es-PE&showDni=true&showLanguages=false&originalUrl={G.ORIG}&state={G.STATE}", wait_until="networkidle", timeout=60000)
    try:
        print("   formulario de ingreso:", tapar(pag.evaluate("() => [...document.forms].map(f => ({action: f.action, method: f.method, campos: [...f.elements].map(e => e.name || e.id).filter(Boolean)}))")))
    except Exception:
        pass
    pag.fill("#txtRuc", ruc)
    pag.fill("#txtUsuario", usuario)
    pag.fill("#txtContrasena", clave)
    pag.click("#btnAceptar")
    pag.wait_for_load_state("networkidle", timeout=60000)
    G.esperar(pag, 3000)
    G.pasar_avisos_sol(pag)
    for i in G.MENU_CONSULTA:
        for f in pag.frames:
            try:
                if f.evaluate("i => { const e = document.getElementById(i); if (!e) return false; (e.querySelector('a') || e).click(); return true; }", i):
                    break
            except Exception:
                continue
        G.esperar(pag, 1500)
    G.esperar(pag, 12000)
    print("\n================ Cómo entrega SUNAT el permiso al ingresar (en orden, sin datos)")
    for x in pasos[:140]:
        print("  ", tapar(x)[:330])
    try:   # dónde guarda la página el permiso (solo los nombres)
        for f in pag.frames:
            if "consultagre" in f.url:
                print("   almacenamiento de la página:", f.evaluate("() => ({session: Object.keys(sessionStorage), local: Object.keys(localStorage)})"))
    except Exception:
        pass
    ctx.close()


def main():
    ruc, usuario, clave = (os.environ.get(k, "") for k in ["SUNAT_RUC", "SUNAT_USUARIO", "SUNAT_CLAVE"])
    if not (ruc and usuario and clave):
        sys.exit("Faltan SUNAT_RUC / SUNAT_USUARIO / SUNAT_CLAVE")
    hoy = dt.date.today()
    desde = os.environ.get("DESDE") or (hoy - dt.timedelta(days=30)).strftime("%d/%m/%Y")
    hasta = os.environ.get("HASTA") or hoy.strftime("%d/%m/%Y")
    with sync_playwright() as p:
        nav = p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
        if os.environ.get("SOLO_LOGIN") == "si":
            grabar_login(nav, ruc, usuario, clave)
            nav.close()
            return
        ctx = pag = None
        for intento in range(3):
            try:
                ctx, pag, fr = G.ingresar(nav, ruc, usuario, clave, G.MENU_CONSULTA, "consultagre", "GRE emitidas")
                break
            except Exception as e:
                print(f"Intento {intento + 1}: no abrió Consulta de GRE ({type(e).__name__})")
                try:
                    getattr(e, "ctx", None) and e.ctx.close()
                except Exception:
                    pass
        else:
            sys.exit("No se pudo abrir Consulta de GRE")
        grabar(ctx)
        PW["p"], PW["ctx"] = p, ctx
        try:   # código de la página (los nombres de sus servicios): se baja por su dirección
            srcs = fr.evaluate("() => [...document.scripts].map(s => s.src).filter(Boolean)")
            for u in srcs[:30]:
                try:
                    CODIGO_JS[u] = ctx.request.get(u, timeout=30000).text()
                except Exception:
                    pass
            print(f"Código de la página: {len(CODIGO_JS)} archivos · {[u.split('/')[-1][:40] for u in CODIGO_JS]}")
        except Exception as e:
            print("código:", type(e).__name__)
        print("Ingreso a SOL y Consulta de GRE: OK ·", tapar(fr.url.split("?")[0]))
        mostrar_pantalla(fr, "Pantalla inicial")

        # 1) GRE recibidas: ¿qué formas de buscar ofrece?
        print("\nclic «GRE recibidas»:", clic_texto(fr, pag, "GRE recibidas"))
        mostrar_pantalla(fr, "Después de elegir recibidas")
        for forma in ("Por rango de fechas", "Masiva", "Rango de fechas", "Por fechas", "Por periodo", "Fecha de emisión"):
            if clic_texto(fr, pag, forma):
                print(f"clic «{forma}»: sí")
                break
        try:
            G.siguiente(fr, pag)
        except Exception as e:
            print("Siguiente:", type(e).__name__)
        G.esperar_carga(fr, pag)
        mostrar_pantalla(fr, "Criterios de búsqueda")

        # 2) Criterios: tipo de guía (si lo pide) + fechas, y buscar
        for t in ("GRE - Remitente", "Remitente"):
            if clic_texto(fr, pag, t):
                print(f"clic «{t}»: sí")
                break
        llenar_fechas(fr, pag, desde, hasta)
        for b in ("Buscar", "Consultar", "Siguiente"):
            if clic_texto(fr, pag, b):
                print(f"clic «{b}»: sí")
                break
        G.esperar(pag, 4000)
        G.esperar_carga(fr, pag)
        G.cerrar_avisos(fr, pag)
        mostrar_pantalla(fr, "Resultado")
        try:
            info = fr.evaluate("""() => { const t = [...document.querySelectorAll('table')].find(x => x.offsetParent !== null);
              if (!t) return null;
              return {columnas: [...t.querySelectorAll('thead th')].map(h => h.innerText.trim()), filas: t.querySelectorAll('tbody tr').length,
                      iconos: [...(t.querySelector('tbody tr') || document.createElement('tr')).querySelectorAll('a,button,i,img,span[class*=icon]')]
                        .map(e => (e.getAttribute('title') || e.getAttribute('aria-label') || e.className || '').toString().slice(0, 50))}; }""")
            print("   tabla:", tapar(json.dumps(info, ensure_ascii=False)))
        except Exception:
            pass

        # 3) ¿XML de la primera guía? (columna con «XML» en el título, o botón con ese texto)
        try:
            marcado = fr.evaluate("""() => {
              const t = [...document.querySelectorAll('table')].find(x => x.offsetParent !== null); if (!t) return 'sin tabla';
              const ths = [...t.querySelectorAll('thead th')]; const i = ths.findIndex(h => /xml/i.test(h.innerText));
              const fila = t.querySelector('tbody tr'); if (!fila) return 'sin filas';
              let b = null;
              if (i >= 0) { const c = fila.querySelectorAll('td')[i]; b = c && (c.querySelector('a,button,i,span,img') || c); }
              if (!b) b = [...fila.querySelectorAll('a,button,i,span,img')].find(e => /xml/i.test((e.getAttribute('title') || '') + e.className + e.innerText));
              if (!b) return 'sin botón XML (columnas: ' + ths.map(h => h.innerText.trim()).join(' | ') + ')';
              b.setAttribute('data-xml', '1'); return 'ok'; }""")
            print("\nbotón XML de la 1.ª guía:", tapar(marcado))
            if marcado == "ok":
                bajado = {}
                pag.on("download", lambda d: bajado.setdefault("dl", d))
                fr.locator("[data-xml='1']").first.click(timeout=5000)
                G.esperar(pag, 6000)
                if "dl" in bajado:
                    ruta_dl = bajado["dl"].path()
                    b = open(ruta_dl, "rb").read()
                    print(f"   ✅ se bajó un archivo: {len(b)} bytes · empieza con {b[:2]!r} (PK = ZIP, < = XML) · nombre {tapar(bajado['dl'].suggested_filename)}")
                else:
                    print("   no hubo descarga directa (ver las llamadas grabadas abajo)")
        except Exception as e:
            print("XML:", type(e).__name__)

        # 3b) ¿Descarga de TODO el bloque? (botón general de descargar/exportar en la pantalla de resultados)
        try:
            bts = [t.strip() for t in fr.locator("button:visible, a:visible").all_inner_texts() if t.strip()]
            print("\nbotones en resultados:", [tapar(x) for x in bts][:30])
            for rx in (r"descargar\s*(todo|masiv|xml|zip)", r"exportar", r"descargar"):
                bt = fr.locator("button:visible, a:visible", has_text=re.compile(rx, re.I))
                if bt.count():
                    bajado2 = {}
                    pag.on("download", lambda d: bajado2.setdefault("dl", d))
                    bt.first.click(timeout=5000)
                    G.esperar(pag, 8000)
                    G.cerrar_avisos(fr, pag)
                    if "dl" in bajado2:
                        bb = open(bajado2["dl"].path(), "rb").read()
                        print(f"   ✅ «{rx}» bajó {len(bb)} bytes · empieza {bb[:2]!r} · nombre {tapar(bajado2['dl'].suggested_filename)}")
                    else:
                        print(f"   «{rx}»: sin descarga · texto: {texto_visible(fr, 400)}")
                    break
        except Exception as e:
            print("descarga del bloque:", type(e).__name__)

        # 4) Lo grabado y los nombres del código de la página
        print("\n================ Llamadas internas grabadas (sin datos)")
        vistos = set()
        for met, u, est, tipo, hdr, cuerpo, claves in LLAMADAS:
            k = (met, ruta(u), est)
            if k in vistos:
                continue
            vistos.add(k)
            auth = "Authorization" if any(x.lower() == "authorization" for x in hdr) else "-"
            cuerpo_k = ""
            if cuerpo:
                try:
                    cuerpo_k = " · cuerpo {" + ", ".join(f"{a}={tapar(v) if not isinstance(v, (dict, list)) else '…'}" for a, v in json.loads(cuerpo).items())[:400] + "}"
                except Exception:
                    cuerpo_k = " · cuerpo " + tapar(cuerpo[:200])
            print(f"   {met} {ruta(u)} → {est} {tipo} · permiso: {auth}{cuerpo_k} {tapar(claves)[:400]}")
        print("\n================ Nombres de servicios en el código de la página")
        for r_ in nombres_de_servicios()[:150]:
            print("   ", tapar(r_))
        print("\n================ Dónde arma la página las direcciones de guías (trozos del código)")
        for x in contexto_servicios()[:60]:
            print("   …", tapar(x)[:420])
        permiso_de_la_pagina()
        tk_pag = next((v[7:] for _, _, _, _, hdr, _, _ in LLAMADAS for kk, v in hdr.items() if kk.lower() == "authorization" and v.startswith("Bearer ")), "")
        if tk_pag:
            descarga_directa(tk_pag)
        repetir_directo(LLAMADAS)
        con_permiso_api(LLAMADAS)
        nav.close()


if __name__ == "__main__":
    main()
