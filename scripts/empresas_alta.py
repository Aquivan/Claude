#!/usr/bin/env python3
"""
🏢 Empresas — el robot detrás de la ventanita «➕ Agregar o cambiar empresa» (empresas-alta.yml).

Un mismo dato se escribe UNA vez (en la ventanita de cualquier hoja o a mano en GitHub) y queda igual en todos lados:
  · la lista cifrada de empresas (empresas.cifrado → todas las hojas se reinstalan con ella);
  · el secreto SUNAT_CLAVES (una línea por empresa: RUC USUARIO CLAVE), que usan los robots de una sola máquina;
  · el Environment de la empresa (SUNAT_RUC, SUNAT_USUARIO, SUNAT_CLAVE, SIRE_CLIENT_ID, SIRE_CLIENT_SECRET), de respaldo
    y para el SIRE;
  · la copia de la clave SOL en las hojas que la usan (Detracciones, Notificaciones; Kontaflux si hay credencial SIRE).
En los dos sentidos: si se cambia en GitHub, la revisión de cada hora iguala la lista y el Environment (vale el cambio
más reciente) y la ventanita lo muestra.

Partes (cada una es un paso del workflow):
  principal   → lee el pedido (o revisa GitHub), prueba la clave, cambia la lista y SUNAT_CLAVES, decide qué
                Environments igualar (matriz) y deja todo CERRADO con la llave en salida/ (artefacto).
  razon       → la razón social de las empresas nuevas, del padrón de SUNAT.
  igualar     → (un trabajo por empresa, dentro de su Environment) iguala Environment ↔ SUNAT_CLAVES.
  cierre      → vuelve a cerrar la llave 2 si SUNAT_CLAVES cambió, sube la lista, reinstala las hojas, manda las
                copias de las claves y deja en la hoja central lo que GitHub tiene (tapado).
En el registro: NUNCA RUC, nombres, usuarios ni claves (solo cantidades y SÍ/NO).
"""
import base64
import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

RAIZ = os.environ.get("GITHUB_WORKSPACE") or os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REPO = os.environ.get("GITHUB_REPOSITORY", "")
RAMA = os.environ.get("RAMA", "claude/python-codes-izve18")
SALIDA = os.path.join(RAIZ, "salida")
DESPLIEGUES = ["deploy-appsscript.yml", "deploy-bancos.yml", "deploy-cobranzas.yml", "deploy-cobros.yml", "deploy-comprobantes-pro.yml",
               "deploy-detracciones.yml", "deploy-guias.yml", "deploy-honorarios.yml", "deploy-notificaciones.yml",
               "deploy-retenciones.yml", "asistente-vouchers.yml"]


# ------------------------------------------------------------------ llave y sobres (iguales a EMP_Formulario.js)

def llave():
    return hashlib.sha256(("kf-form-v1|" + os.environ.get("CLASPRC_JSON", "")).encode()).hexdigest()


def _hm(k, m):
    return hmac.new(k.encode(), m.encode(), hashlib.sha256).digest()


def _flujo(k, n, largo):
    return b"".join(_hm(k, "%s:%d" % (n, i)) for i in range((largo + 31) // 32))[:largo]


def sellar(obj, k=None):
    k = k or llave()
    obj = dict(obj, _t=int(time.time() * 1000))
    n = os.urandom(16).hex()
    p = json.dumps(obj, ensure_ascii=False).encode()
    c = bytes(a ^ b for a, b in zip(p, _flujo(k, n, len(p))))
    b64 = base64.b64encode(c).decode()
    return "%s.%s.%s" % (n, b64, _hm(k, "tag:%s:%s" % (n, b64)).hex())


def abrir(s, k=None):
    k = k or llave()
    n, b64, tag = str(s).split(".")
    if not hmac.compare_digest(_hm(k, "tag:%s:%s" % (n, b64)).hex(), tag):
        raise ValueError("firma incorrecta")
    c = base64.b64decode(b64)
    return json.loads(bytes(a ^ b for a, b in zip(c, _flujo(k, n, len(c)))).decode("utf-8"))


TAPADOS = set()


def tapar(*vals):
    for v in vals:
        if v and len(str(v)) >= 3:
            TAPADOS.add(str(v))
            print("::add-mask::%s" % v, flush=True)


# ------------------------------------------------------------------ hoja central y GitHub

def hoja(tarea, **kw):
    url, clave = os.environ.get("BK_URL"), os.environ.get("BK_CLAVE")
    if not url or not clave:
        return {}
    cuerpo = json.dumps(dict(kw, accion="tarea", clave=clave, tarea=tarea)).encode()
    for i in range(3):
        try:
            req = urllib.request.Request(url, data=cuerpo, headers={"Content-Type": "application/json"})
            return json.loads(urllib.request.urlopen(req, timeout=120).read().decode())
        except Exception as e:  # noqa: BLE001
            print("hoja central (intento %d): %s" % (i + 1, type(e).__name__))
            time.sleep(4 * (i + 1))
    return {}


PEDIDO_ID = os.environ.get("PEDIDO_ID", "")
CORRIDA = PEDIDO_ID if os.environ.get("MODO") == "recuperar" else ""   # en «recuperar» el id es una corrida, no un pedido de la hoja
if CORRIDA:
    PEDIDO_ID = ""


def paso(texto, bien=None, publico=None):
    """Un paso para la ventanita. Al registro de GitHub va «publico» (o el texto sin números largos): nunca nombres."""
    print(("✅ " if bien else "❌ " if bien is False else "· ") + re.sub(r"\d{8,}", "#", publico or texto))
    if PEDIDO_ID:
        hoja("emp_paso", id=PEDIDO_ID, texto=texto, bien=bien)


def fin(bien):
    if PEDIDO_ID:
        hoja("emp_fin", id=PEDIDO_ID, bien=bien, texto="")


def api(metodo, ruta, cuerpo=None, token=None):
    token = token or os.environ.get("EMPRESAS_TOKEN", "")
    req = urllib.request.Request("https://api.github.com" + ruta, method=metodo,
                                 data=json.dumps(cuerpo).encode() if cuerpo is not None else None,
                                 headers={"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
                                          "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            t = r.read().decode()
            return r.status, (json.loads(t) if t.strip() else {})
    except urllib.error.HTTPError as e:
        return e.code, {}


def secreto_poner(nombre, valor, env=None):
    """gh secret set (cifra el valor como pide GitHub). Con el permiso EMPRESAS_TOKEN."""
    args = ["gh", "secret", "set", nombre, "--repo", REPO] + (["--env", env] if env else [])
    r = subprocess.run(args, input=valor.encode(), capture_output=True,
                       env=dict(os.environ, GH_TOKEN=os.environ.get("EMPRESAS_TOKEN", "")))
    if r.returncode != 0:
        raise RuntimeError("GitHub no aceptó guardar el secreto (%s): %s" % (nombre, r.stderr.decode()[:160]))


def ts_secreto(nombre, env=None):
    ruta = "/repos/%s/environments/%s/secrets/%s" % (REPO, env, nombre) if env else "/repos/%s/actions/secrets/%s" % (REPO, nombre)
    c, j = api("GET", ruta)
    return j.get("updated_at", "") if c == 200 else ""


def envs_de_empresas():
    """{ruc: {ts: último cambio de usuario/clave, sire: tiene credencial SIRE}} de los Environments con nombre de RUC."""
    out, pag = {}, 1
    while True:
        c, j = api("GET", "/repos/%s/environments?per_page=100&page=%d" % (REPO, pag))
        if c != 200:
            break
        for e in j.get("environments", []):
            if re.fullmatch(r"\d{11}", e.get("name", "")):
                c2, s = api("GET", "/repos/%s/environments/%s/secrets?per_page=50" % (REPO, e["name"]))
                sec = {x["name"]: x.get("updated_at", "") for x in s.get("secrets", [])} if c2 == 200 else {}
                out[e["name"]] = {"ts": max([sec.get("SUNAT_USUARIO", ""), sec.get("SUNAT_CLAVE", "")]),
                                  "sire": "SIRE_CLIENT_ID" in sec and "SIRE_CLIENT_SECRET" in sec,
                                  "tiene": "SUNAT_CLAVE" in sec}
        if len(j.get("environments", [])) < 100:
            break
        pag += 1
    return out


# ------------------------------------------------------------------ SUNAT_CLAVES (se respeta su forma: líneas o JSON)

def claves_leer(txt):
    txt = (txt or "").strip()
    if txt.startswith("{"):
        try:
            return {str(r).strip(): (str(v.get("usuario", "")).strip(), str(v.get("clave", ""))) for r, v in json.loads(txt).items() if isinstance(v, dict)}
        except Exception:  # noqa: BLE001
            return {}
    out = {}
    for linea in txt.splitlines():
        p = linea.strip().split(None, 2)
        if len(p) == 3 and re.fullmatch(r"\d{11}", p[0]):
            out[p[0]] = (p[1], p[2].strip())
    return out


def claves_poner(txt, ruc, usuario, clave):
    txt = (txt or "").strip()
    if txt.startswith("{"):
        d = json.loads(txt)
        d[ruc] = dict(d.get(ruc) or {}, usuario=usuario, clave=clave)
        return json.dumps(d, ensure_ascii=False)
    lineas, hecho = [], False
    for linea in txt.splitlines():
        p = linea.strip().split(None, 1)
        if p and p[0] == ruc:
            if not hecho:
                lineas.append("%s %s %s" % (ruc, usuario, clave))
                hecho = True
            continue
        lineas.append(linea)
    if not hecho:
        lineas.append("%s %s %s" % (ruc, usuario, clave))
    return "\n".join(x for x in lineas if x.strip())


def ruc_valido(ruc):
    if not re.fullmatch(r"(10|15|16|17|20)\d{9}", ruc or ""):
        return False
    s = sum(int(a) * b for a, b in zip(ruc[:10], [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]))
    d = 11 - s % 11
    return int(ruc[10]) == (0 if d == 10 else 1 if d == 11 else d)


def probar_sire(ruc, usuario, clave, cid, csec):
    """True = SUNAT aceptó; False = rechazó; None = no se pudo saber (SUNAT no respondió)."""
    datos = urllib.parse.urlencode({"grant_type": "password", "scope": "https://api-sire.sunat.gob.pe", "client_id": cid,
                                    "client_secret": csec, "username": ruc + usuario, "password": clave}).encode()
    for i in range(3):
        try:
            req = urllib.request.Request("https://api-seguridad.sunat.gob.pe/v1/clientessol/%s/oauth2/token/" % cid, data=datos,
                                         method="POST", headers={"Content-Type": "application/x-www-form-urlencoded"})
            with urllib.request.urlopen(req, timeout=40) as r:
                return "access_token" in json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403):
                return False
        except Exception:  # noqa: BLE001
            pass
        time.sleep(4 * (i + 1))
    return None


# ------------------------------------------------------------------ lista de empresas (empresas.json abierto por la acción)

def lista_leer():
    return json.load(open(os.path.join(RAIZ, "empresas.json"), encoding="utf-8"))


def lista_cerrar(d):
    json.dump(d, open(os.path.join(RAIZ, "empresas.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    subprocess.run([sys.executable, os.path.join(RAIZ, ".github/actions/empresas/cerrar.py")], check=True, capture_output=True)
    os.makedirs(SALIDA, exist_ok=True)
    with open(os.path.join(RAIZ, "empresas.cifrado")) as a, open(os.path.join(SALIDA, "empresas.cifrado"), "w") as b:
        b.write(a.read())


def lista_poner(d, p, razon=""):
    """Agrega o cambia la empresa del pedido. Devuelve 'nueva' / 'cambiada' / ''."""
    emps = d.setdefault("empresas", [])
    e = next((x for x in emps if str(x.get("ruc")) == p["ruc"]), None)
    if p.get("accion") in ("baja", "alta_activa"):
        if not e:
            return ""
        nuevo = p["accion"] == "alta_activa"
        if e.get("activo", True) == nuevo:
            return ""
        e["activo"] = nuevo
        return "cambiada"
    if not e:
        base = next((x for x in emps if x.get("activo", True)), emps[0] if emps else {})
        e = {k: v for k, v in base.items() if k not in ("guias",)}
        e.update({"ruc": p["ruc"], "nombre": razon or p.get("corto") or p["ruc"], "razon_social": razon or "",
                  "corto": p.get("corto") or "", "tipo": p.get("tipo") or "ambos", "periodo": p.get("periodo") or "",
                  "periodo_hasta": "", "activo": True, "alta": time.strftime("%Y-%m-%d")})   # «alta»: las hojas con pestaña propia la suman solas
        emps.append(e)
        return "nueva"
    antes = json.dumps(e, sort_keys=True)
    if p.get("corto"):
        e["corto"] = p["corto"]
    if p.get("tipo"):
        e["tipo"] = p["tipo"]
    if p.get("periodo") is not None and "periodo" in p and p.get("periodo") != e.get("periodo") and p.get("periodo"):
        e["periodo"] = p["periodo"]
    return "cambiada" if json.dumps(e, sort_keys=True) != antes else ""


def razon_de_padron(rucs, zip_ruta):
    """{ruc: razón social} leyendo el padrón reducido de SUNAT (RUC|NOMBRE|…) fila por fila."""
    faltan, out = {r.encode() + b"|" for r in rucs}, {}
    with zipfile.ZipFile(zip_ruta) as z:
        with z.open(z.namelist()[0]) as f:
            for linea in f:
                if linea[:12] in faltan:
                    p = linea.decode("latin-1").split("|")
                    out[p[0]] = re.sub(r"\s+", " ", p[1]).strip()
                    faltan.discard(linea[:12])
                    if not faltan:
                        break
    return out


# ------------------------------------------------------------------ llave 2 de la lista (sale de SUNAT_CLAVES)

def _openssl(args, entrada=None, env=None):
    r = subprocess.run(["openssl"] + args, input=entrada, capture_output=True, env=dict(os.environ, **(env or {})))
    return r.stdout if r.returncode == 0 else None


def _pem(secreto, i):
    ruta = os.path.join(RAIZ, "empresas.llave.%d" % i)
    if not secreto or not os.path.exists(ruta):
        return None
    k = hashlib.sha256(("kf-empresas-v1|" + secreto).encode()).hexdigest()
    pem = _openssl(["enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "100000", "-a", "-A", "-pass", "env:KF_LL", "-in", ruta], env={"KF_LL": k})
    return pem if pem and b"PRIVATE KEY" in pem else None


def llave2_al_dia():
    """Si SUNAT_CLAVES cambió, la llave 2 ya no abre la lista: se vuelve a cerrar con el valor nuevo. True si cambió."""
    sc = os.environ.get("SUNAT_CLAVES", "")
    if not sc or _pem(sc, 2):
        return False
    pem = _pem(os.environ.get("CLASPRC_JSON", ""), 1)
    if not pem:
        print("::warning::No se pudo abrir la llave 1 para renovar la 2 (corra «🔐 Cifrar lista de empresas» → llaves).")
        return False
    k = hashlib.sha256(("kf-empresas-v1|" + sc).encode()).hexdigest()
    nuevo = _openssl(["enc", "-aes-256-cbc", "-pbkdf2", "-iter", "100000", "-a", "-A", "-salt", "-pass", "env:KF_LL"], entrada=pem, env={"KF_LL": k})
    if not nuevo:
        return False
    open(os.path.join(RAIZ, "empresas.llave.2"), "w").write(nuevo.decode())
    return True


# ------------------------------------------------------------------ partes

def gh_out(nombre, valor):
    with open(os.environ.get("GITHUB_OUTPUT", "/dev/null"), "a") as f:
        f.write("%s=%s\n" % (nombre, valor))


def guardar_ctx(ctx):
    os.makedirs(SALIDA, exist_ok=True)
    open(os.path.join(SALIDA, "ctx.sellado"), "w").write(sellar(ctx))


def leer_ctx():
    ruta = os.path.join(SALIDA, "ctx.sellado")
    ctx = abrir(open(ruta).read()) if os.path.exists(ruta) else {}
    for k, v in (ctx.get("urls") or {}).items():   # direcciones de las hojas (cerradas en el artefacto)
        if v and not os.environ.get(k):
            tapar(v)
            os.environ[k] = v
    return ctx


# ------------------------------------------------------------------ 🔑 claves de IA ↔ secreto IA_CLAVES (respaldo)
# Una línea por clave:  «gemini AIza…»  ·  otra IA:  «x-nombre CLAVE https://api…/v1 modelo Nombre de la IA»

def ia_leer(txt):
    out = []
    for linea in (txt or "").splitlines():
        p = linea.strip().split(None, 4)
        if len(p) < 2 or p[0].startswith("#"):
            continue
        x = {"id": p[0].lower(), "clave": p[1]}
        if len(p) >= 4:
            x.update(base=p[2], modelo="" if p[3] == "-" else p[3], nombre=p[4] if len(p) > 4 else p[0])
        out.append(x)
    return out


def ia_lineas(claves):
    out = []
    for i, e in sorted((claves or {}).items()):
        if not e.get("clave"):
            continue
        if i.startswith("x-"):
            out.append(" ".join([i, e["clave"], e.get("base", ""), e.get("modelo") or "-", e.get("nombre") or i]))
        else:
            out.append("%s %s" % (i, e["clave"]))
    return "\n".join(out)


def ia_github(modo):
    r = hoja("emp_ia_dar")
    if not r.get("ok"):
        print("🔑 Claves de IA: la hoja central aún no las tiene instaladas.")
        return
    claves = abrir(r["sobre"]).get("claves") or {}
    print("🔑 Claves de IA: la hoja central tiene %d · respaldo en GitHub: %s." % (len(claves), "SÍ" if os.environ.get("IA_CLAVES", "").strip() else "todavía no"))
    sec = os.environ.get("IA_CLAVES", "")
    tapar(*[e.get("clave") for e in claves.values()] + [x["clave"] for x in ia_leer(sec)])
    gh = ts_secreto("IA_CLAVES")
    if modo != "ia" and gh and gh != r.get("gh", ""):   # alguien cambió IA_CLAVES a mano en GitHub: se trae (vale lo más reciente)
        q = hoja("emp_ia_poner", sobre=sellar({"claves": ia_leer(sec)}), gh=gh)
        print("🔑 Claves de IA: %d cambio(s) traído(s) de GitHub." % int(q.get("n") or 0))
        return
    texto = ia_lineas(claves)
    if not claves and not sec.strip():
        return
    if texto.strip() != sec.strip():
        secreto_poner("IA_CLAVES", texto or "# sin claves")
        gh = ts_secreto("IA_CLAVES")
        print("🔑 Claves de IA: respaldo en GitHub al día (%d clave(s))." % len(claves))
    if gh:
        hoja("emp_ia_visto", gh=gh)


def principal():
    modo = os.environ.get("MODO", "revisar")
    ctx = {"modo": modo, "pedido": None, "igualar": [], "lista": "", "nuevas": [], "copias": False, "hist": {}, "token": False,
           "urls": {k: os.environ.get(k, "") for k in ("BK_URL", "BK_CLAVE", "DET_URL", "NOT_URL", "CP_URL")}}
    tok = bool(os.environ.get("EMPRESAS_TOKEN"))
    if tok:
        c, _ = api("GET", "/repos/%s/actions/secrets/SUNAT_CLAVES" % REPO)
        tok = c == 200
    ctx["token"] = tok
    hoja("emp_info", token=tok)
    if not tok:
        paso("Falta el permiso de GitHub para guardar claves (secreto EMPRESAS_TOKEN, con «Secrets» y «Environments» en lectura y escritura). Vea 📖 Ayuda → 🏢 Empresas.", False)
        ctx["terminado"] = True; guardar_ctx(ctx); gh_out("igualar", ""); fin(False)
        return
    # ¿las demás hojas ya conocen la dirección de la hoja central? (la primera vez se les instala)
    if os.environ.get("BK_URL") and api("GET", "/repos/%s/actions/secrets/EMPRESAS_HUB" % REPO)[0] == 404:
        secreto_poner("EMPRESAS_HUB", os.environ["BK_URL"])
        ctx["reinstalar"] = True
        print("Ventanita activada en todas las hojas (se reinstalan).")
    if modo in ("ia", "revisar", "todo"):
        try:
            ia_github(modo)
        except Exception as e:  # noqa: BLE001
            print("::warning::🔑 Claves de IA: no se pudo poner al día el respaldo (%s)." % type(e).__name__)
    if modo == "ia":
        ctx["terminado"] = True; guardar_ctx(ctx); gh_out("igualar", "")
        return
    sc = os.environ.get("SUNAT_CLAVES", "")
    claves = claves_leer(sc)
    # (los usuarios y claves de SUNAT_CLAVES no se tapan uno por uno: aquí no se escriben, y una clave de solo números
    #  que aparezca dentro de un RUC haría que GitHub descarte la lista de empresas para igualar)
    envs = {}
    lista = lista_leer()
    en_lista = {str(e.get("ruc")) for e in lista.get("empresas", [])}
    if modo == "recuperar":
        # lo que se escribió en un pedido anterior, desde el trabajo cerrado que dejó ese pedido (GitHub lo guarda 1 día):
        # vuelve a poner el respaldo (Environment) y la copia de Kontaflux sin que haya que escribir otra vez
        corrida = re.sub(r"\D", "", CORRIDA)
        d = "/tmp/recuperar"
        r = subprocess.run(["gh", "run", "download", corrida, "--repo", REPO, "-n", "emp-principal", "-D", d], capture_output=True)
        viejo = {}
        try:
            viejo = abrir(open(os.path.join(d, "ctx.sellado")).read()) if r.returncode == 0 else {}
        except Exception:  # noqa: BLE001
            viejo = {}
        p = viejo.get("pedido") or {}
        if not p.get("ruc"):
            print("::warning::No se encontró el pedido anterior (GitHub ya lo borró o no era un pedido).")
            ctx["terminado"] = True; guardar_ctx(ctx); gh_out("igualar", "")
            return
        # se tapa por precaución (aquí no se escriben), salvo lo que es parte del RUC: taparlo haría que GitHub no deje pasar la lista
        tapar(*[v for v in (p.get("usuario"), p.get("clave"), p.get("cid"), p.get("csec")) if v and str(v) not in str(p.get("ruc", ""))])
        p = dict(p, accion="guardar")
        if p["ruc"] in (viejo.get("nuevas") or []):   # empresa nueva de ese pedido sin la marca «alta» (de antes de la marca)
            for x in lista.get("empresas", []):
                if str(x.get("ruc")) == p["ruc"] and not x.get("alta"):
                    x["alta"] = time.strftime("%Y-%m-%d")
                    ctx["lista"] = "cambiada"
                    lista_cerrar(lista)
                    print("Lista: marca de empresa nueva puesta (para Guías y Vouchers).")
        ctx["pedido"] = p
        e = envs_de_empresas().get(p["ruc"], {})
        ctx["igualar"].append({"ruc": p["ruc"], "desde": "pedido", "tiene": bool(e.get("tiene")), "sire": bool(e.get("sire"))})
        print("Pedido anterior recuperado: clave SOL %s · credencial SIRE %s." % ("SÍ" if p.get("clave") else "NO", "SÍ" if p.get("cid") and p.get("csec") else "NO"))
    if modo == "pedido":
        r = hoja("emp_dar", id=PEDIDO_ID)
        if not r.get("sobre"):
            print("::warning::Pedido no encontrado"); ctx["terminado"] = True; guardar_ctx(ctx); gh_out("igualar", "")
            return
        p = abrir(r["sobre"])
        # se tapa por precaución (aquí no se escriben), salvo lo que es parte del RUC: taparlo haría que GitHub no deje pasar la lista
        tapar(*[v for v in (p.get("usuario"), p.get("clave"), p.get("cid"), p.get("csec")) if v and str(v) not in str(p.get("ruc", ""))])
        ctx["pedido"] = p
        ruc = p["ruc"]
        paso("🔐 Pedido recibido")
        if not ruc_valido(ruc):
            paso("El RUC no es válido (revise los 11 números).", False); fin(False); ctx["terminado"] = True; guardar_ctx(ctx); gh_out("igualar", "")
            return
        if p.get("usuario") and p.get("clave"):
            cid, csec = p.get("cid"), p.get("csec")
            if cid and csec:
                ok = probar_sire(ruc, p["usuario"], p["clave"], cid, csec)
                if ok is False:
                    paso("SUNAT NO aceptó el usuario/clave SOL o la credencial SIRE: no se guardó nada. Revise y vuelva a intentar.", False)
                    fin(False); ctx["terminado"] = True; guardar_ctx(ctx); gh_out("igualar", "")
                    return
                paso("SUNAT aceptó la clave SOL y la credencial SIRE" if ok else "⚠️ SUNAT no respondió a la prueba: se guarda igual", True if ok else None)
            else:
                paso("⚠️ Sin credencial SIRE no se puede probar la clave SOL aquí: se guarda y se prueba en la próxima descarga")
        cambio = lista_poner(lista, p)
        if cambio:
            ctx["lista"] = cambio
            if cambio == "nueva":
                ctx["nuevas"].append(ruc)
            lista_cerrar(lista)
            paso({"nueva": "Agregada a la lista de empresas del grupo", "cambiada": "Lista de empresas actualizada"}[cambio], True)
        if p.get("usuario") and p.get("clave"):
            nuevo = claves_poner(sc, ruc, p["usuario"], p["clave"])
            if nuevo != sc.strip():
                secreto_poner("SUNAT_CLAVES", nuevo)
                ctx["copias"] = True
            paso("Clave guardada en GitHub (SUNAT_CLAVES)", True)
            ctx["hist"][ruc] = {"cuando": time.strftime("%Y-%m-%d %H:%M", time.gmtime(time.time() - 5 * 3600)), "donde": "ventanita"}
        if (p.get("usuario") and p.get("clave")) or (p.get("cid") and p.get("csec")):
            e = envs_de_empresas().get(ruc, {})
            ctx["igualar"].append({"ruc": ruc, "desde": "pedido", "tiene": bool(e.get("tiene")), "sire": bool(e.get("sire"))})
    else:
        visto = {} if modo == "todo" else ((hoja("emp_visto") or {}).get("visto") or {})   # «todo»: revisar todas otra vez
        ctx["visto_antes"] = visto
        sc_ts = ts_secreto("SUNAT_CLAVES")
        cambio_sc = bool(sc_ts) and sc_ts != visto.get("sc")
        envs = envs_de_empresas()
        for ruc in sorted(set(claves) | set(envs)):
            e = envs.get(ruc, {})
            env_cambio = e.get("ts") and e.get("ts") != (visto.get("env") or {}).get(ruc)
            if ruc not in envs or not e.get("tiene") or env_cambio or (cambio_sc and ruc in claves):
                if ruc in claves or e.get("tiene"):
                    ctx["igualar"].append({"ruc": ruc, "desde": "revisar", "env_ts": e.get("ts", ""), "sc_ts": sc_ts if cambio_sc else "",
                                           "tiene": bool(e.get("tiene")), "sire": bool(e.get("sire"))})
        # una empresa agregada a mano en GitHub (línea o Environment) que no está en la lista → a la lista
        for ruc in sorted((set(claves) | {r for r, e in envs.items() if e.get("tiene")}) - en_lista):
            if ruc_valido(ruc):
                lista_poner(lista, {"ruc": ruc, "accion": "guardar"})
                ctx["nuevas"].append(ruc)
        if ctx["nuevas"]:
            ctx["lista"] = "nueva"
            lista_cerrar(lista)
        print("Revisión: %d empresa(s) para igualar, %d nueva(s) desde GitHub." % (len(ctx["igualar"]), len(ctx["nuevas"])))
    try:
        ctx["ultima"] = str(lista_leer().get("empresas", [{}])[-1].get("ruc", ""))
        ctx["en_lista"] = sorted(str(e.get("ruc")) for e in lista_leer().get("empresas", []))
    except Exception:  # noqa: BLE001
        pass
    guardar_ctx(ctx)
    # sin llaves { }: GitHub tapa toda salida que contenga una línea de un secreto, y CLASPRC_JSON tiene líneas «{» y «}»
    salida = ",".join('"%s"' % x["ruc"] for x in ctx["igualar"])
    choques = sum(1 for v in TAPADOS if v in salida)
    if choques:
        print("::warning::Un dato tapado coincide con parte de un RUC: GitHub no dejaría pasar la lista; el respaldo de esa empresa queda para la próxima revisión.")
    gh_out("igualar", salida)
    gh_out("padron", "si" if ctx["nuevas"] else "no")


def razon():
    ctx = leer_ctx()
    ruta = os.path.join(RAIZ, "padron_reducido_ruc.zip")
    if not ctx.get("nuevas") or not os.path.exists(ruta):
        if ctx.get("nuevas"):
            paso("⚠️ No se pudo bajar el padrón de SUNAT: la razón social queda pendiente (se completa en la próxima revisión)")
        return
    try:
        r = razon_de_padron(ctx["nuevas"], ruta)
    except Exception as e:  # noqa: BLE001
        paso("⚠️ No se pudo leer el padrón de SUNAT (%s)" % type(e).__name__)
        return
    lista = lista_leer()
    for e in lista.get("empresas", []):
        if str(e.get("ruc")) in r:
            e["razon_social"] = r[str(e["ruc"])]
            if not e.get("nombre") or e.get("nombre") in (e.get("ruc"), e.get("corto")):
                e["nombre"] = r[str(e["ruc"])]
    lista_cerrar(lista)
    if r:
        paso("Razón social traída de SUNAT: %s" % ", ".join(r.values()), True, publico="Razón social traída de SUNAT (%d)" % len(r))
    else:
        paso("⚠️ El RUC no aparece en el padrón de SUNAT: la razón social queda pendiente")


def igualar():
    """Dentro del Environment de UNA empresa: SUNAT_* del Environment ↔ su línea de SUNAT_CLAVES (y la credencial SIRE)."""
    ctx = leer_ctx()
    # la empresa sale de la lista cerrada por su número de orden (el RUC no va en el registro de GitHub)
    lista = ctx.get("igualar", [])
    i = int(os.environ.get("MATRIZ_I", "-1") or -1)
    if not 0 <= i < len(lista):
        return
    x = lista[i]
    ruc = x["ruc"]
    sc = os.environ.get("SUNAT_CLAVES", "")
    claves = claves_leer(sc)
    eu, ec, ecid, ecs = (os.environ.get(k, "") for k in ("E_USU", "E_CLA", "E_CID", "E_CSE"))
    # si el Environment de la empresa no tiene el dato, GitHub da el secreto del repositorio con el mismo nombre
    # (otra empresa o uno general): ese no vale como respaldo de esta empresa
    if not x.get("tiene", True):
        eu = ec = ""
    if not x.get("sire", True):
        ecid = ecs = ""
    tapar(eu, ec, ecid, ecs, *(claves.get(ruc) or ()))
    res = {"ruc": ruc, "hecho": ""}
    p = ctx.get("pedido") if x.get("desde") == "pedido" else None
    if p:   # lo que escribió en la ventanita manda
        if p.get("usuario") and p.get("clave"):
            secreto_poner("SUNAT_RUC", ruc, env=ruc); secreto_poner("SUNAT_USUARIO", p["usuario"], env=ruc); secreto_poner("SUNAT_CLAVE", p["clave"], env=ruc)
        if p.get("cid") and p.get("csec"):
            secreto_poner("SIRE_CLIENT_ID", p["cid"], env=ruc); secreto_poner("SIRE_CLIENT_SECRET", p["csec"], env=ruc)
        res["hecho"] = "ventanita→environment"
        cu, cc = (p.get("usuario") or eu, p.get("clave") or ec)
        cid, cs = (p.get("cid") or ecid, p.get("csec") or ecs)
    else:
        lu, lc = claves.get(ruc, ("", ""))
        cu, cc, cid, cs = eu, ec, ecid, ecs
        if (lu, lc) != (eu, ec):
            env_mas_nuevo = bool(eu and ec) and (not lu or (x.get("env_ts") or "") > (x.get("sc_ts") or ""))
            if env_mas_nuevo:
                secreto_poner("SUNAT_CLAVES", claves_poner(sc, ruc, eu, ec))
                res["hecho"] = "environment→lista"
            elif lu and lc:
                secreto_poner("SUNAT_RUC", ruc, env=ruc); secreto_poner("SUNAT_USUARIO", lu, env=ruc); secreto_poner("SUNAT_CLAVE", lc, env=ruc)
                res["hecho"] = "lista→environment"
                cu, cc = lu, lc
    # Kontaflux guarda su copia con la credencial SIRE: se le manda si está completa
    if res["hecho"] and cu and cc and cid and cs and os.environ.get("CP_URL"):
        try:
            cuerpo = json.dumps({"accion": "claves_emp", "sobre": sellar({"cred": [{"ruc": ruc, "u": cu, "c": cc, "id": cid, "s": cs}]})}).encode()
            urllib.request.urlopen(urllib.request.Request(os.environ["CP_URL"], data=cuerpo, headers={"Content-Type": "application/json"}), timeout=60).read()
        except Exception as e:  # noqa: BLE001
            print("Kontaflux no recibió la copia (%s)" % type(e).__name__)
    print("Igualado: %s" % (res["hecho"] or "ya estaban iguales"))
    os.makedirs(SALIDA, exist_ok=True)
    open(os.path.join(SALIDA, "igualar-%s.sellado" % os.environ.get("MATRIZ_I", "0")), "w").write(sellar(res))


def cierre():
    ctx = leer_ctx()
    if ctx.get("terminado"):
        return
    hist = dict(ctx.get("hist") or {})
    hechos = []
    for f in sorted(os.listdir(SALIDA)) if os.path.isdir(SALIDA) else []:
        if f.startswith("igualar-"):
            try:
                hechos.append(abrir(open(os.path.join(SALIDA, f)).read()))
            except Exception:  # noqa: BLE001
                pass
    ahora = time.strftime("%Y-%m-%d %H:%M", time.gmtime(time.time() - 5 * 3600))
    for h in hechos:
        if h.get("hecho") == "environment→lista":
            hist[h["ruc"]] = {"cuando": ahora, "donde": "GitHub (Environment)"}
        elif h.get("hecho") == "lista→environment" and ctx.get("modo") != "pedido":
            hist[h["ruc"]] = {"cuando": ahora, "donde": "GitHub (SUNAT_CLAVES)"}
    subir = []
    if os.path.exists(os.path.join(SALIDA, "empresas.cifrado")):
        with open(os.path.join(SALIDA, "empresas.cifrado")) as a, open(os.path.join(RAIZ, "empresas.cifrado"), "w") as b:
            b.write(a.read())
        subir.append("empresas.cifrado")
    if ctx.get("token") and llave2_al_dia():
        subir.append("empresas.llave.2")
    if subir:
        subprocess.run(["git", "add"] + subir, cwd=RAIZ, check=True)
        subprocess.run(["git", "-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
                        "commit", "-q", "-m", "🏢 Empresas: lista y llaves al día (desde la ventanita / GitHub)"], cwd=RAIZ, check=True)
        for i in range(4):
            if subprocess.run(["git", "push", "-q", "origin", "HEAD:" + RAMA], cwd=RAIZ).returncode == 0:
                break
            subprocess.run(["git", "pull", "-q", "--rebase", "origin", RAMA], cwd=RAIZ)
            time.sleep(3 * (i + 1))
    if "empresas.cifrado" in subir or ctx.get("reinstalar"):
        n = 0
        for w in DESPLIEGUES:
            if subprocess.run(["gh", "workflow", "run", w, "--repo", REPO, "--ref", RAMA, "-f", "accion=subir"], capture_output=True).returncode == 0:
                n += 1
        paso("Hojas poniéndose al día (%d de %d, unos minutos)" % (n, len(DESPLIEGUES)), True if n else None)
    # copia de la clave SOL en Detracciones y Notificaciones (si cambió SUNAT_CLAVES)
    if ctx.get("copias") or any(h.get("hecho") for h in hechos):
        claves = claves_leer(os.environ.get("SUNAT_CLAVES", ""))
        sobre = sellar({"claves": [{"ruc": r, "u": u, "c": c} for r, (u, c) in claves.items()]})
        n = 0
        for var in ("DET_URL", "NOT_URL"):
            if os.environ.get(var):
                try:
                    q = urllib.request.Request(os.environ[var], data=json.dumps({"accion": "claves_emp", "sobre": sobre}).encode(), headers={"Content-Type": "application/json"})
                    n += 1 if json.loads(urllib.request.urlopen(q, timeout=60).read().decode()).get("ok") else 0
                except Exception as e:  # noqa: BLE001
                    print("copia de claves (%s): %s" % (var, type(e).__name__))
        if n:
            paso("Copia de la clave al día en %d hoja(s) que la usan" % n, True)
    # lo que GitHub tiene de cada empresa, tapado, para la ventanita + lo ya visto (para la próxima revisión)
    info = {}
    if ctx.get("token"):
        claves = claves_leer(os.environ.get("SUNAT_CLAVES", ""))
        envs = envs_de_empresas()
        previo = {}
        for r in set(claves) | set(envs):
            u, c = claves.get(r, ("", ""))
            e = envs.get(r, {})
            info[r] = {"usuario": (u[:2] + "•" * max(len(u) - 3, 1) + u[-1:]) if u else "", "clave": ("•" * 6 + c[-2:]) if len(c) > 2 else ("••••" if c else ""),
                       "sire": bool(e.get("sire")), "cambio": (hist.get(r) or {}).get("cuando", ""), "donde": (hist.get(r) or {}).get("donde", ""),
                       "distinto": "" if e.get("tiene") else "sin respaldo en Environment todavía"}
            previo[r] = e.get("ts", "")
        # lo que debía igualarse y no llegó a hacerse (el trabajo falló o no corrió) queda como antes, para la próxima vuelta
        antes = ctx.get("visto_antes") or {}
        listos = {h.get("ruc") for h in hechos}
        faltan = [x["ruc"] for x in ctx.get("igualar", []) if x["ruc"] not in listos]
        for r in faltan:
            previo[r] = (antes.get("env") or {}).get(r, "")
        visto = {"sc": antes.get("sc", "") if faltan and ctx.get("modo") != "pedido" else ts_secreto("SUNAT_CLAVES"), "env": previo}
        if faltan:
            print("Quedan %d empresa(s) para la próxima revisión." % len(faltan))
        reg = "revisión de GitHub: %d igualada(s)" % sum(1 for h in hechos if h.get("hecho")) if ctx.get("modo") != "pedido" else ""
        hoja("emp_info", info=info, visto=visto, token=True, registro=reg if reg and sum(1 for h in hechos if h.get("hecho")) else None)
        print("Ventanita al día: %d empresa(s)." % len(info))
        con = [r for r in envs if envs[r].get("tiene")]
        print("Respaldo en GitHub: %d con clave SOL, %d con credencial SIRE, %d sin respaldo." % (
            len(con), sum(1 for r in envs if envs[r].get("sire")), sum(1 for r in info if not envs.get(r, {}).get("tiene"))))
        en_lista = set(ctx.get("en_lista") or [])
        for n, r in enumerate(sorted(info)):
            if not envs.get(r, {}).get("tiene") or r == ctx.get("ultima"):
                print("· empresa %s: en la lista %s · en SUNAT_CLAVES %s · Environment %s · clave en Environment %s · SIRE %s" % (
                    "más nueva" if r == ctx.get("ultima") else "sin respaldo", "SÍ" if r in en_lista else "NO", "SÍ" if r in claves else "NO",
                    "SÍ" if r in envs else "NO", "SÍ" if envs.get(r, {}).get("tiene") else "NO", "SÍ" if envs.get(r, {}).get("sire") else "NO"))
        print("Totales: lista %d · SUNAT_CLAVES %d · Environments %d" % (len(en_lista), len(claves), len(envs)))
        try:   # la última agregada a la lista (sin decir cuál)
            ult = ctx.get("ultima", "")
            print("La empresa más nueva: clave SOL en el respaldo %s · SIRE %s." % (
                "SÍ" if envs.get(ult, {}).get("tiene") else "NO", "SÍ" if envs.get(ult, {}).get("sire") else "NO"))
        except Exception:  # noqa: BLE001
            pass
    if ctx.get("modo") == "recuperar" and not ctx.get("terminado"):
        comprobar_pedido(ctx)
    if ctx.get("modo") == "pedido" and not ctx.get("terminado"):
        fin(comprobar_pedido(ctx))


def comprobar_pedido(ctx):
    """Comprobación final: se mira en GitHub que la empresa quedó con TODO lo que se escribió en la ventanita.
    Si falta algo, la ventanita lo dice con ❌ y qué volver a escribir (no se da por terminado en silencio)."""
    p = ctx.get("pedido") or {}
    ruc = p.get("ruc", "")
    if not ruc or p.get("accion") in ("baja", "alta_activa"):
        return True
    falta = []
    try:
        if ruc not in set(ctx.get("en_lista") or []):
            falta.append("en la lista de empresas")
        claves = claves_leer(os.environ.get("SUNAT_CLAVES", ""))
        e = envs_de_empresas().get(ruc, {})
        if p.get("usuario") and p.get("clave"):
            if claves.get(ruc) != (p["usuario"], p["clave"]):
                falta.append("la clave SOL en SUNAT_CLAVES")
            if not e.get("tiene"):
                falta.append("la clave SOL en el respaldo (Environment)")
        if p.get("cid") and p.get("csec") and not e.get("sire"):
            falta.append("la credencial SIRE en el respaldo (Environment)")
    except Exception as x:  # noqa: BLE001
        falta.append("no se pudo comprobar (%s)" % type(x).__name__)
    if os.environ.get("IGUALAR_RESULT") == "failure" and not falta:
        falta.append("el paso del respaldo terminó con error")
    if falta:
        paso("Comprobación final: FALTA %s. Vuelva a abrir la ventanita, elija la empresa y escriba de nuevo solo eso." % "; ".join(falta), False,
             publico="Comprobación final: falta %d cosa(s)" % len(falta))
        return False
    paso("Comprobación final: la empresa quedó completa en GitHub (lista, clave SOL%s y respaldo)" % (", credencial SIRE" if p.get("cid") else ""), True)
    return True


if __name__ == "__main__":
    {"principal": principal, "razon": razon, "igualar": igualar, "cierre": cierre}[sys.argv[1]]()
