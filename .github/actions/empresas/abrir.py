"""Abre empresas.cifrado → empresas.json (solo en la máquina de GitHub). Ver action.yml.

empresas.cifrado  = «v2:<clave de un solo uso cerrada con la llave pública>:<lista cerrada con esa clave>»
empresas.llave.N  = la llave privada, cerrada con sha256('kf-empresas-v1|' + clave privada N de GitHub)
"""
import hashlib, json, os, subprocess, sys, tempfile

RAIZ = os.environ.get("GITHUB_WORKSPACE") or "."
DESTINO = os.path.join(RAIZ, "empresas.json")


def _openssl(args, entrada=None, env=None):
    r = subprocess.run(["openssl"] + args, input=entrada, capture_output=True, env=dict(os.environ, **(env or {})))
    return r.stdout if r.returncode == 0 else None


def llave_privada(secreto, i):
    ruta = os.path.join(RAIZ, f"empresas.llave.{i}")
    if not secreto or not os.path.exists(ruta):
        return None
    k = hashlib.sha256(("kf-empresas-v1|" + secreto).encode()).hexdigest()
    pem = _openssl(["enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "100000", "-a", "-A", "-pass", "env:KF_LL",
                    "-in", ruta], env={"KF_LL": k})
    return pem if pem and b"PRIVATE KEY" in pem else None


def abrir(pem):
    partes = open(os.path.join(RAIZ, "empresas.cifrado")).read().strip().split(":")
    if len(partes) != 3 or partes[0] != "v2":
        return None
    import base64
    with tempfile.NamedTemporaryFile("wb", delete=False) as f:
        f.write(pem)
        ruta_pem = f.name
    try:
        os.chmod(ruta_pem, 0o600)
        clave = _openssl(["pkeyutl", "-decrypt", "-inkey", ruta_pem, "-pkeyopt", "rsa_padding_mode:oaep"],
                         entrada=base64.b64decode(partes[1]))
    finally:
        os.remove(ruta_pem)
    if not clave:
        return None
    datos = _openssl(["enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "100000", "-a", "-A", "-pass", "env:KF_LL"],
                     entrada=partes[2].encode(), env={"KF_LL": clave.decode()})
    try:
        json.loads(datos.decode("utf-8"))
        return datos
    except Exception:  # noqa: BLE001
        return None


def escribir_js():
    """Con JS_DESTINO: deja la lista también como archivo de Apps Script (se instala en la hoja, que es privada)."""
    ruta = os.environ.get("JS_DESTINO", "").strip()
    if not ruta:
        return
    lista = json.load(open(DESTINO, encoding="utf-8"))
    ruta = ruta if os.path.isabs(ruta) else os.path.join(RAIZ, ruta)
    with open(ruta, "w", encoding="utf-8") as f:
        f.write("// Generado al instalar (lista de empresas del grupo). NO se guarda en el repositorio.\n"
                "var EMPRESAS_PRIVADAS_ = " + json.dumps(lista, ensure_ascii=False) + ";\n")
    print("Lista de empresas lista para la hoja.")


if os.path.exists(DESTINO):
    print("Lista de empresas: ya está en claro en esta máquina.")
    escribir_js()
    sys.exit(0)
if not os.path.exists(os.path.join(RAIZ, "empresas.cifrado")):
    print("::error::Falta empresas.cifrado en el repositorio.")
    sys.exit(1)
datos, cual = None, 0
for i in (1, 2):
    pem = llave_privada(os.environ.get(f"LL{i}", ""), i)
    datos = abrir(pem) if pem else None
    if datos:
        cual = i
        break
if not datos:
    print("::error::No se pudo abrir la lista de empresas (empresas.cifrado). Revise las claves CLASPRC_JSON / "
          "SUNAT_CLAVES o corra «🔐 Cifrar lista de empresas» → llaves.")
    sys.exit(1)
open(DESTINO, "wb").write(datos)
n = len(json.loads(datos).get("empresas", []))
print(f"Lista de empresas abierta con la clave {cual}: {n} empresa(s).")
escribir_js()
if cual == 2 and os.environ.get("LL1"):
    print("::warning::La clave 1 ya no abre la lista: corra «🔐 Cifrar lista de empresas» → llaves para renovarla.")
