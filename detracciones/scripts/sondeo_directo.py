"""
sondeo_directo.py — Proyecto "Detracciones · Grupo" (diagnóstico de SOLO LECTURA).
¿La "Plataforma Única" de SUNAT (donde viven detracciones y declaraciones) deja pedir su JSON DIRECTO,
con la sesión SOL, sin abrir un Chrome? Si sí, detracciones y declaraciones se volverían mucho más rápidas.
Esta prueba: entra con la Clave SOL (sesión normal, sin navegador), intenta abrir la opción de la plataforma
y descubrir CÓMO se autentica (token) y a qué host llama; luego prueba el endpoint de consulta.
NO imprime claves, ni montos, ni RUC de terceros: solo pasos, códigos HTTP, el mecanismo de token y CUÁNTOS
registros, con las cifras tapadas. Solo lee.
"""
import functools
import json
import os
import re
import sys

print = functools.partial(print, flush=True)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "retenciones", "scripts"))
from descargar_cre import Sol  # noqa: E402

RUC = os.environ["SUNAT_RUC"]
EMENU = "https://e-menu.sunat.gob.pe/cl-ti-itmenu2/MenuInternetPlataforma.htm?pestana=*&agrupacion=*"
OPCION = "55.2.1.1.4"   # Consulta de Pago de Detracciones


def tapar(s):
    return re.sub(r"\d", "#", str(s or ""))[:120]


def main():
    sol = Sol()
    sol.login(RUC, os.environ["SUNAT_USUARIO"], os.environ["SUNAT_CLAVE"])
    print("1) Login SOL: OK")

    # 2) Abrir la opción de la plataforma (como hace el navegador, pero con la sesión)
    st, cuerpo = sol.pedir(f"{EMENU}&exe={OPCION}")
    print(f"2) Abrir opción {OPCION}: HTTP {st} · terminó en {sol.ultima_url.split('?')[0]} · {len(cuerpo)} bytes")

    # 3) Buscar en la respuesta: host de la plataforma, token/JWT, y cómo se pasa
    hosts = sorted(set(re.findall(r"https://([a-z0-9.-]*plataforma[a-z0-9.-]*)", cuerpo, re.I)
                       + re.findall(r"https://(api[a-z0-9.-]*\.sunat\.gob\.pe)", cuerpo, re.I)))
    print("   hosts de plataforma/api vistos:", hosts or "(ninguno)")
    # ¿viene un token tipo JWT en la página o la URL?
    jwt = re.search(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}", cuerpo + " " + sol.ultima_url)
    print("   ¿token JWT en la página/URL?:", "SÍ (se detecta)" if jwt else "no directamente")
    # pistas de cómo pide el token / lo guarda
    for pista in ["Authorization", "Bearer", "access_token", "getToken", "sessionStorage", "localStorage", "ssoToken", "idToken", "/token", "oauth"]:
        n = len(re.findall(re.escape(pista), cuerpo))
        if n:
            print(f"   pista '{pista}': aparece {n} vez/veces")
    # scripts de la SPA (ahí suele estar el host del API y el token)
    scripts = sorted(set(re.findall(r'<script[^>]+src="([^"]+)"', cuerpo)))[:12]
    print("   scripts de la página:", [s.split("?")[0] for s in scripts] or "(ninguno)")

    # 4) Si se ve un host de plataforma, probar el endpoint de consulta DIRECTO (GET de tanteo, sin datos sensibles)
    base = next((h for h in hosts if "plataforma" in h), hosts[0] if hosts else "")
    if base:
        for ruta in [f"https://{base}/detracciones/t/consultar", f"https://{base}/t/detracciones/consultar"]:
            try:
                st, t = sol.pedir(ruta, intentos=1)
                print(f"4) {ruta.replace(base, '<plataforma>')}: HTTP {st} · {tapar(re.sub(chr(60) + '[^>]+' + chr(62), ' ', t)[:120])}")
            except Exception as e:
                print(f"4) {ruta.replace(base, '<plataforma>')}: {type(e).__name__}")
    else:
        print("4) No se vio el host de la plataforma en la respuesta: probablemente la SPA se arma por JavaScript (hace falta leer su script).")

    print("\nFin. (Si no hubo token/host directo, la plataforma exige el navegador; si sí, se puede acelerar.)")


if __name__ == "__main__":
    main()
