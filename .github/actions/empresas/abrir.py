"""Abre empresas.cifrado.{1,2} → empresas.json (solo en la máquina de GitHub). Ver action.yml."""
import hashlib, json, os, subprocess, sys

RAIZ = os.environ.get("GITHUB_WORKSPACE") or "."
DESTINO = os.path.join(RAIZ, "empresas.json")


def llave(secreto):
    return hashlib.sha256(("kf-empresas-v1|" + secreto).encode()).hexdigest()


def abrir(archivo, secreto):
    if not secreto or not os.path.exists(archivo):
        return None
    r = subprocess.run(["openssl", "enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "100000", "-a", "-A",
                        "-pass", "env:KF_LL", "-in", archivo], env=dict(os.environ, KF_LL=llave(secreto)),
                       capture_output=True)
    if r.returncode != 0:
        return None
    try:
        json.loads(r.stdout.decode("utf-8"))
        return r.stdout
    except Exception:  # noqa: BLE001
        return None


if os.path.exists(DESTINO):
    print("Lista de empresas: ya está en claro en esta máquina.")
    sys.exit(0)
datos, cual = None, 0
for i, sec in ((1, os.environ.get("LL1", "")), (2, os.environ.get("LL2", ""))):
    datos = abrir(os.path.join(RAIZ, f"empresas.cifrado.{i}"), sec)
    if datos:
        cual = i
        break
if not datos:
    print("::error::No se pudo abrir la lista de empresas (empresas.cifrado). Corra «🔐 Cifrar lista de empresas».")
    sys.exit(1)
open(DESTINO, "wb").write(datos)
n = len(json.loads(datos).get("empresas", []))
print(f"Lista de empresas abierta con la llave {cual}: {n} empresa(s).")
if cual == 2:
    print("::warning::La llave 1 ya no abre la lista: corra «🔐 Cifrar lista de empresas» para renovarla.")
