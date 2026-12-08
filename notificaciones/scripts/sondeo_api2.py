"""
sondeo_api2.py — Proyecto "Notificaciones · Grupo" (solo LECTURA, solo para probar). Versión AMPLIADA de sondeo_api.py.
  1. Lee los menús de SOL (el clásico y la plataforma nueva) y su JavaScript: qué servidores api-… y rutas /v1/… usa
     SUNAT de verdad, y qué opciones del menú hablan de buzón / notificaciones.
  2. Prueba muchos más nombres de servidor (solo pregunta si existen).
  3. Arma rutas con el MISMO estilo que las vías directas que ya funcionan (migeigv, controlcpe, consultacpe, gem, gre)
     y con el nombre interno del Buzón (itvisornoti), y las prueba con el permiso de cada servidor.
     Compara con la respuesta de una ruta inventada: lo que responda DISTINTO se marca para revisar.
Solo pide con GET (nunca abre una notificación ni cambia nada). Imprime solo códigos, tamaños y nombres de campos.
"""
import json
import os
import re
import socket
import sys
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

import functools

import requests

print = functools.partial(print, flush=True)   # que el registro se vea al momento
T0 = time.time()

AQUI = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(AQUI, "..", "..", "retenciones", "scripts"))
from descargar_cre import Sol, MENU, UA  # noqa: E402

e = os.environ
RUC, USU, CLAVE = e["SUNAT_RUC"], e["SUNAT_USUARIO"], e["SUNAT_CLAVE"]
CID, CSEC = e.get("SIRE_CLIENT_ID", ""), e.get("SIRE_CLIENT_SECRET", "")
SEG = "https://api-seguridad.sunat.gob.pe/v1"
MENU2 = "https://e-menu.sunat.gob.pe/cl-ti-itmenu2/MenuInternetPlataforma.htm"
URL_SUNAT = re.compile(r"""https?://[a-z0-9.-]*sunat\.gob\.pe[^"'\s<>)\\]*""", re.I)
RUTA_API = re.compile(r"""["'`](/v\d+/[A-Za-z0-9/_{}.-]{3,120})["'`]""")


def limpio(x):
    x = str(x).replace(RUC, "{ruc}")
    if USU:
        x = x.replace(USU, "{usuario}")
    return re.sub(r"(token|access_token|code|ticket|state)=[^&\s\"']+", r"\1=…", x)


def forma(t):
    try:
        d = json.loads(t)
    except Exception:
        return "no JSON: " + re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t[:300]))[:100]
    if isinstance(d, list):
        return f"lista de {len(d)}" + (f" · campos {sorted(d[0].keys())[:20]}" if d and isinstance(d[0], dict) else "")
    if isinstance(d, dict):
        return "campos " + str(sorted(d.keys())[:20])
    return type(d).__name__


def titulo(t):
    print("\n" + "=" * 78 + "\n" + t + "\n" + "=" * 78)


# ------------------------------------------------------------------ 1. nombres que SUNAT usa de verdad
titulo("1) NOMBRES QUE SUNAT USA DE VERDAD (menús de SOL y su JavaScript)")
sol = Sol()
sol.login(RUC, USU, CLAVE)
print("Entró a SOL.")
servidores, rutas, opciones = set(), set(), set()


def leer(url, nombre):
    try:
        st, t = sol.pedir(url, intentos=1)
    except Exception as x:
        print(f"  {nombre}: no se pudo leer ({str(x)[:60]})")
        return ""
    base = sol.ultima_url.split("?")[0]
    print(f"  {nombre}: HTTP {st} · {len(t)} caracteres · terminó en {limpio(base)}")
    textos = [t]
    for s in sorted(set(re.findall(r'<script[^>]+src="([^"]+)"', t)))[:12]:
        if re.search(r"jquery|bootstrap|moment|respond|html5shiv|select2|datatable|polyfill", s, re.I):
            continue
        u = urllib.parse.urljoin(base, s)
        try:
            _, js = sol.pedir(u, intentos=1)
            textos.append(js)
        except Exception:
            pass
    for x in textos:
        for u in URL_SUNAT.findall(x):
            u = limpio(u.split("?")[0])
            m = re.match(r"https?://([a-z0-9.-]+)", u)
            if m and m.group(1).startswith("api"):
                servidores.add(m.group(1))
            if re.search(r"api|/v\d/", u):
                rutas.add(u)
        for r in RUTA_API.findall(x):
            rutas.add(limpio(r))
        # opciones del menú que hablan de buzón / notificaciones (solo el título y el código de opción)
        for m in re.finditer(r"""([^"'<>]{0,80}(?:[Bb]uz[oó]n|[Nn]otificaci)[^"'<>]{0,80})""", x):
            frag = re.sub(r"\s+", " ", m.group(1)).strip()
            if 6 < len(frag) < 160:
                opciones.add(limpio(frag))
    return t


sol.pedir(MENU, {"action": "prevApp"})
leer(MENU, "Menú SOL clásico")
leer(MENU2, "Menú SOL plataforma nueva")
sol.pedir(MENU, {"action": "prevApp"})
leer(f"{MENU}?action=buzon&s=ww1", "Página del Buzón")
print("\nServidores api-… que aparecen:", sorted(servidores) or "ninguno")
print("Rutas de vías directas que aparecen:")
for r in sorted(rutas)[:80]:
    print("  ", r)
print("Textos del menú con «buzón» o «notificación» (para ver si hay una versión nueva del Buzón):")
for o in sorted(opciones)[:40]:
    print("  ", o[:150])

# ------------------------------------------------------------------ 2. permisos
titulo("2) PERMISOS")
s = requests.Session()
s.headers["User-Agent"] = UA
s.mount("https://", requests.adapters.HTTPAdapter(pool_connections=20, pool_maxsize=20))
tk = {}


def token(scope):
    r = s.post(f"{SEG}/clientessol/{CID}/oauth2/token/", timeout=40, data={
        "grant_type": "password", "scope": scope, "client_id": CID, "client_secret": CSEC, "username": RUC + USU, "password": CLAVE})
    return r.json().get("access_token", "") if r.status_code == 200 else ""


if CID and CSEC:
    for h, sc in (("api.sunat.gob.pe", "https://api.sunat.gob.pe"), ("api-sire.sunat.gob.pe", "https://api-sire.sunat.gob.pe"),
                  ("api-cpe.sunat.gob.pe", "https://api-cpe.sunat.gob.pe")):
        try:
            tk[h] = token(sc)
        except Exception:
            tk[h] = ""
        print(f"  permiso para {h}: {'sí' if tk[h] else 'no'}")
try:
    t = sol.token_api()
    if t:
        tk["menú"] = t
    print("  permiso del menú «Consulta de comprobantes»:", "sí" if t else "no")
except Exception as x:
    print("  permiso del menú: error", str(x)[:60])

# ------------------------------------------------------------------ 3. servidores
titulo("3) SERVIDORES (solo si existen)")
NOMBRES = sorted(set(
    ["api", "api-sire", "api-cpe", "api-seguridad", "api-buzon", "api-buzonsol", "api-buzon-sol", "api-notificaciones", "api-notificacion",
     "api-noti", "api-visornoti", "api-itvisornoti", "api-visor", "api-sol", "api-menu", "api-menusol", "api-casilla", "api-movil",
     "api-mobile", "api-app", "api-apps", "api-contribuyente", "api-contribuyentes", "api-mensajeria", "api-mensajes", "api-ventanilla",
     "api-tramites", "api-tributos", "api-renta", "api-igv", "api-plame", "api-pdt", "api-declaraciones", "api-pagos", "api-deuda",
     "api-cobranza", "api-coactiva", "api-valores", "api-fiscalizacion", "api-ext", "api-extranet", "api-gw", "api-gateway", "api2",
     "apis", "apigw", "gateway", "api-internet", "api-ol", "api-cl", "api-ti", "api-at", "api-sunat", "api-personas", "api-empresas",
     "api-plataforma", "api-plataformaunica", "api-e", "api-emenu", "api-orientacion", "api-consultas", "api-padron", "api-ruc",
     "api-cpe-beta", "api-sire-beta", "api-beta", "api-test", "api-qa", "buzon", "buzonsol", "notificaciones", "e-buzon", "e-notificaciones",
     "casilla", "ww3", "ww4", "e-plataformaunica", "plataformaunica", "app", "appsunat", "movil", "m"]))


def existe(n):
    try:
        socket.gethostbyname(f"{n}.sunat.gob.pe")
        return n
    except Exception:
        return None


with ThreadPoolExecutor(16) as ex:
    hay = [n for n in ex.map(existe, NOMBRES) if n]
print(f"De {len(NOMBRES)} nombres probados, existen: {hay}")
hosts = sorted({f"{n}.sunat.gob.pe" for n in hay if n.startswith("api") and n != "api-seguridad"} | {h for h in servidores if h != "api-seguridad.sunat.gob.pe"})
print("Servidores de vías directas a probar:", hosts)

# ------------------------------------------------------------------ 4. rutas con el estilo de las que ya funcionan
titulo("4) RUTAS CON EL ESTILO DE LAS VÍAS QUE YA FUNCIONAN")
MODULOS = ["buzon", "buzonsol", "buzonelectronico", "buzone", "mibuzon", "migebuzon", "gebuzon", "controlbuzon", "consultabuzon",
           "visornoti", "itvisornoti", "visor", "minoti", "noti", "notificacion", "notificaciones", "notielectronica",
           "notificacionelectronica", "minotificaciones", "consultanoti", "controlnoti", "mensajes", "mensajeria", "mimensajes",
           "casilla", "casillaelectronica", "bandeja", "comunicaciones", "alertas", "avisos", "menusol", "sol", "mi", "migecontribuyente"]
PREFIJOS = ["/v1/contribuyente", "/v1/contribuyente/contribuyentes/{ruc}", "/v1/contribuyentes/{ruc}"]
SUB = ["", "/mensajes", "/notificaciones", "/lista", "/listado", "/consulta", "/bandeja", "/listNotiMenPag"]
RUTAS = sorted({p + "/" + m + sb for p in PREFIJOS for m in MODULOS for sb in SUB}
               | {r for r in rutas if r.startswith("/v")}
               | {"/v1/contribuyente/migeigv/buzon", "/v1/contribuyente/migeigv/notificaciones", "/v1/contribuyente/controlcpe/buzon",
                  "/v1/contribuyente/consultacpe/buzon", "/v1/contribuyente/gem/buzon"})
print(f"{len(RUTAS)} rutas × {len(hosts)} servidores")
print("Ejemplos de nombres usados:", ", ".join(MODULOS))


def pedir(host, ruta, t):
    try:
        h = {"Accept": "application/json"}
        if t:
            h["Authorization"] = "Bearer " + t
        if time.time() > LIMITE:
            return -2, 0, "sin tiempo"
        r = s.get(f"https://{host}" + ruta.replace("{ruc}", RUC), headers=h, timeout=8, allow_redirects=False)
        return r.status_code, len(r.content), r.text[:3000]
    except Exception as x:
        return -1, 0, type(x).__name__


marcadas = []
for host in hosts:
    LIMITE = time.time() + 300   # como mucho 5 min por servidor
    print(f"\n… probando {host} (van {int(time.time() - T0)} s)")
    t = tk.get(host) or tk.get("api.sunat.gob.pe") or tk.get("menú", "")
    # cómo responde una ruta inventada (para comparar) y una ruta que SÍ existe
    base = pedir(host, "/v1/contribuyente/zzqqinventado123", t)
    print(f"\n# {host}: ruta inventada → HTTP {base[0]} ({base[1]} bytes) · {limpio(forma(base[2]))[:80]}")
    for ok in ("/v1/contribuyente/migeigv/libros", "/v1/contribuyente/controlcpe", "/v1/contribuyente/consultacpe/comprobantes",
               "/v1/contribuyente/gem/comprobantes", "/v1/contribuyente/contribuyentes"):
        r = pedir(host, ok, t)
        print(f"   ruta conocida {ok:45} → HTTP {r[0]} ({r[1]} bytes)")
    with ThreadPoolExecutor(10) as ex:
        res = list(ex.map(lambda ru: (ru, pedir(host, ru, t)), RUTAS))
    cuenta = {}
    for ru, (st, n, txt) in res:
        cuenta[st] = cuenta.get(st, 0) + 1
        if st != base[0] or (st == base[0] and abs(n - base[1]) > 40 and st not in (404,)):
            marcadas.append((host, limpio(ru), st, n, limpio(forma(txt))[:120]))
    print(f"   respuestas: {cuenta}")
    time.sleep(1)

titulo("RESUMEN")
print("Permisos obtenidos:", [k for k, v in tk.items() if v])
if marcadas:
    print(f"{len(marcadas)} rutas respondieron DISTINTO a una ruta inventada (para revisar):")
    for m in marcadas[:120]:
        print("  ", m)
else:
    print("Todas las rutas respondieron igual que una ruta inventada: no hay una vía directa del Buzón con estos nombres.")
