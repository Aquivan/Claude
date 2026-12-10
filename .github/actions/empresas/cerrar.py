"""Cierra empresas.json → empresas.cifrado con la llave pública (empresas.llave.pub). No necesita claves.

Uso:  python3 .github/actions/empresas/cerrar.py [lista.json]   (por defecto empresas.json de la raíz)
"""
import base64, json, os, secrets, subprocess, sys

RAIZ = os.environ.get("GITHUB_WORKSPACE") or os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
origen = sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAIZ, "empresas.json")
datos = open(origen, "rb").read()
json.loads(datos.decode("utf-8"))  # que sea una lista válida
clave = secrets.token_hex(32)


def openssl(args, entrada, env=None):
    return subprocess.run(["openssl"] + args, input=entrada, capture_output=True, check=True,
                          env=dict(os.environ, **(env or {}))).stdout


k = openssl(["pkeyutl", "-encrypt", "-pubin", "-inkey", os.path.join(RAIZ, "empresas.llave.pub"),
             "-pkeyopt", "rsa_padding_mode:oaep"], clave.encode())
d = openssl(["enc", "-aes-256-cbc", "-pbkdf2", "-iter", "100000", "-a", "-A", "-salt", "-pass", "env:KF_LL"], datos,
            env={"KF_LL": clave})
open(os.path.join(RAIZ, "empresas.cifrado"), "w").write("v2:" + base64.b64encode(k).decode() + ":" + d.decode() + "\n")
print(f"empresas.cifrado actualizado ({len(json.loads(datos).get('empresas', []))} empresa(s)).")
