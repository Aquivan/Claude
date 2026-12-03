"""🧪 Prueba aparte (no toca la descarga diaria): bajar XML y datos (JSON) de las facturas de COMPRA por la vía
«controlcpe» de SUNAT (la misma que usa Darwin IA), con credenciales API (client_id/secret, como el SIRE).

Para cada comprobante de facturas.csv (lista sacada del SIRE):
  · XML:  GET api-cpe/v1/contribuyente/controlcpe/consultaxml/{rucEmisor}-{tipo2}-{serie}-{numero}  → ZIP con el XML
  · JSON: GET api-cpe/v1/contribuyente/controlcpe/comprobantes/{factura|notacredito|notadebito}/{rucEmisor}-{serie}-{numero}
Y lo REVISA: ZIP válido con un XML adentro; el XML es igual al que ya tenemos guardado (si lo hay); el total del JSON
coincide con el total del XML. No guarda nada (todo queda en una carpeta temporal que GitHub borra) y el resumen solo
muestra cantidades y tiempos (ni RUC, ni series, ni montos): el repositorio es público.

Uso: python3 prueba_xml_json.py <facturas.csv> <carpeta_guardadas_o_vacio> <paralelo>
Variables: SUNAT_RUC, SUNAT_USUARIO, SUNAT_CLAVE, SIRE_CLIENT_ID, SIRE_CLIENT_SECRET.
"""
import csv
import glob
import hashlib
import io
import json
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor

BASE = "https://api-cpe.sunat.gob.pe/v1/contribuyente/controlcpe"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36"
TIPOS = {"11": ("01", "factura"), "14": ("07", "notacredito"), "16": ("08", "notadebito")}
PALABRAS_NOTA = {"07": ["notacredito", "nota-credito", "notaCredito", "notacred", "credito", "07"],
                 "08": ["notadebito", "nota-debito", "notaDebito", "debito", "08"]}   # tipo de facturas.csv (compras)


def token():
    cid = os.environ["SIRE_CLIENT_ID"]
    datos = urllib.parse.urlencode({
        "grant_type": "password", "username": os.environ["SUNAT_RUC"] + os.environ["SUNAT_USUARIO"],
        "password": os.environ["SUNAT_CLAVE"], "client_id": cid, "client_secret": os.environ["SIRE_CLIENT_SECRET"],
        "scope": BASE + "/consultaxml"}).encode()
    req = urllib.request.Request(f"https://api-seguridad.sunat.gob.pe/v1/clientessol/{cid}/oauth2/token/", data=datos,
                                 method="POST", headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())["access_token"]


TK = [None]


def pedir(url, intentos=3):
    """→ (estado, bytes, segundos). Reintenta lo pasajero (5xx, sin respuesta) y pide token nuevo si da 401."""
    t, ultimo = time.time(), "sin respuesta"
    for n in range(intentos):
        try:
            req = urllib.request.Request(url, headers={"Authorization": "Bearer " + TK[0], "User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return "ok", r.read(), time.time() - t
        except urllib.error.HTTPError as e:
            cuerpo = e.read()[:400].decode("utf-8", "replace")
            m = re.search(r'"codError"\s*:\s*"(\d+)"', cuerpo)
            ultimo = f"HTTP {e.code}" + (f" codError {m.group(1)}" if m else "")
            if e.code == 401 and n < intentos - 1:
                try:
                    TK[0] = token()
                except Exception:
                    pass
                continue
            if e.code in (422, 404, 400, 403):
                break   # respuesta definitiva de SUNAT (p. ej. 301 «no se encontró el XML»)
        except Exception as e:
            ultimo = "sin respuesta (" + type(e).__name__ + ")"
        time.sleep(2 * (n + 1))
    return ultimo, b"", time.time() - t


def xml_de_zip(b):
    """El XML del comprobante (no la constancia CDR «R-…», que algunos ZIP traen también)."""
    with zipfile.ZipFile(io.BytesIO(b)) as z:
        nombres = [n for n in z.namelist() if n.lower().endswith(".xml")]
        propios = [n for n in nombres if not os.path.basename(n).upper().startswith("R-")] or nombres
        return z.read(propios[0]) if propios else None


def normal(x):
    """Para comparar sin fijarse en espacios, saltos de línea ni la declaración <?xml …?>."""
    x = re.sub(rb"<\?xml[^>]*\?>", b"", x or b"")
    return re.sub(rb">\s+<", b"><", x).strip()


def total_xml(x):
    m = re.search(rb"<(?:\w+:)?PayableAmount[^>]*>\s*([\d.]+)\s*</(?:\w+:)?PayableAmount>", x or b"")
    return float(m.group(1)) if m else None


def tapar(t):
    """Para el registro público: deja la forma, no los datos (dígitos → 9, letras de serie → X)."""
    return re.sub(r"[A-Z]", "X", re.sub(r"\d", "9", str(t)))


PALABRAS_GUIA = ["guiaremision", "guiaremisionremitente", "guiaremisiontransportista", "guia", "guias", "gre", "grr", "grt",
                 "remitente", "transportista", "guiaremisionelectronica", "despatchadvice", "DespatchAdvice", "09", "31"]


def probar_guias(guias):
    """🔎 ¿Se puede bajar el XML (o el JSON) de una guía de remisión por la misma vía? Prueba cada forma y cuenta."""
    print(f"\n🔎 GUÍAS: {len(guias)} guías encontradas dentro del JSON de las facturas (se prueban hasta 12)")
    res = {}
    for ru, tg, se, nu in guias[:12]:
        nu2 = str(int(nu)) if nu.isdigit() else nu
        formas = [(f"consultaxml {t}", f"{BASE}/consultaxml/{ru}-{t}-{se}-{n}") for t in (tg, "09", "31") for n in {nu, nu2}]
        formas += [(f"comprobantes/{w}", f"{BASE}/comprobantes/{w}/{ru}-{se}-{nu2}") for w in PALABRAS_GUIA]
        formas += [(f"comprobantes/{w} con tipo", f"{BASE}/comprobantes/{w}/{ru}-{tg}-{se}-{nu2}") for w in ("guiaremision", "guia")]
        vistos = set()
        for nombre, url in formas:
            if url in vistos:
                continue
            vistos.add(url)
            e, b, _ = pedir(url, intentos=1)
            res.setdefault(nombre, {}).setdefault(e, 0)
            res[nombre][e] += 1
            if e == "ok":
                det = f"{len(b)} bytes"
                try:
                    if b[:2] == b"PK":
                        with zipfile.ZipFile(io.BytesIO(b)) as z:
                            det += f" · ZIP {[tapar(n) for n in z.namelist()]}"
                            x = xml_de_zip(b) or b""
                            m = re.search(rb"<(?:\w+:)?(\w+)[\s>]", re.sub(rb"<\?xml[^>]*\?>", b"", x).lstrip())
                            det += f" · documento «{m.group(1).decode() if m else '?'}»"
                    else:
                        d = json.loads(b)
                        det += f" · JSON campos {sorted(d)[:12] if isinstance(d, dict) else type(d).__name__}"
                except Exception as ex:
                    det += f" · ({type(ex).__name__})"
                print(f"   ✅ guía tipo {tg}: «{nombre}» respondió · {det}")
    # el mensaje exacto de SUNAT (enmascarado) y la vía propia de guías (GRE) con un permiso de alcance general
    def crudo(url, tk):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"Authorization": "Bearer " + tk, "User-Agent": UA}), timeout=60) as r:
                b = r.read()
                return f"OK {len(b)} bytes · empieza «{tapar(b[:60].decode('utf-8', 'replace'))}»"
        except urllib.error.HTTPError as e:
            return f"HTTP {e.code} · {tapar(e.read()[:300].decode('utf-8', 'replace'))}"
        except Exception as e:
            return type(e).__name__
    tk2 = None
    try:
        cid = os.environ["SIRE_CLIENT_ID"]
        datos = urllib.parse.urlencode({"grant_type": "password", "username": os.environ["SUNAT_RUC"] + os.environ["SUNAT_USUARIO"],
                                        "password": os.environ["SUNAT_CLAVE"], "client_id": cid, "client_secret": os.environ["SIRE_CLIENT_SECRET"],
                                        "scope": "https://api-cpe.sunat.gob.pe"}).encode()
        with urllib.request.urlopen(urllib.request.Request(f"https://api-seguridad.sunat.gob.pe/v1/clientessol/{cid}/oauth2/token/", data=datos,
                                    method="POST", headers={"Content-Type": "application/x-www-form-urlencoded"}), timeout=30) as r:
            tk2 = json.loads(r.read())["access_token"]
        print("   permiso general (alcance api-cpe): OK")
    except Exception as e:
        print(f"   permiso general (alcance api-cpe): no ({type(e).__name__})")
    for ru, tg, se, nu in [g for g in guias if g[1] == "09"][:2] + [g for g in guias if g[1] == "31"][:1]:
        print(f"   guía tipo {tg}:")
        print(f"      consultaxml → {crudo(f'{BASE}/consultaxml/{ru}-{tg}-{se}-{nu}', TK[0])}")
        print(f"      consultaxml (factura, para comparar) → {crudo(f'{BASE}/consultaxml/{ru}-01-{se}-{nu}', TK[0])}")
        for tk, nom in ((TK[0], "permiso controlcpe"), (tk2, "permiso general")):
            if not tk:
                continue
            for u in (f"https://api-cpe.sunat.gob.pe/v1/contribuyente/gem/comprobantes/{ru}-{tg}-{se}-{nu}",
                      f"https://api-cpe.sunat.gob.pe/v1/contribuyente/gem/comprobantes/consulta/{ru}-{tg}-{se}-{nu}",
                      f"https://api-cpe.sunat.gob.pe/v1/contribuyente/gre/comprobantes/{ru}-{tg}-{se}-{nu}",
                      f"{BASE}/consultaxml/{ru}-{tg}-{se}-{nu}"):
                print(f"      {nom} · {u.split('/v1/')[1].split('/' + ru)[0]} → {crudo(u, tk)}")
    print("🔎 GUÍAS — respuestas por forma de pedir:")
    for k, v in res.items():
        print(f"   {k}: {v}")


def main():
    facturas, guardadas, paralelo = sys.argv[1], sys.argv[2], int(sys.argv[3])
    filas = []
    for f in csv.DictReader(open(facturas, encoding="utf-8")):
        tp = TIPOS.get((f.get("tipo") or "").strip())
        if tp:
            filas.append((f["ruc_emisor"].strip(), tp[0], tp[1], f["serie"].strip(), f["numero"].strip()))
    otros = sum(1 for _ in open(facturas, encoding="utf-8")) - 1 - len(filas)
    print(f"Comprobantes de compra en la lista del SIRE: {len(filas)} (facturas y notas){f' · {otros} de otro tipo (no se piden)' if otros else ''}")
    t0 = time.time()
    TK[0] = token()
    print(f"Permiso (token) de SUNAT: OK en {time.time() - t0:.1f} s")

    def uno(c):
        ru, cod, pal, se, nu = c
        ex, xb, xs = pedir(f"{BASE}/consultaxml/{ru}-{cod}-{se}-{nu}")
        ej, jb, js = pedir(f"{BASE}/comprobantes/{pal}/{ru}-{se}-{nu}")
        if ej.startswith("HTTP 404") and cod in PALABRAS_NOTA:   # 🔎 ¿cómo se llama ese tipo en la dirección?
            for p2 in PALABRAS_NOTA[cod][1:]:
                e2, b2, s2 = pedir(f"{BASE}/comprobantes/{p2}/{ru}-{se}-{nu}", intentos=1)
                if not e2.startswith("HTTP 404"):
                    ej, jb, js = e2, b2, s2
                    print(f"   (nota tipo {cod}: la palabra que funciona es «{p2}» → {e2})")
                    break
        r = {"tipo": cod, "xml": ex, "json": ej, "sx": xs, "sj": js}
        if ej == "ok":
            try:
                for dr in json.loads(jb).get("documentoRelacionadoBean") or []:
                    t = str(dr.get("tipoDocumentoRelacionado") or "").zfill(2)
                    n = str(dr.get("numeroDocumentoRelacionadoInicial") or "").replace(" ", "")
                    m = re.match(r"^([A-Z0-9]{4})-0*(\d+)$", n)
                    if t in ("09", "31") and m:
                        GUIAS.append((ru, t, m.group(1), m.group(2)))
                    TIPOS_REL[f"{t} {dr.get('desTipoDocuRela') or ''}".strip()] = TIPOS_REL.get(f"{t} {dr.get('desTipoDocuRela') or ''}".strip(), 0) + 1
            except Exception:
                pass
        if ex == "ok":
            try:
                x = xml_de_zip(xb)
                r["xml_valido"] = bool(x and b"<" in x[:200])
            except Exception:
                x, r["xml_valido"] = None, False
            # ¿igual al que ya tenemos guardado? (mismo XML adentro del ZIP)
            if guardadas:
                previo = glob.glob(os.path.join(guardadas, "**", f"{ru}-{cod.replace('07', 'F7').replace('08', 'F8')}-{se}-{nu}-XML.zip"), recursive=True)
                if previo:
                    try:
                        viejo = xml_de_zip(open(previo[0], "rb").read())
                        r["igual"] = hashlib.sha1(normal(viejo)).digest() == hashlib.sha1(normal(x)).digest()
                        if not r["igual"]:   # 🔎 de qué se trata la diferencia (sin mostrar contenido)
                            r["dif"] = ("mismo comprobante, distinta forma" if total_xml(viejo) == total_xml(x) and total_xml(x) is not None
                                        else "distinto contenido")
                    except Exception:
                        r["igual"] = None
            if ej == "ok":
                try:
                    d = json.loads(jb)
                    tj, tx = d.get("montoTotalGeneral"), total_xml(x)
                    r["items"] = len(d.get("detalleComprobanteBean") or [])
                    r["total_coincide"] = None if tj is None or tx is None else abs(float(tj) - tx) < 0.01
                    if tx is None: r["sin_total_xml"] = True
                except Exception:
                    r["json_valido"] = False
        elif ej == "ok":
            try:
                r["items"] = len(json.loads(jb).get("detalleComprobanteBean") or [])
            except Exception:
                pass
        return r

    GUIAS, TIPOS_REL = [], {}
    t1 = time.time()
    with ThreadPoolExecutor(max_workers=paralelo) as ex:
        res = list(ex.map(uno, filas))
    seg = time.time() - t1

    def cuenta(clave):
        c = {}
        for r in res:
            c[r[clave]] = c.get(r[clave], 0) + 1
        return dict(sorted(c.items(), key=lambda kv: -kv[1]))
    n = len(res) or 1

    def cuenta_dif(lista):
        c = {}
        for r in lista:
            if not r["igual"]:
                c[r.get("dif", "?")] = c.get(r.get("dif", "?"), 0) + 1
        return c
    ok_x = sum(1 for r in res if r["xml"] == "ok")
    ok_j = sum(1 for r in res if r["json"] == "ok")
    con_previo = [r for r in res if "igual" in r]
    tot = [r for r in res if r.get("total_coincide") is not None]
    lineas = [
        f"## 🧪 Prueba XML + JSON (vía controlcpe) · {len(res)} comprobantes · {paralelo} a la vez",
        "",
        f"| | Resultado |",
        f"|---|---|",
        f"| ⏱ Tiempo total (XML + JSON de todos) | **{seg:.1f} s** ({seg / n:.2f} s por comprobante) |",
        f"| 📄 XML recibidos | **{ok_x} de {len(res)}** ({100 * ok_x // n} %) |",
        f"| 📄 XML: respuestas | {cuenta('xml')} |",
        f"| ✅ XML válidos (ZIP con un XML adentro) | {sum(1 for r in res if r.get('xml_valido'))} de {ok_x} |",
        f"| 🔁 Iguales al XML que ya teníamos | {sum(1 for r in con_previo if r['igual'])} de {len(con_previo)} que ya teníamos" +
        (f" · diferencias: {cuenta_dif(con_previo)}" if any(not r['igual'] for r in con_previo) else "") + " |",
        f"| 🧾 JSON (datos) recibidos | **{ok_j} de {len(res)}** ({100 * ok_j // n} %) |",
        f"| 🧾 JSON: respuestas | {cuenta('json')} |",
        f"| 🧾 JSON con ítems | {sum(1 for r in res if r.get('items'))} de {ok_j} |",
        f"| 💰 Total del JSON = total del XML | {sum(1 for r in tot if r['total_coincide'])} de {len(tot)} comparables"
        f" ({sum(1 for r in res if r.get('sin_total_xml'))} XML sin total legible) |",
        f"| ⏱ Más lento | XML {max([r['sx'] for r in res] or [0]):.1f} s · JSON {max([r['sj'] for r in res] or [0]):.1f} s |",
        "",
        "Por tipo: " + ", ".join(f"{t} = {sum(1 for r in res if r['tipo'] == t)} ({sum(1 for r in res if r['tipo'] == t and r['xml'] == 'ok')} XML, "
                                 f"{sum(1 for r in res if r['tipo'] == t and r['json'] == 'ok')} JSON)" for t in sorted({r['tipo'] for r in res})),
        "",
        "_No se guardó nada: los archivos quedaron en la máquina temporal de GitHub, que se borra sola._",
    ]
    txt = "\n".join(lineas)
    print(txt)
    print(f"Documentos relacionados vistos en el JSON (tipo: cantidad): {TIPOS_REL}")
    if os.environ.get("PROBAR_GUIAS") == "si":
        probar_guias(GUIAS)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(txt + "\n")


if __name__ == "__main__":
    main()
