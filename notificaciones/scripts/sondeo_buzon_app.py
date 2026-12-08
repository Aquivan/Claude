"""
sondeo_buzon_app.py — Proyecto "Notificaciones · Grupo" (prueba en vivo, SOLO LECTURA, autorizada y temporal).
¿Se puede leer el Buzón por la vía directa de la app «Emprender SUNAT» desde el servidor? Compara con la vía actual.
  Login SOL (el mismo que ya usa el proyecto)
  Vía APP   : authen de la app -> «code» -> permiso (token) -> GET .../v1/tecnologia/buzon/{ruc}/mensajes
  Vía ACTUAL: abrir Buzón -> listNotiMenPag (lo que ya funciona hoy)
El client_id/secret de la app se LEEN del propio archivo (APK) en el momento; nunca se guardan ni se imprimen.
Imprime solo: si cada paso sirvió, códigos, si el MFA está activo, el TIEMPO de cada vía, y los nombres de los
campos y cuántos mensajes hay. NUNCA imprime la llave, el code, el token ni asuntos/datos (regla del repositorio).
"""
import logging
logging.disable(logging.CRITICAL)
import json
import os
import re
import sys
import time
import urllib.parse

import requests

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "retenciones", "scripts"))
from descargar_cre import Sol, MENU  # noqa: E402

e = os.environ
RUC = e["SUNAT_RUC"]
USU = e["SUNAT_USUARIO"]
CLAVE = e["SUNAT_CLAVE"]
APK_ID = e.get("DRIVE_APK_ID", "")
SEG = "https://api-seguridad.sunat.gob.pe"
API = "https://api.sunat.gob.pe"
VISOR = "https://ww1.sunat.gob.pe/ol-ti-itvisornoti/visor"


def limpio(x):
    x = str(x).replace(RUC, "{ruc}")
    u = re.sub(r"\s+", "", USU)
    return x.replace(u, "{usuario}") if u else x


def campos_de(t):
    try:
        d = json.loads(t)
    except Exception:
        return "no JSON: " + re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t[:250]))[:140]
    def c(x):
        if isinstance(x, dict):
            return "{" + ", ".join(sorted(x.keys())[:30]) + "}"
        if isinstance(x, list):
            return f"[lista de {len(x)}] " + (c(x[0]) if x else "")
        return type(x).__name__
    return c(d)


# -------------------------------------------------- 0) client_id / secret desde el APK (NO se imprimen)
def bajar_apk(fid):
    s = requests.Session()
    r = s.get(f"https://drive.google.com/uc?export=download&id={fid}", timeout=120)
    m = re.search(r"[0-9a-f]{8}-[0-9a-f-]{20,}", r.text)
    url = f"https://drive.usercontent.google.com/download?id={fid}&export=download&confirm=t" + (f"&uuid={m.group(0)}" if m else "")
    r = s.get(url, timeout=300)
    p = "/tmp/app.apk"
    open(p, "wb").write(r.content)
    return p if r.content[:2] == b"PK" else None


print("=" * 74, "\n0) LEER client_id/secret DEL ARCHIVO (no se muestran)\n" + "=" * 74, flush=True)
try:
    from androguard.core.apk import APK
    ruta = bajar_apk(APK_ID) if APK_ID else None
    if not ruta:
        print("No se pudo bajar el APK del Drive (¿sigue público?). Fin."); sys.exit(0)
    a = APK(ruta)
    rec = a.get_android_resources()
    pkg = a.get_package()
    CID = rec.get_string(pkg, "client_id_sunat")[1]
    CSEC = rec.get_string(pkg, "client_secret_sunat")[1]
    print(f"Llave de la app leída del archivo: client_id (largo {len(CID)}), client_secret (largo {len(CSEC)}). OK.", flush=True)
except Exception as x:
    print("No se pudo leer el APK:", str(x)[:140]); sys.exit(0)

# -------------------------------------------------- Login SOL (el mismo probado del proyecto)
print("\n" + "=" * 74, "\nLOGIN SOL (compartido por las dos vías)\n" + "=" * 74, flush=True)
sol = Sol()
t0 = time.time()
sol.login(RUC, USU, CLAVE)
print(f"Login OK ({time.time() - t0:.1f} s).", flush=True)

# ============================================================ VÍA APP (la que probamos)
print("\n" + "=" * 74, "\nVÍA APP — authen -> code -> token -> lista del buzón\n" + "=" * 74, flush=True)
tA = time.time()
code = mfa = ""
for scope in [CID, "", f"{API}/v1/contribuyente", "https://api.sunat.gob.pe"]:
    authen = (f"{SEG}/v1/clientessol/{CID}/oauth2/authen?client_id={CID}"
              f"&scope={urllib.parse.quote(scope)}&response_type=code")
    loc = sol.ubicacion(authen) or ""
    if "code=" not in loc:
        st, body = sol.pedir(authen, intentos=1)
        loc = sol.ultima_url + " " + (body[:0])  # solo la URL final
    q = urllib.parse.parse_qs(urllib.parse.urlparse(loc.split()[0] if loc else "").query)
    if "code=" in loc:
        code = q.get("code", [""])[0]; mfa = q.get("mfaActivo", [""])[0]
        print(f"  scope[{scope[:22] or 'vacío'}]: entregó «code» ✅  mfaActivo={mfa or '(no vino)'}")
        break
    else:
        print(f"  scope[{scope[:22] or 'vacío'}]: no entregó «code» (la app pide app/dispositivo o ese scope no vale)")

if not code:
    print("RESULTADO VÍA APP: ❌ el servidor NO entrega el «code» (no se puede sin la app/el celular).")
else:
    rt = requests.post(f"{SEG}/v1/clientessol/{CID}/oauth2/token/", timeout=40, data={
        "client_id": CID, "code": code, "client_secret": CSEC, "grant_type": "authorization_code"})
    tok = ""
    try: tok = rt.json().get("access_token", "") if rt.status_code == 200 else ""
    except Exception: tok = ""
    print(f"  cambio de code por permiso: HTTP {rt.status_code} · {'permiso obtenido ✅' if tok else 'sin permiso — ' + limpio(campos_de(rt.text))[:90]}")
    if tok:
        okA = False
        for base in [f"{API}/v1/tecnologia/buzon/{RUC}/mensajes", f"{API}/v1/aws/tecnologia/buzon/{RUC}/mensajes"]:
            for q in ["", "?page=1", "?pagina=1&tamanio=20"]:
                try:
                    r = requests.get(base + q, timeout=30, headers={"Authorization": "Bearer " + tok, "Accept": "application/json"})
                except Exception as x:
                    print(f"  {limpio(base)}{q}: red {type(x).__name__}"); continue
                print(f"  {limpio(base)}{q} → HTTP {r.status_code}" + (f" · {limpio(campos_de(r.text))[:160]}" if r.status_code == 200 else ""))
                if r.status_code == 200: okA = True; break
            if okA: break
        print(f"RESULTADO VÍA APP: {'✅ FUNCIONA' if okA else '❌ el permiso no abrió la lista'} · tiempo {time.time() - tA:.1f} s")

# ============================================================ VÍA ACTUAL (la que ya usamos)
print("\n" + "=" * 74, "\nVÍA ACTUAL — abrir Buzón -> listNotiMenPag (lo de hoy)\n" + "=" * 74, flush=True)
tV = time.time()
sol.pedir(MENU, {"action": "prevApp"})
st, master = sol.pedir(f"{MENU}?action=buzon&s=ww1")
tok = re.search(r'name="meta-token" content="([^"]+)"', master)
h = {"X-Requested-With": "XMLHttpRequest", "Accept": "application/json, text/javascript, */*; q=0.01", "Referer": sol.ultima_url}
if tok: h["X-CSRF-TOKEN"] = tok.group(1)
st, t = sol.pedir(f"{VISOR}/listNotiMenPag?tipoMsj=2&codCarpeta=00&codEtiqueta=&page=1&des_asunto=&codMensaje=&tipoOrden=NADA", headers=h)
try:
    d = json.loads(t)
    print(f"  lista OK → registros {d.get('records')}, campos de cada fila: {sorted((d.get('rows') or [{}])[0].keys())}")
    okV = True
except Exception:
    print(f"  HTTP {st} · {limpio(campos_de(t))[:120]}"); okV = False
print(f"RESULTADO VÍA ACTUAL: {'✅ FUNCIONA' if okV else '❌'} · tiempo {time.time() - tV:.1f} s")

print("\n" + "=" * 74, "\nRESUMEN\n" + "=" * 74)
print("Si la VÍA APP salió ✅, podríamos considerarla; si salió ❌ (lo más probable por el MFA), nos quedamos con la VÍA ACTUAL.")
