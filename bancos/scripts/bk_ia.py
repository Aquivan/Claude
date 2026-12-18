"""
🏦 Bancos · Grupo — último respaldo: la IA (Gemini) lee el estado de cuenta cuando ni el texto, ni el OCR, ni Docling
lograron que cuadre. APAGADO por defecto (⚙️ Config → «IA de respaldo»). La clave la guarda la hoja y llega al robot
solo en memoria (nunca se imprime). Lo que devuelve la IA pasa por la MISMA comprobación de contador: si no cuadra,
no se usa.
"""
import base64
import json
import re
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
