"""
🏦 Bancos · Grupo — último respaldo: la IA (Gemini) lee el estado de cuenta cuando ni el texto, ni el OCR, ni Docling
lograron que cuadre. APAGADO por defecto (⚙️ Config → «IA de respaldo»). La clave la guarda la hoja y llega al robot
solo en memoria (nunca se imprime). Lo que devuelve la IA pasa por la MISMA comprobación de contador: si no cuadra,
no se usa.
"""
import base64
import json
import re
import time
import urllib.error
import urllib.request

from bk_cuadre import cuadrar
from bk_bancos import tipo_de, ruc_en

PROMPT = """Eres contador. Este PDF es un estado de cuenta bancario del Perú. Devuelve SOLO un JSON con esta forma:
{"saldo_inicial": número o null, "saldo_final": número o null,
 "movimientos": [{"fecha": "AAAA-MM-DD", "descripcion": "...", "operacion": "...", "cargo": número, "abono": número, "saldo": número o null}]}
Reglas: copia TODOS los movimientos en el orden del documento, sin inventar ni resumir. cargo = salida de dinero,
abono = entrada (el que no aplica va 0). Números sin separador de miles y con punto decimal."""


def leer(datos, cab, o):
    clave = o.get("ia_clave")
    modelo = o.get("ia_modelo") or "gemini-2.5-flash"
    if not clave or len(datos) > 18 * 1024 * 1024:
        return None
    cuerpo = {"contents": [{"parts": [{"inline_data": {"mime_type": "application/pdf", "data": base64.b64encode(datos).decode()}},
                                      {"text": PROMPT}]}],
              "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}}
    req = urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent" % modelo,
                                 data=json.dumps(cuerpo).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": clave})
    with urllib.request.urlopen(req, timeout=300) as r:
        res = json.loads(r.read().decode())
    txt = res["candidates"][0]["content"]["parts"][0]["text"]
    txt = re.sub(r"^```(?:json)?|```$", "", txt.strip())
    d = json.loads(txt)
    movs = []
    for m in d.get("movimientos") or []:
        desc = str(m.get("descripcion") or "")
        movs.append({"fecha": str(m.get("fecha") or "")[:10], "fvalor": "", "descripcion": desc[:300], "operacion": str(m.get("operacion") or "")[:40],
                     "cargo": round(abs(float(m.get("cargo") or 0)), 2), "abono": round(abs(float(m.get("abono") or 0)), 2),
                     "saldo": (round(float(m["saldo"]), 2) if m.get("saldo") is not None else None), "itf": None,
                     "tipo": tipo_de(desc), "ruc": ruc_en(desc), "pagina": None, "avisos": ["leído con IA"]})
    res2 = {}
    if d.get("saldo_inicial") is not None:
        res2["si"] = float(d["saldo_inicial"])
    if d.get("saldo_final") is not None:
        res2["sf"] = float(d["saldo_final"])
    return {"metodo": "ia", "movimientos": movs, "cuadre": cuadrar(movs, res2), "columnas": []}


PROMPT_EMPRESA = """Eres contador en Perú. Te paso la PRIMERA PÁGINA de un estado de cuenta bancario y la lista de empresas
(y personas con RUC) de un grupo. Dime quién es el TITULAR de la cuenta: el cliente del banco a cuyo nombre está la
cuenta (cabecera, «nombre de cuenta», «titular», «cliente», «señor(es)»). NO es titular quien aparece en los
movimientos (clientes, proveedores, transferencias).
Lista del grupo (RUC · nombre):
%s
Devuelve SOLO un JSON: {"titular": "nombre tal como sale en el documento", "ruc": "el RUC de la lista que es ese titular, o null",
"seguridad": "alta" | "media" | "baja", "motivo": "frase corta"}.
Es el mismo titular aunque el nombre esté en otro orden (APELLIDOS NOMBRES / NOMBRES APELLIDOS), abreviado, con o sin
S.A.C./E.I.R.L., o con una letra distinta. Si el titular no está en la lista, "ruc": null. No inventes."""


def empresa(pdf1, empresas, o):
    """¿De cuál empresa del grupo es este estado de cuenta? pdf1 = primera página en PDF. Devuelve
    {titular, ruc|None, seguridad, motivo}; el RUC solo vale si está en la lista (lo comprueba el que llama)."""
    clave = o.get("ia_clave") or o.get("ia_clave_emp")
    modelo = o.get("ia_modelo") or "gemini-2.5-flash"
    if not clave or not pdf1 or not empresas:
        return None
    lista = "\n".join("%s · %s" % (re.sub(r"\D", "", str(e.get("ruc") or "")), str(e.get("nombre") or "")) for e in empresas)
    cuerpo = {"contents": [{"parts": [{"inline_data": {"mime_type": "application/pdf", "data": base64.b64encode(pdf1).decode()}},
                                      {"text": PROMPT_EMPRESA % lista}]}],
              "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}}
    req = urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent" % modelo,
                                 data=json.dumps(cuerpo).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": clave})
    res = None
    for intento in range(3):   # Gemini gratis: si dice «demasiadas a la vez» (429) u «ocupado» (5xx), se espera y se reintenta
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                res = json.loads(r.read().decode())
            break
        except urllib.error.HTTPError as e:
            if intento == 2 or not (e.code == 429 or e.code >= 500):
                raise
            time.sleep(20 * (intento + 1))
    txt = re.sub(r"^```(?:json)?|```$", "", res["candidates"][0]["content"]["parts"][0]["text"].strip())
    d = json.loads(txt)
    validos = {re.sub(r"\D", "", str(e.get("ruc") or "")) for e in empresas}
    ruc = re.sub(r"\D", "", str(d.get("ruc") or ""))
    return {"titular": str(d.get("titular") or "")[:120], "ruc": ruc if ruc in validos and d.get("seguridad") != "baja" else None,
            "seguridad": str(d.get("seguridad") or ""), "motivo": str(d.get("motivo") or "")[:200]}
