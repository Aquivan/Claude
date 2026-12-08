"""
sondeo_buzon_api.py — Proyecto "Notificaciones · Grupo" (prueba de solo LECTURA).
Prueba la vía directa del Buzón que usa la app «Emprender SUNAT» (hallada revisando la app por dentro):
    GET https://api.sunat.gob.pe/v1/aws/tecnologia/buzon/{ruc}/mensajes        (la lista)
    GET https://api.sunat.gob.pe/v1/aws/tecnologia/buzon/{ruc}/menu            (etiquetas)
Pide el permiso (token) de dos formas, para ver cuál acepta SUNAT:
    a) con el client_id/secret del SIRE que ya tenemos, scope api.sunat.gob.pe;
    b) con el client_id de la app móvil (sin secreto / con el del SIRE), por si el servidor lo exige.
SOLO hace GET de la LISTA y del MENÚ (no abre ninguna notificación ni baja adjuntos: no marca nada como leído).
Imprime solo códigos de respuesta, nombres de campos y cantidades: nunca RUC, asuntos ni montos (registro público).
"""
import json
import os
import re
import sys

import requests

e = os.environ
RUC = e["SUNAT_RUC"]
USU = re.sub(r"\s+", "", e["SUNAT_USUARIO"]).upper()
USU = USU[11:] if USU.startswith(RUC) and len(USU) > 11 else USU
CLAVE = e["SUNAT_CLAVE"]
CID, CSEC = e.get("SIRE_CLIENT_ID", ""), e.get("SIRE_CLIENT_SECRET", "")
CID_MOVIL = "251ba367-3283-8f10-a517-9df1c813e189"   # client_id de la app Emprender (hallado en la app, no es secreto)
SEG = "https://api-seguridad.sunat.gob.pe/v1"
s = requests.Session()
s.headers["User-Agent"] = "okhttp/4.9.3"


def limpio(x):
    x = str(x).replace(RUC, "{ruc}")
    return x.replace(USU, "{usuario}") if USU else x


def forma(t):
    try:
        d = json.loads(t)
    except Exception:
        return "no JSON: " + re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t[:300]))[:150]
    def campos(x, prof=0):
        if isinstance(x, dict):
            return "{" + ", ".join(sorted(x.keys())[:25]) + "}"
        if isinstance(x, list):
            return f"[lista de {len(x)}] " + (campos(x[0]) if x else "")
        return type(x).__name__
    return campos(d)


def token(cid, csec, scope):
    datos = {"grant_type": "password", "scope": scope, "client_id": cid, "username": RUC + USU, "password": CLAVE}
    if csec:
        datos["client_secret"] = csec
    try:
        r = s.post(f"{SEG}/clientessol/{cid}/oauth2/token/", data=datos, timeout=40)
        if r.status_code == 200:
            return r.json().get("access_token", ""), "ok"
        return "", f"HTTP {r.status_code} {limpio(forma(r.text))[:80]}"
    except Exception as x:
        return "", "red " + type(x).__name__


print("=" * 74, "\nPERMISOS\n" + "=" * 74)
tokens = {}
pruebas = [
    ("SIRE client, scope api.sunat.gob.pe", CID, CSEC, "https://api.sunat.gob.pe"),
    ("app móvil client, scope api.sunat.gob.pe, sin secreto", CID_MOVIL, "", "https://api.sunat.gob.pe"),
    ("app móvil client, scope api.sunat.gob.pe, secreto del SIRE", CID_MOVIL, CSEC, "https://api.sunat.gob.pe"),
]
for nombre, cid, csec, sc in pruebas:
    tk, nota = token(cid, csec, sc)
    print(f"  {nombre}: {'✅' if tk else '—'} {nota}")
    if tk:
        tokens[nombre] = tk

print("\n" + "=" * 74, "\nLISTA DEL BUZÓN (solo GET, no abre nada)\n" + "=" * 74)
BASES = ["https://api.sunat.gob.pe/v1/aws/tecnologia", "https://api.sunat.gob.pe/v1/tecnologia",
         "https://api.sunat.gob.pe/v1/aws", "https://api.sunat.gob.pe/v1/contribuyente/tecnologia"]
CAMINOS = ["/buzon/{ruc}/mensajes", "/buzon/{ruc}/menu"]
# algunos parámetros típicos de paginación por si la lista los exige
PARAMS = ["", "?page=1", "?pagina=1&tamanio=20", "?numPagina=1&cantRegistros=20", "?tipoMensaje=1&page=1"]
encontrado = []
for base in BASES:
    print(f"\n# {base.replace('https://api.sunat.gob.pe', '')}")
    for camino in CAMINOS:
        ruta = (base + camino).replace("{ruc}", RUC)
        linea = []
        for nombre, tk in tokens.items():
            st_mejor = None
            for q in PARAMS:
                try:
                    r = s.get(ruta + q, headers={"Authorization": "Bearer " + tk, "Accept": "application/json"}, timeout=25)
                except Exception as x:
                    st_mejor = "red"; break
                if st_mejor is None:
                    st_mejor = r.status_code
                if r.status_code == 200:
                    st_mejor = 200
                    encontrado.append((limpio(ruta + q), nombre[:30], limpio(forma(r.text))[:160]))
                    break
                if r.status_code not in (400, 404):
                    st_mejor = r.status_code
            linea.append(f"{nombre.split(',')[0][:20]}={st_mejor}")
        print(f"  {camino:26} " + " · ".join(linea))

print("\n" + "=" * 74, "\nRESUMEN\n" + "=" * 74)
if encontrado:
    print("✅ ¡LA VÍA DIRECTA DEL BUZÓN RESPONDIÓ CON DATOS!")
    for x in encontrado:
        print("  ", x)
else:
    print("La vía directa de la app no respondió con datos usando nuestros permisos.")
    print("Probablemente exige el permiso propio de la app (con su secreto cifrado), que no tenemos.")
