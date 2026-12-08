"""
sondeo_api.py — Proyecto "Notificaciones · Grupo" (solo LECTURA, solo para probar).
¿El Buzón Electrónico se puede consultar por una vía directa (API con permiso/token, como el SIRE o los XML)?
  1. Entra a SOL y busca en la página del Buzón (y su JavaScript) qué direcciones de SUNAT usa.
  2. Pide permisos (tokens) de SUNAT con varios nombres (scopes).
  3. Prueba direcciones posibles con nombres distintos (buzon, notificaciones, mensajes, casilla…) con cada permiso.
Solo pide LISTAS (nunca abre una notificación: no marca nada como leído). Imprime solo códigos de respuesta,
tamaños y nombres de campos: nunca claves, RUC, asuntos ni montos (el registro de GitHub es público).
"""
import json
import os
import re
import socket
import sys
import time

import urllib.parse

import requests

AQUI = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(AQUI, "..", "..", "retenciones", "scripts"))
sys.path.insert(0, os.path.join(AQUI, "..", "..", "comprobantes_pro", "scripts"))
from descargar_cre import Sol, MENU, UA  # noqa: E402

e = os.environ
RUC, USU, CLAVE = e["SUNAT_RUC"], e["SUNAT_USUARIO"], e["SUNAT_CLAVE"]
CID, CSEC = e.get("SIRE_CLIENT_ID", ""), e.get("SIRE_CLIENT_SECRET", "")
SEG = "https://api-seguridad.sunat.gob.pe/v1"
SUNAT = re.compile(r"""https?://[a-z0-9.-]*sunat\.gob\.pe[^"'\s<>)\\]*""", re.I)
RUTA_API = re.compile(r"""["'`](/v\d+/[A-Za-z0-9/_{}.-]{3,120})["'`]""")


def limpio(x):
    """Quita RUC, usuario y cualquier token de lo que se imprime."""
    x = str(x).replace(RUC, "{ruc}")
    if USU:
        x = x.replace(USU, "{usuario}")
    return re.sub(r"(token|access_token|code|ticket)=[^&\s\"']+", r"\1=…", x)


def forma(t):
    """Nombres de campos de un JSON (sin valores)."""
    try:
        d = json.loads(t)
    except Exception:
        return "no es JSON: " + re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t[:400]))[:120]
    if isinstance(d, list):
        return f"lista de {len(d)}" + (f" · campos {sorted(d[0].keys())[:25]}" if d and isinstance(d[0], dict) else "")
    if isinstance(d, dict):
        return "campos " + str(sorted(d.keys())[:25])
    return type(d).__name__


# ------------------------------------------------------------------ 1. lo que usa la página del Buzón
print("=" * 70, "\n1) DIRECCIONES QUE USA LA PÁGINA DEL BUZÓN\n" + "=" * 70)
sol = Sol()
sol.login(RUC, USU, CLAVE)
print("Entró a SOL.")
vistos, rutas = set(), set()
sol.pedir(MENU, {"action": "prevApp"})
loc = sol.ubicacion(f"{MENU}?action=buzon&s=ww1")
print("El menú del Buzón redirige a:", limpio(loc.split("?")[0]) or "(sin redirección)", "· trae token:", "sí" if "token=" in (loc or "") else "no")
tok_buzon = ""
m = re.search(r"token=([^&]+)", loc or "")
if m:
    tok_buzon = urllib.parse.unquote(m.group(1))
sol.pedir(MENU, {"action": "prevApp"})
st, master = sol.pedir(f"{MENU}?action=buzon&s=ww1")
print("Página del Buzón:", st, limpio(sol.ultima_url.split("?")[0]), len(master), "caracteres")
paginas = [("página", master)]
for s in sorted(set(re.findall(r'<script[^>]+src="([^"]+)"', master))):
    if re.search(r"jquery|bootstrap|moment|respond|html5shiv|monitor|select2|datatable", s, re.I):
        continue
    base = sol.ultima_url.split("?")[0].rsplit("/", 1)[0]
    url = s if s.startswith("http") else ("https://ww1.sunat.gob.pe" + s if s.startswith("/") else base + "/" + s)
    try:
        st2, js = sol.pedir(url, intentos=1)
        paginas.append((url.split("?")[0].rsplit("/", 1)[-1], js))
    except Exception as x:
        print("  no se pudo leer", url.split("?")[0].rsplit("/", 1)[-1], str(x)[:60])
for nombre, t in paginas:
    for u in SUNAT.findall(t):
        vistos.add(limpio(u.split("?")[0]))
    for r in RUTA_API.findall(t):
        rutas.add(limpio(r))
print("Direcciones de SUNAT en la página y su JavaScript:")
for u in sorted(vistos):
    print("  ", u)
print("Rutas tipo API (/v1/…):", sorted(rutas) or "ninguna")
print("¿Menciona algún servidor api-…?:", sorted({u for u in vistos if "//api" in u}) or "no")

# ------------------------------------------------------------------ 2. permisos (tokens)
print("\n" + "=" * 70, "\n2) PERMISOS (TOKENS) CON DISTINTOS NOMBRES\n" + "=" * 70)
s = requests.Session()
s.headers["User-Agent"] = UA
tokens = {}
if tok_buzon:
    tokens["menú del Buzón"] = tok_buzon
try:
    t = sol.token_api()
    if t:
        tokens["menú Consulta de comprobantes"] = t
    print("Token del menú «Consulta de comprobantes»:", "sí" if t else "no")
except Exception as x:
    print("Token del menú «Consulta de comprobantes»: error", str(x)[:80])
SCOPES = [
    "https://api-sire.sunat.gob.pe",
    "https://api-cpe.sunat.gob.pe",
    "https://api.sunat.gob.pe",
    "https://api.sunat.gob.pe/v1/contribuyente/buzon",
    "https://api.sunat.gob.pe/v1/contribuyente/notificaciones",
    "https://api-buzon.sunat.gob.pe",
    "https://api-notificaciones.sunat.gob.pe",
    "https://api-sol.sunat.gob.pe",
]
if CID and CSEC:
    for sc in SCOPES:
        try:
            r = s.post(f"{SEG}/clientessol/{CID}/oauth2/token/", timeout=40, data={
                "grant_type": "password", "scope": sc, "client_id": CID, "client_secret": CSEC,
                "username": RUC + USU, "password": CLAVE})
            ok = r.status_code == 200 and "access_token" in r.text
            print(f"  scope {sc:58} → HTTP {r.status_code} {'✅ dio permiso' if ok else '— ' + limpio(forma(r.text))[:90]}")
            if ok:
                tokens["scope " + sc.replace("https://", "")] = r.json()["access_token"]
        except Exception as x:
            print(f"  scope {sc} → error de red {type(x).__name__}")
        time.sleep(0.5)
else:
    print("  (esta empresa no tiene client_id/client_secret del SIRE: solo se prueban los tokens del menú)")

# ------------------------------------------------------------------ 3. ¿qué servidores existen?
print("\n" + "=" * 70, "\n3) SERVIDORES api-… QUE EXISTEN\n" + "=" * 70)
HOSTS = ["api", "api-sire", "api-cpe", "api-buzon", "api-notificaciones", "api-notificacion", "api-sol", "api-casilla",
         "api-movil", "api-app", "api-contribuyente", "api-mensajeria", "api-visor", "api-ventanilla", "api-tramites", "api-menu"]
hosts = []
for h in HOSTS:
    try:
        socket.gethostbyname(f"{h}.sunat.gob.pe")
        hosts.append(f"https://{h}.sunat.gob.pe")
        print(f"  {h}.sunat.gob.pe ✅ existe")
    except Exception:
        print(f"  {h}.sunat.gob.pe — no existe")
for u in vistos:   # los que aparezcan en la página también
    m = re.match(r"(https://api[a-z0-9-]*\.sunat\.gob\.pe)", u)
    if m and m.group(1) not in hosts:
        hosts.append(m.group(1))

# ------------------------------------------------------------------ 4. direcciones posibles con cada permiso
print("\n" + "=" * 70, "\n4) DIRECCIONES POSIBLES (solo listas, nunca abre una notificación)\n" + "=" * 70)
RUTAS = [
    "/v1/contribuyente/buzon", "/v1/contribuyente/buzon/mensajes", "/v1/contribuyente/buzon/notificaciones",
    "/v1/contribuyente/buzonelectronico", "/v1/contribuyente/buzonelectronico/mensajes",
    "/v1/contribuyente/notificaciones", "/v1/contribuyente/notificaciones/mensajes", "/v1/contribuyente/mensajes",
    "/v1/contribuyente/casilla/mensajes", "/v1/contribuyente/visornoti/mensajes", "/v1/contribuyente/itvisornoti/mensajes",
    "/v1/contribuyente/contribuyentes/{ruc}/notificaciones", "/v1/contribuyente/contribuyentes/{ruc}/buzon",
    "/v1/contribuyente/contribuyentes/{ruc}/mensajes", "/v1/contribuyente/buzon/v1/mensajes",
] + sorted(r for r in rutas if re.search(r"buzon|noti|mensaj|casilla|visor", r, re.I))
interesantes = []
for host in hosts:
    print(f"\n# {host.replace('https://', '')}")
    for ruta in RUTAS:
        url = host + ruta.replace("{ruc}", RUC)
        linea = []
        for nombre, tk in list(tokens.items()) + [("sin permiso", "")]:
            try:
                h = {"Accept": "application/json"}
                if tk:
                    h["Authorization"] = "Bearer " + tk
                r = s.get(url, headers=h, timeout=20, allow_redirects=False)
                linea.append(f"{nombre[:22]}={r.status_code}")
                if r.status_code not in (401, 403, 404, 405) and r.status_code < 500:
                    interesantes.append((limpio(host + ruta), nombre, r.status_code, limpio(forma(r.text))))
            except Exception as x:
                linea.append(f"{nombre[:22]}=red")
            time.sleep(0.2)
        print(f"  {ruta:58} " + " · ".join(linea))

print("\n" + "=" * 70, "\nRESUMEN\n" + "=" * 70)
print("Permisos obtenidos:", list(tokens.keys()) or "ninguno")
if interesantes:
    print("Respuestas que NO son «no existe / sin permiso» (para revisar):")
    for x in interesantes:
        print("  ", x)
else:
    print("Ninguna dirección probada respondió con datos: no apareció una vía directa del Buzón con estos nombres.")
