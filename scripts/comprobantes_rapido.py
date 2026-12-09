"""🧾 Comprobantes rápido (proyecto aparte, 03/12/2026): XML + datos (JSON) + PDF de las COMPRAS de un mes, a Google Drive.

Vía «controlcpe» de SUNAT (la misma que usa Darwin IA), con credenciales API (client_id/secret, como el SIRE):
  · XML:  GET api-cpe/v1/contribuyente/controlcpe/consultaxml/{rucEmisor}-{tipo2}-{serie}-{numero}        → ZIP con el XML
  · JSON: GET api-cpe/v1/contribuyente/controlcpe/comprobantes/{factura|…}/{rucEmisor}-{serie}-{numero}    → datos
  · PDF:  lo ARMA este programa con los datos JSON («json») o con JSON + XML («mixto»); sin leyenda al pie (a pedido).
Todo va al Drive de la persona: «🧾 Comprobantes SUNAT (XML · JSON · PDF)» / «EMPRESA (RUC)» / AAAA / «Compras AAAAMM»,
con un resumen.csv. El permiso de Drive lo da el bot de Cobranzas solo mientras este robot corre (TG_Comprobantes.js).
No repite lo que ya está en Drive. NADA de las facturas va al registro de GitHub (es público): solo cantidades.

Uso: python3 comprobantes_rapido.py <facturas.csv> <AAAAMM>
Variables: BOT_URL, GITHUB_RUN_ID, RUC, SUNAT_RUC, SUNAT_USUARIO, SUNAT_CLAVE, SIRE_CLIENT_ID, SIRE_CLIENT_SECRET, PARALELO
"""
import csv
import io
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor

CPE = "https://api-cpe.sunat.gob.pe/v1/contribuyente/controlcpe"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36"
# tipo de facturas.csv (compras) → (código, palabra en controlcpe/comprobantes). «factura» lo usa Darwin IA; «facturanotacredito»
# lo encontramos el 03/12/2026 (siguiendo el nombre que la consulta del XML da a la nota: «CreditNote»).
TIPOS = {"11": ("01", "factura"), "14": ("07", "facturanotacredito"), "16": ("08", "facturanotadebito")}
NOMBRE_TIPO = {"01": "FACTURA ELECTRÓNICA", "03": "BOLETA DE VENTA ELECTRÓNICA", "07": "NOTA DE CRÉDITO ELECTRÓNICA",
               "08": "NOTA DE DÉBITO ELECTRÓNICA"}
FOLDER = "application/vnd.google-apps.folder"
# 🔎 cómo se llama cada nota en controlcpe/comprobantes/{palabra}/{id}: «factura» está confirmado (Darwin IA); para las notas no hay
# documentación: si la palabra de TIPOS da «no existe», se prueban estas variantes y se recuerda la que funcione.
VARIANTES_NOTA = ["facturanotacredito", "facturanotadebito", "boletanotacredito", "boletanotadebito", "notacredito", "notaCredito", "nota-credito", "nota_credito", "notadecredito", "notascredito", "credito", "nc", "07", "F7",
                  "factura", "boleta", "comprobante", "notadebito", "notaDebito", "nota-debito", "debito", "nd", "08", "F8",
                  # 03/12/2026: el nombre que usa el XML de la nota («CreditNote» / «DebitNote»), en sus variantes
                  "CreditNote", "creditnote", "creditNote", "credit-note", "credit_note", "DebitNote", "debitnote", "debitNote", "debit-note",
                  "nota", "notas", "notacreditofactura", "notacredito-factura", "factura/notacredito", "facturanotacredito"]
PALABRA_OK = {}
# Motivo de la nota de CRÉDITO (en el JSON viene en «subTipoComprobante»; coincidió con el XML en 5 de 5 notas). En la nota de
# DÉBITO no sirve (una dio 41 y el XML dice 01): ahí el motivo escrito viene en «observacion», que ya sale en el PDF.
MOTIVO_NC = {"01": "Anulación de la operación", "02": "Anulación por error en el RUC", "03": "Corrección por error en la descripción",
             "04": "Descuento global", "05": "Descuento por ítem", "06": "Devolución total", "07": "Devolución por ítem", "08": "Bonificación",
             "09": "Disminución en el valor", "10": "Otros conceptos", "11": "Ajustes de operaciones de exportación",
             "12": "Ajustes afectos al IVAP", "13": "Corrección del monto pendiente de pago o de las fechas de pago"}   # catálogo 09
MOTIVO_ND = {"01": "Intereses por mora", "02": "Aumento en el valor", "03": "Penalidades / otros conceptos",
             "11": "Ajustes de operaciones de exportación", "12": "Ajustes afectos al IVAP"}   # catálogo 10

# --------------------------------------------------------------------------------------------- bot (permiso de Drive)


def bot(cuerpo, intentos=4):
    url = os.environ["BOT_URL"]
    cuerpo = dict(cuerpo, run=os.environ.get("GITHUB_RUN_ID", ""))
    ultimo = None
    for n in range(intentos):
        try:
            req = urllib.request.Request(url + ("&" if "?" in url else "?") + "canal=gh", data=json.dumps(cuerpo).encode(),
                                         headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=120) as r:
                d = json.loads(r.read().decode() or "{}")
            if d.get("ok"):
                return d
            ultimo = d.get("error")
        except Exception as e:  # noqa: BLE001
            ultimo = str(e)[:150]
        time.sleep(5 * (n + 1))
    raise RuntimeError(f"el bot de Cobranzas no respondió bien: {ultimo}")


DRV = {"token": None}
CANDADO = threading.Lock()


def drive(metodo, url, datos=None, cab=None, intentos=5):
    for n in range(intentos):
        h = {"Authorization": "Bearer " + DRV["token"]}
        h.update(cab or {})
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=datos, headers=h, method=metodo), timeout=120) as r:
                b = r.read()
                return json.loads(b) if b[:1] in (b"{", b"[") else b
        except urllib.error.HTTPError as e:
            if e.code == 401:   # el permiso venció: se pide otro al bot
                with CANDADO:
                    DRV["token"] = bot({"accion": "cpr_inicio"})["drive"]
                continue
            if e.code in (403, 429, 500, 502, 503, 504) and n < intentos - 1:
                time.sleep(2 ** n)
                continue
            raise RuntimeError(f"Drive respondió HTTP {e.code}: {e.read()[:200]!r}")
        except Exception:  # noqa: BLE001
            if n == intentos - 1:
                raise
            time.sleep(2 ** n)


def q(s):
    return s.replace("\\", "\\\\").replace("'", "\\'")


def carpeta(nombre, padre):
    with CANDADO:
        r = drive("GET", "https://www.googleapis.com/drive/v3/files?" + urllib.parse.urlencode({
            "q": f"name = '{q(nombre)}' and '{padre}' in parents and mimeType = '{FOLDER}' and trashed = false",
            "fields": "files(id)", "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"}))
        if r.get("files"):
            return r["files"][0]["id"]
        return drive("POST", "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true",
                     json.dumps({"name": nombre, "mimeType": FOLDER, "parents": [padre]}).encode(),
                     {"Content-Type": "application/json"})["id"]


def listar(padre):
    """{nombre: id} de los archivos de la carpeta."""
    out, tok = {}, None
    while True:
        p = {"q": f"'{padre}' in parents and trashed = false", "fields": "nextPageToken, files(id,name)", "pageSize": "1000",
             "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"}
        if tok:
            p["pageToken"] = tok
        r = drive("GET", "https://www.googleapis.com/drive/v3/files?" + urllib.parse.urlencode(p))
        out.update({f["name"]: f["id"] for f in r.get("files", [])})
        tok = r.get("nextPageToken")
        if not tok:
            return out


def subir(padre, nombre, datos, mime, id_existente=None):
    """Sube (o reemplaza si ya existe) un archivo chico."""
    if id_existente:
        return drive("PATCH", f"https://www.googleapis.com/upload/drive/v3/files/{id_existente}?uploadType=media&supportsAllDrives=true",
                     datos, {"Content-Type": mime})
    limite = "cpr" + uuid.uuid4().hex
    meta = json.dumps({"name": nombre, "parents": [padre]}).encode()
    cuerpo = (f"--{limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n").encode() + meta + \
             (f"\r\n--{limite}\r\nContent-Type: {mime}\r\n\r\n").encode() + datos + f"\r\n--{limite}--".encode()
    return drive("POST", "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true",
                 cuerpo, {"Content-Type": f"multipart/related; boundary={limite}"})

# --------------------------------------------------------------------------------------------- SUNAT


TK = {"t": None}
REHACER = os.environ.get("REHACER_PDF", "").lower() in ("si", "sí", "true", "1")   # volver a armar los PDF que ya están
# 🧾 de dónde sale el PDF: «json» = SOLO los datos JSON (sin nada del XML, para ver cómo queda) · «mixto» = JSON + montos/QR del XML
FUENTE = (os.environ.get("FUENTE_PDF") or "json").lower()
PERFIL = {"n": 0, "campos": {}, "cero": {}, "items": {}, "rel": {}, "codigos": {}}   # 🔎 cómo viene el JSON (sin valores)
VALIDAR = os.environ.get("VALIDAR_JSON", "").lower() in ("si", "sí", "true", "1")   # comparar lo del JSON con el XML oficial
VALID = {"n": 0, "total": 0, "igv": 0, "igv_calc_ok": 0, "igv_calc_n": 0, "items": 0, "items_n": 0, "valor": 0, "lineas": 0, "lineas_ok": 0}


def perfilar(j):
    """Cuenta qué campos vienen llenos / en cero (sin guardar valores, salvo códigos cortos como tipo, moneda o estado)."""
    with CANDADO:
        PERFIL["n"] += 1
        for k, v in j.items():
            if v not in (None, "", "-", [], {}):
                PERFIL["campos"][k] = PERFIL["campos"].get(k, 0) + 1
            if v in (0, 0.0, "0", "0.00"):
                PERFIL["cero"][k] = PERFIL["cero"].get(k, 0) + 1
            if k in ("tipoComprobante", "subTipoComprobante", "indicadorEstado", "codigoMoneda", "tipoDocumentoCliente", "simboloMoneda"):
                c = PERFIL["codigos"].setdefault(k, {})
                c[str(v)] = c.get(str(v), 0) + 1
        for it in j.get("detalleComprobanteBean") or []:
            for k, v in it.items():
                if v not in (None, "", "-"):
                    PERFIL["items"][k] = PERFIL["items"].get(k, 0) + 1
        for it in j.get("documentoRelacionadoBean") or []:
            for k, v in (it.items() if isinstance(it, dict) else []):
                if v not in (None, "", "-"):
                    PERFIL["rel"][k] = PERFIL["rel"].get(k, 0) + 1


def token():
    cid = os.environ["SIRE_CLIENT_ID"]
    datos = urllib.parse.urlencode({
        "grant_type": "password", "username": os.environ["SUNAT_RUC"] + os.environ["SUNAT_USUARIO"],
        "password": os.environ["SUNAT_CLAVE"], "client_id": cid, "client_secret": os.environ["SIRE_CLIENT_SECRET"],
        "scope": CPE + "/consultaxml"}).encode()
    for n in range(4):
        try:
            req = urllib.request.Request(f"https://api-seguridad.sunat.gob.pe/v1/clientessol/{cid}/oauth2/token/", data=datos,
                                         method="POST", headers={"Content-Type": "application/x-www-form-urlencoded"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read())["access_token"]
        except urllib.error.HTTPError as e:
            if e.code in (400, 401):
                raise RuntimeError(f"SUNAT rechazó las credenciales API ({e.code}): {e.read()[:200]!r}")
        except Exception:  # noqa: BLE001
            pass
        time.sleep(3 * (n + 1))
    raise RuntimeError("SUNAT no dio el permiso (token) tras 4 intentos")


def sunat(url, intentos=4):
    """→ (estado, bytes). 'ok' · 'no-existe' (422 301 / 404) · otro (falla pasajera que no se recuperó)."""
    ultimo = "sin respuesta"
    for n in range(intentos):
        try:
            req = urllib.request.Request(url, headers={"Authorization": "Bearer " + TK["t"], "User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return "ok", r.read()
        except urllib.error.HTTPError as e:
            cuerpo = e.read()[:400].decode("utf-8", "replace")
            if e.code == 401:
                with CANDADO:
                    TK["t"] = token()
                continue
            if e.code == 404 or (e.code == 422 and re.search(r'"codError"\s*:\s*"(301|108)"', cuerpo)):
                return "no-existe", b""
            ultimo = f"HTTP {e.code}"
            if e.code == 429:
                time.sleep(10)
                continue
        except Exception as e:  # noqa: BLE001
            ultimo = "sin respuesta (" + type(e).__name__ + ")"
        time.sleep(2 * (n + 1))
    return ultimo, b""


def xml_de_zip(b):
    with zipfile.ZipFile(io.BytesIO(b)) as z:
        nombres = [n for n in z.namelist() if n.lower().endswith(".xml")]
        propios = [n for n in nombres if not os.path.basename(n).upper().startswith("R-")] or nombres
        return z.read(propios[0]) if propios else None

# --------------------------------------------------------------------------------------------- datos para el PDF


def _l(tag):
    return tag.rsplit("}", 1)[-1]


def hijo(e, *ruta):
    """Primer descendiente directo por nombres locales (sin importar el prefijo del XML)."""
    for nombre in ruta:
        if e is None:
            return None
        e = next((c for c in list(e) if _l(c.tag) == nombre), None)
    return e


def primero(*els):
    """El primer elemento que exista (ojo: un elemento SIN hijos es «falso» en Python, por eso no se usa «or»)."""
    return next((e for e in els if e is not None), None)


def texto(e, *ruta):
    x = hijo(e, *ruta)
    return (x.text or "").strip() if x is not None and x.text else ""


def num(s):
    try:
        return float(str(s).replace(",", ""))
    except (TypeError, ValueError):
        return None


def fecha(s):
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", s or "")
    return f"{m.group(3)}/{m.group(2)}/{m.group(1)}" if m else (s or "")


def datos_xml(x):
    raiz = ET.fromstring(x)
    tipo_raiz = _l(raiz.tag)
    tipo = texto(raiz, "InvoiceTypeCode") or {"CreditNote": "07", "DebitNote": "08"}.get(tipo_raiz, "01")
    serie_num = texto(raiz, "ID")
    prov = hijo(raiz, "AccountingSupplierParty", "Party")
    cli = hijo(raiz, "AccountingCustomerParty", "Party")
    dir_ = hijo(prov, "PartyLegalEntity", "RegistrationAddress")
    direccion = " - ".join(x for x in [texto(dir_, "AddressLine", "Line"), texto(dir_, "District"), texto(dir_, "CityName"),
                                       texto(dir_, "CountrySubentity")] if x)
    cli_id = hijo(cli, "PartyIdentification", "ID")
    moneda = texto(raiz, "DocumentCurrencyCode")
    items = []
    for ln in [c for c in list(raiz) if _l(c.tag) in ("InvoiceLine", "CreditNoteLine", "DebitNoteLine")]:
        cant = primero(hijo(ln, "InvoicedQuantity"), hijo(ln, "CreditedQuantity"), hijo(ln, "DebitedQuantity"))
        precio_con_igv = None
        pr = hijo(ln, "PricingReference")
        for alt in [c for c in (list(pr) if pr is not None else []) if _l(c.tag) == "AlternativeConditionPrice"]:
            if texto(alt, "PriceTypeCode") == "01":
                precio_con_igv = num(texto(alt, "PriceAmount"))
        items.append({"cant": num(cant.text if cant is not None else ""), "um": cant.get("unitCode", "") if cant is not None else "",
                      "cod": texto(ln, "Item", "SellersItemIdentification", "ID"),
                      "desc": " ".join(t.text.strip() for t in list(primero(hijo(ln, "Item"), ET.Element("x"))) if _l(t.tag) == "Description" and t.text),
                      "vunit": num(texto(ln, "Price", "PriceAmount")), "punit": precio_con_igv,
                      "valor": num(texto(ln, "LineExtensionAmount"))})
    bases, igv = {}, 0.0
    tt = hijo(raiz, "TaxTotal")
    if tt is not None:
        igv = num(texto(tt, "TaxAmount")) or 0.0
        for st in [c for c in list(tt) if _l(c.tag) == "TaxSubtotal"]:
            cod = texto(st, "TaxCategory", "TaxScheme", "ID")
            bases[cod] = (bases.get(cod, 0) or 0) + (num(texto(st, "TaxableAmount")) or 0)
    mt = primero(hijo(raiz, "LegalMonetaryTotal"), hijo(raiz, "RequestedMonetaryTotal"))
    total = num(texto(mt, "PayableAmount"))
    ref = hijo(raiz, "DiscrepancyResponse")
    dig = next((e.text for e in raiz.iter() if _l(e.tag) == "DigestValue" and e.text), "")
    ruc = texto(prov, "PartyIdentification", "ID")
    serie, _, numero = serie_num.partition("-")
    return {
        "origen": "XML", "tipo": tipo, "serie": serie, "numero": numero,
        "emisor_ruc": ruc, "emisor": texto(prov, "PartyLegalEntity", "RegistrationName") or texto(prov, "PartyName", "Name"),
        "emisor_dir": direccion, "fecha": fecha(texto(raiz, "IssueDate")),
        "vence": fecha(texto(raiz, "DueDate") or texto(primero(hijo(raiz, "PaymentTerms"), ET.Element("x")), "PaymentDueDate")),
        "moneda": moneda, "cli_tipodoc": cli_id.get("schemeID", "") if cli_id is not None else "",
        "cli_doc": cli_id.text.strip() if cli_id is not None and cli_id.text else "",
        "cliente": texto(cli, "PartyLegalEntity", "RegistrationName"),
        "items": items,
        "totales": [("Op. gravadas", bases.get("1000")), ("Op. exoneradas", bases.get("9997")), ("Op. inafectas", bases.get("9998")),
                    ("Op. gratuitas", bases.get("9996")), ("Descuentos", num(texto(mt, "AllowanceTotalAmount"))),
                    ("Anticipos", num(texto(mt, "PrepaidAmount"))), ("IGV y otros tributos", igv),
                    ("Otros cargos", num(texto(mt, "ChargeTotalAmount")))],
        "total": total, "hash": dig,
        "referencia": (texto(ref, "ReferenceID") + " · " + texto(ref, "Description")).strip(" ·") if ref is not None else "",
        "nota": " ".join(n.text.strip() for n in list(raiz) if _l(n.tag) == "Note" and n.text)[:300],
        "qr": f"{ruc}|{tipo}|{serie}|{numero}|{igv:.2f}|{(total or 0):.2f}|{texto(raiz, 'IssueDate')}|"
              f"{cli_id.get('schemeID', '') if cli_id is not None else ''}|{cli_id.text.strip() if cli_id is not None and cli_id.text else ''}|{dig}|",
    }


def limpiar_desc(t):
    """Algunos emisores (p. ej. tiendas por departamento) mandan la descripción con separadores «@@», el código de barras, «2 X 32.00»
    y el importe: «8695122002937@@DISPENSADOR DE JABON@@ 2 X 32.00@@64.00@@». Se deja solo el texto («DISPENSADOR DE JABON»)."""
    t = str(t or "").strip()
    if "@@" not in t:
        return t
    partes = [x.strip() for x in t.split("@@") if x.strip()]
    buenas = [x for x in partes if re.search(r"[A-Za-zÁÉÍÓÚÑáéíóúñ]", x) and not re.fullmatch(r"[\d.,]+\s*[xX]\s*[\d.,]+", x)]
    return " ".join(buenas) or t.replace("@@", " ").strip()


def datos_json(d):
    """Datos (JSON) de controlcpe/comprobantes (campos vistos en Darwin IA, 02/12/2026).
    ⚠️ SUNAT pone «-» en lo vacío y a veces trae totalIGV = 0 aunque la factura tiene IGV (visto el 03/12/2026): sin XML,
    el IGV se calcula como total − bases (y se avisa en el PDF)."""
    g = lambda k: None if d.get(k) in ("-", "", None) else d.get(k)  # noqa: E731
    items = [{"cant": num(i.get("cantidad")), "um": i.get("unidadMedidaDesc") or i.get("codigoUnidadMedida") or "",
              "cod": "" if i.get("codigoItem") in (None, "-") else i.get("codigoItem"), "desc": limpiar_desc(i.get("descripcion")),
              "vunit": num(i.get("valorVtaUnitario")),
              "punit": num(i.get("precioUnitario")),
              "valor": (num(i.get("cantidad")) or 0) * (num(i.get("valorVtaUnitario")) or 0) if i.get("valorVtaUnitario") is not None else None}
             for i in (g("detalleComprobanteBean") or [])]
    direccion = " - ".join(str(x) for x in [g("nombreCalle"), g("nombreDistrito"), g("nombreProvincia"), g("nombreDepartamento")] if x)
    grav, inaf, exon = num(g("totalGravOner")), num(g("totalInafOner")), num(g("totalValorVentaExonerado"))
    vv = num(g("totalValorVenta"))
    if not grav and not inaf and not exon:
        grav = vv   # sin detalle: todo el valor de venta como gravado
    total = num(g("montoTotalGeneral"))
    otros = sum(num(g(k)) or 0 for k in ("totalISC", "totalOtrosCargos", "totalOtrosTributos")) - (num(g("totalDescuentos")) or 0)
    igv = num(g("totalIGV")) or 0
    igv_calc = False
    if not igv and total:   # 🧾 SUNAT casi nunca trae el IGV (0 en 179 de 190, nov. 2026): total − bases − otros
        dif = round(total - (grav or 0) - (inaf or 0) - (exon or 0) - otros, 2)
        if dif > 0.005:
            igv, igv_calc = dif, True
    rel = []
    for dr in g("documentoRelacionadoBean") or []:
        if isinstance(dr, dict) and dr.get("numeroDocumentoRelacionadoInicial"):
            rel.append(f"{dr.get('desTipoDocuRela') or 'Doc. ' + str(dr.get('tipoDocumentoRelacionado') or '')}: {dr.get('numeroDocumentoRelacionadoInicial')}")
    res = {
        "origen": "datos de SUNAT", "tipo": str(g("tipoComprobante") or "01"), "serie": str(g("serieComprobante") or ""),
        "numero": str(g("numeroComprobante") or ""), "emisor_ruc": str(g("numeroRuc") or ""), "emisor": g("razonSocial") or "",
        "emisor_dir": direccion, "fecha": g("fechaEmision") or "", "vence": g("fechaVencimiento") or "",
        "moneda": g("codigoMoneda") or "", "cli_tipodoc": str(g("tipoDocumentoCliente") or "").lstrip("0") or "0",
        "cli_doc": str(g("numeroDocumentoCliente") or ""), "cliente": g("nombreCliente") or "", "items": items,
        "totales": [("Op. gravadas", grav), ("Op. inafectas", inaf), ("Op. exoneradas", exon),
                    ("Op. gratuitas", num(g("totalValorVentaOperaGratuitas"))), ("Descuentos", num(g("totalDescuentos"))),
                    ("Anticipos", num(g("totalAnticipos"))), ("ISC", num(g("totalISC"))), ("IGV", igv),
                    ("Otros cargos", num(g("totalOtrosCargos"))), ("Otros tributos", num(g("totalOtrosTributos")))],
        "total": total, "hash": "", "referencia": "; ".join(rel), "rel_titulo": "Documentos relacionados",
        "motivo": (lambda t, c: f"{c} · {(MOTIVO_NC if t == '07' else MOTIVO_ND).get(c, '')}".strip(" ·") if t == "07" and c else "")(
            str(g("tipoComprobante") or ""), str(g("subTipoComprobante") or "")),
        "nota": " ".join(str(x) for x in [g("observacion"), g("glosa"), g("montoTotalTexto")] if x)[:300], "qr": "",
        "igv": igv, "igv_calculado": igv_calc, "todos_totales": True,
    }
    # valor de venta de cada línea: el JSON no lo trae. El valor unitario viene redondeado a 2 decimales (2.12 en vez de
    # 2.118644) y multiplicado por la cantidad el error crece; el PRECIO con IGV viene con 5 decimales: si la línea tiene IGV,
    # valor = cantidad × precio ÷ (1 + tasa), con la tasa del comprobante (IGV ÷ gravadas: 18 % o 10 %). Verificado contra el XML.
    tasa = (igv / grav) if igv and grav else 0
    tasa = 0.18 if abs(tasa - 0.18) < 0.005 else 0.10 if abs(tasa - 0.10) < 0.005 else tasa
    for it in items:
        c, pu, vu = it["cant"], it["punit"], it["vunit"]
        if c is None:
            continue
        if pu and tasa and (vu is None or abs(pu - vu) > 0.005):   # línea con IGV
            it["valor"] = c * pu / (1 + tasa)
        elif pu and vu is not None and abs(pu - vu) <= 0.005:   # sin IGV (inafecta / exonerada): precio = valor
            it["valor"] = c * pu
    # Los centavos que no cuadran
    # con el valor de venta total que informa SUNAT se ajustan en la línea más grande (si la diferencia es solo de redondeo).
    for it in items:
        if it["valor"] is not None:
            it["valor"] = round(it["valor"], 2)
    con_valor = [it for it in items if it["valor"] is not None]
    base_lineas = (grav or 0) + (inaf or 0) + (exon or 0)
    if con_valor and base_lineas:
        dif = round(base_lineas - sum(it["valor"] for it in con_valor), 2)
        if dif and abs(dif) <= max(1.0, 0.002 * base_lineas):
            mayor = max(con_valor, key=lambda it: it["valor"])
            mayor["valor"] = round(mayor["valor"] + dif, 2)
    # QR con los datos del JSON (formato SUNAT: RUC|TIPO|SERIE|NÚMERO|IGV|TOTAL|FECHA|TIPO DOC|NÚM DOC|; sin valor resumen: el JSON no lo trae)
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", res["fecha"] or "")
    if res["emisor_ruc"] and res["serie"] and res["numero"]:
        res["qr"] = (f"{res['emisor_ruc']}|{res['tipo']}|{res['serie']}|{res['numero']}|{igv:.2f}|{(total or 0):.2f}|"
                     f"{m.group(3) + '-' + m.group(2) + '-' + m.group(1) if m else res['fecha']}|{res['cli_tipodoc']}|{res['cli_doc']}|")
    return res

# --------------------------------------------------------------------------------------------- PDF


def dinero(v):
    return "" if v is None else f"{v:,.2f}"


def armar_pdf(d):
    from reportlab.graphics import renderPDF
    from reportlab.graphics.barcode.qr import QrCodeWidget
    from reportlab.graphics.shapes import Drawing
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=12 * mm, bottomMargin=14 * mm,
                            title=f"{d['serie']}-{d['numero']}", author=d["emisor"][:60])
    p = ParagraphStyle("p", fontName="Helvetica", fontSize=8, leading=10)
    pb = ParagraphStyle("pb", parent=p, fontName="Helvetica-Bold", fontSize=10, leading=12)
    pc = ParagraphStyle("pc", parent=p, alignment=1)
    esc = lambda s: str(s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")  # noqa: E731
    caja = Table([[Paragraph(f"<b>R.U.C. {esc(d['emisor_ruc'])}</b>", pc)],
                  [Paragraph(f"<b>{NOMBRE_TIPO.get(d['tipo'], 'COMPROBANTE ' + esc(d['tipo']))}</b>", pc)],
                  [Paragraph(f"<b>{esc(d['serie'])} - {esc(d['numero'])}</b>", pc)]], colWidths=[62 * mm])
    caja.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 1, colors.black), ("TOPPADDING", (0, 0), (-1, -1), 4)]))
    cab = Table([[[Paragraph(esc(d["emisor"]), pb), Paragraph(esc(d["emisor_dir"]), p)], caja]], colWidths=[118 * mm, 64 * mm])
    cab.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
    tdoc = {"6": "RUC", "1": "DNI", "4": "C.E.", "7": "Pasaporte", "0": "Doc."}.get(d["cli_tipodoc"], "Doc.")
    cli = Table([[Paragraph(f"<b>Cliente:</b> {esc(d['cliente'])}", p), Paragraph(f"<b>Fecha de emisión:</b> {esc(d['fecha'])}", p)],
                 [Paragraph(f"<b>{tdoc}:</b> {esc(d['cli_doc'])}", p), Paragraph(f"<b>Moneda:</b> {esc(d['moneda'])}"
                                                                               + (f" · <b>Vence:</b> {esc(d['vence'])}" if d["vence"] else ""), p)]]
                + ([[Paragraph(f"<b>Motivo de la nota:</b> {esc(d['motivo'])}", p), ""]] if d.get("motivo") else [])
                + ([[Paragraph(f"<b>{esc(d.get('rel_titulo') or 'Documento que modifica')}:</b> {esc(d['referencia'])}", p), ""]] if d["referencia"] else []),
                colWidths=[118 * mm, 64 * mm])
    cli.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.5, colors.grey), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    filas = [["Cant.", "U.M.", "Código", "Descripción", "V. unit.", "P. unit.", "Valor venta"]]
    for it in d["items"]:
        filas.append([dinero(it["cant"]).rstrip("0").rstrip(".") if it["cant"] is not None else "", Paragraph(esc(it["um"]), p), Paragraph(esc(it["cod"]), p),
                      Paragraph(esc(it["desc"]), p), dinero(it["vunit"]), dinero(it["punit"]), dinero(it["valor"])])
    det = Table(filas, colWidths=[14 * mm, 18 * mm, 18 * mm, 72 * mm, 20 * mm, 20 * mm, 20 * mm], repeatRows=1)
    det.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 7.5), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 7.5),
                             ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E8EAF6")), ("GRID", (0, 0), (-1, -1), 0.3, colors.grey),
                             ("ALIGN", (4, 1), (-1, -1), "RIGHT"), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    # como el formato habitual (y Darwin IA): con los datos del JSON se muestran TODOS los totales, aunque estén en 0.00
    tot = ([[k, dinero(v or 0)] for k, v in d["totales"]] if d.get("todos_totales") else [[k, dinero(v)] for k, v in d["totales"] if v]) \
        + [["IMPORTE TOTAL " + (d["moneda"] or ""), dinero(d["total"])]]
    ttot = Table(tot, colWidths=[42 * mm, 26 * mm])
    ttot.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 8), ("FONT", (0, -1), (-1, -1), "Helvetica-Bold", 9),
                              ("TOPPADDING", (0, 0), (-1, -2), 0.5), ("BOTTOMPADDING", (0, 0), (-1, -2), 0.5),
                              ("ALIGN", (1, 0), (1, -1), "RIGHT"), ("LINEABOVE", (0, -1), (-1, -1), 0.8, colors.black)]))
    izq = [Paragraph(esc(d["nota"]), p)] if d["nota"] else []
    if d["qr"] and os.environ.get("CON_QR", "").lower() == "si":   # 09/12/2026: sin QR, como Darwin IA (CON_QR=si lo vuelve a poner)
        w = QrCodeWidget(d["qr"])
        b = w.getBounds()
        dib = Drawing(28 * mm, 28 * mm, transform=[28 * mm / (b[2] - b[0]), 0, 0, 28 * mm / (b[3] - b[1]), 0, 0])
        dib.add(w)
        izq = [dib] + izq
    pie = Table([[izq, ttot]], colWidths=[112 * mm, 70 * mm])
    pie.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
    # (03/12/2026: sin leyenda al pie, a pedido; el valor resumen del XML, si se usó «mixto», va igual en letra chica)
    fin = [Spacer(1, 4 * mm), Paragraph(f"<i>Valor resumen (hash): {esc(d['hash'])}</i>",
                                         ParagraphStyle("l", parent=p, fontSize=7, textColor=colors.grey))] if d["hash"] else []
    doc.build([cab, Spacer(1, 4 * mm), cli, Spacer(1, 4 * mm), det, Spacer(1, 4 * mm), pie] + fin)
    return buf.getvalue()

# --------------------------------------------------------------------------------------------- principal


def main():
    facturas, periodo = sys.argv[1], sys.argv[2]
    ruc = os.environ["RUC"]
    paralelo = int(os.environ.get("PARALELO") or 8)
    t0 = time.time()
    filas = []
    for f in csv.DictReader(open(facturas, encoding="utf-8")):
        tp = TIPOS.get((f.get("tipo") or "").strip())
        if tp:
            filas.append((f["ruc_emisor"].strip(), tp[0], tp[1], f["serie"].strip(), f["numero"].strip()))
    ini = bot({"accion": "cpr_inicio"})
    DRV["token"] = ini["drive"]
    print(f"::add-mask::{DRV['token']}")
    nombre = (ini.get("nombres") or {}).get(ruc) or ruc
    c_emp = carpeta(f"{nombre} ({ruc})", ini["raiz"])
    c_mes = carpeta(f"Compras {periodo}", carpeta(periodo[:4], c_emp))
    hay = listar(c_mes)
    TK["t"] = token()
    print(f"{len(filas)} comprobantes de compra en el SIRE de {periodo} · {sum(1 for x in hay if x.endswith('.pdf'))} PDF ya estaban en Drive")

    def uno(c):
        ru, cod, pal, se, nu = c
        base = f"{ru}-{cod}-{se}-{nu}"
        r = {"comprobante": base, "xml": "ya estaba" if base + ".xml" in hay else "", "json": "ya estaba" if base + ".json" in hay else "",
             "pdf": "ya estaba" if base + ".pdf" in hay and not REHACER else ""}
        if r["xml"] and r["json"] and r["pdf"]:
            return r
        x = j = None
        if not r["xml"] or (not r["pdf"] and FUENTE != "json"):   # en «json» el XML solo se baja para guardarlo, no para el PDF
            e, b = sunat(f"{CPE}/consultaxml/{base}")
            if e == "ok":
                try:
                    x = xml_de_zip(b)
                except Exception:  # noqa: BLE001
                    x = None
                if x and not r["xml"]:
                    subir(c_mes, base + ".xml", x, "application/xml")
                    r["xml"] = "nuevo"
            if not r["xml"]:
                r["xml"] = "SUNAT no lo tiene" if e == "no-existe" else ("ZIP sin XML" if e == "ok" else "falló: " + e)
        if not r["json"] or not r["pdf"]:   # 🧾 el PDF se arma con los DATOS (JSON), como Darwin IA
            e, b = sunat(f"{CPE}/comprobantes/{PALABRA_OK.get(cod, pal)}/{ru}-{se}-{nu}")
            if e == "no-existe" and cod in ("07", "08") and cod not in PALABRA_OK:   # 🔎 buscar el nombre de la nota
                pistas = []
                try:   # el nombre que la consulta del XML le da al archivo y al documento (sin mostrar RUC, serie ni número)
                    req = urllib.request.Request(f"{CPE}/consultaxml/{base}", headers={"Authorization": "Bearer " + TK["t"], "User-Agent": UA})
                    with urllib.request.urlopen(req, timeout=60) as rr:
                        cd, zb = rr.headers.get("Content-Disposition", ""), rr.read()
                    with zipfile.ZipFile(io.BytesIO(zb)) as z:
                        nombres_zip = z.namelist()
                    xx = xml_de_zip(zb)
                    raiz = _l(ET.fromstring(xx).tag) if xx else ""
                    tapar = lambda t: re.sub(r"[A-Z]\w{3}-\d+", "SERIE-NUM", re.sub(r"\d{11}", "RUC", t))  # noqa: E731
                    print(f"   🔎 nota tipo {cod}: archivo «{tapar(cd)}» · dentro del ZIP {[tapar(n) for n in nombres_zip]} · documento «{raiz}»")
                    if raiz:
                        pistas = [raiz, raiz.lower(), raiz[0].lower() + raiz[1:]]
                    m = re.search(r'filename="?([^";]+)', cd)
                    if m:
                        pistas += [x for x in re.split(r"[-_.]", tapar(m.group(1))) if x.isalpha() and x not in ("RUC", "SERIE", "NUM", "zip", "xml")]
                except Exception as ex:  # noqa: BLE001
                    print(f"   🔎 nota tipo {cod}: no se pudo ver el XML ({type(ex).__name__})")
                for p2 in pistas + [v for v in VARIANTES_NOTA if v not in pistas]:
                    for forma, idd in (("RUC-SERIE-NUM", f"{ru}-{se}-{nu}"), ("RUC-TIPO-SERIE-NUM", f"{ru}-{cod}-{se}-{nu}"),
                                       ("RUC-F7/F8-SERIE-NUM", f"{ru}-{'F7' if cod == '07' else 'F8'}-{se}-{nu}")):
                        e2, b2 = sunat(f"{CPE}/comprobantes/{p2}/{idd}", intentos=1)
                        if e2 == "ok":
                            print(f"   🔎 nota tipo {cod}: responde con la palabra «{p2}» y el número como {forma}")
                            if forma == "RUC-SERIE-NUM":
                                PALABRA_OK[cod] = p2
                            e, b = e2, b2
                            break
                    if e == "ok":
                        break
                else:
                    print(f"   🔎 nota tipo {cod}: ninguna de las {len(set(pistas) | set(VARIANTES_NOTA))} palabras × 3 formas respondió")
            if e == "ok":
                try:
                    j = json.loads(b)
                    perfilar(j)
                except Exception:  # noqa: BLE001
                    j = None
                if j is not None and not r["json"]:
                    subir(c_mes, base + ".json", json.dumps(j, ensure_ascii=False, indent=1).encode(), "application/json")
                    r["json"] = "nuevo"
            if not r["json"]:
                r["json"] = "SUNAT no lo tiene" if e == "no-existe" else "falló: " + e
        if not r["pdf"]:
            try:
                # 03/12/2026: primero los DATOS (JSON) de SUNAT; del XML se toman el código QR y el valor resumen (el JSON no
                # los trae). Sin JSON, todo desde el XML.
                if FUENTE == "json":   # 🧾 PURO JSON: nada del XML
                    d = datos_json(j) if j else None
                    if not d:
                        r["pdf"] = "sin datos JSON (no se armó)"
                        return r
                elif j:
                    d = datos_json(j)
                    if x:   # el XML es el comprobante oficial: de ahí los montos exactos, el QR y el valor resumen
                        dx = datos_xml(x)
                        d["qr"], d["hash"] = dx["qr"], dx["hash"]
                        d["vence"] = d["vence"] or dx["vence"]
                        d["totales"], d["total"] = dx["totales"], dx["total"] if dx["total"] is not None else d["total"]
                        d["nota"] = d["nota"].replace(" · IGV calculado (total − valor de venta): SUNAT lo informó en 0.", "")
                        if len(dx["items"]) == len(d["items"]):
                            for a, b in zip(d["items"], dx["items"]):
                                a["valor"] = b["valor"] if b["valor"] is not None else a["valor"]
                                a["vunit"] = b["vunit"] if b["vunit"] is not None else a["vunit"]
                                a["punit"] = a["punit"] if a["punit"] is not None else b["punit"]
                else:
                    d = datos_xml(x) if x else None
                if d and VALIDAR and FUENTE == "json" and j:   # 🔎 ¿lo que sale del JSON coincide con el XML oficial? (solo se cuenta)
                    ex, bx = sunat(f"{CPE}/consultaxml/{base}")
                    if ex == "ok":
                        try:
                            dx = datos_xml(xml_de_zip(bx))
                            igv_x = next((v for k, v in dx["totales"] if k.startswith("IGV")), 0) or 0
                            with CANDADO:
                                VALID["n"] += 1
                                VALID["total"] += abs((d["total"] or 0) - (dx["total"] or 0)) < 0.01
                                VALID["igv"] += abs((d["igv"] or 0) - igv_x) < 0.01
                                if d["igv_calculado"]:
                                    VALID["igv_calc_n"] += 1
                                    VALID["igv_calc_ok"] += abs((d["igv"] or 0) - igv_x) < 0.01
                                VALID["items_n"] += 1
                                VALID["items"] += len(d["items"]) == len(dx["items"])
                                VALID["valor"] += abs(sum(i["valor"] or 0 for i in d["items"]) - sum(i["valor"] or 0 for i in dx["items"])) < 0.05
                                if len(d["items"]) == len(dx["items"]):   # línea por línea
                                    for a, b in zip(d["items"], dx["items"]):
                                        VALID["lineas"] += 1
                                        VALID["lineas_ok"] += a["valor"] is not None and b["valor"] is not None and abs(a["valor"] - b["valor"]) < 0.015
                        except Exception:  # noqa: BLE001
                            pass
                if d:
                    subir(c_mes, base + ".pdf", armar_pdf(d), "application/pdf", hay.get(base + ".pdf") if REHACER else None)
                    r["pdf"] = "armado solo con JSON" if FUENTE == "json" else ("armado desde " + ("datos (JSON)" + (" + QR del XML" if x else "") if j else "XML"))
                else:
                    r["pdf"] = "sin datos para armarlo"
            except Exception as e:  # noqa: BLE001
                r["pdf"] = "no se pudo armar (" + type(e).__name__ + ")"
        return r

    with ThreadPoolExecutor(max_workers=paralelo) as ex:
        res = list(ex.map(uno, filas))

    # resumen.csv del mes (en Drive, privado): se conserva lo anterior y se actualiza lo de hoy
    previo = {}
    if "resumen.csv" in hay:
        try:
            t = drive("GET", f"https://www.googleapis.com/drive/v3/files/{hay['resumen.csv']}?alt=media&supportsAllDrives=true")
            for f in csv.DictReader(io.StringIO(t.decode("utf-8-sig") if isinstance(t, bytes) else "")):
                previo[f["comprobante"]] = f
        except Exception:  # noqa: BLE001
            pass
    for r in res:
        anterior = previo.get(r["comprobante"], {})
        previo[r["comprobante"]] = {k: (anterior.get(k) if r[k] == "ya estaba" and anterior.get(k) else r[k]) for k in r}
    out = io.StringIO()
    w = csv.DictWriter(out, fieldnames=["comprobante", "xml", "json", "pdf"])
    w.writeheader()
    w.writerows(sorted(previo.values(), key=lambda x: x["comprobante"]))
    subir(c_mes, "resumen.csv", out.getvalue().encode("utf-8-sig"), "text/csv", hay.get("resumen.csv"))

    def cuenta(k):
        c = {}
        for r in res:
            v = r[k].split(" (")[0] if r[k].startswith("no se pudo") else (r[k][:7] if r[k].startswith("falló") else r[k])
            c[v] = c.get(v, 0) + 1
        return ", ".join(f"{v}: {n}" for v, n in sorted(c.items(), key=lambda kv: -kv[1]))
    if PERFIL["n"]:   # 🔎 estructura del JSON (para el registro: solo nombres de campos, cuántos vienen llenos / en cero, y códigos)
        n = PERFIL["n"]
        print(f"\n🔎 Estructura del JSON ({n} respuestas):")
        print("   Campos (llenos / en cero): " + ", ".join(f"{k} {PERFIL['campos'].get(k, 0)}/{PERFIL['cero'].get(k, 0)}"
                                                     for k in sorted(set(PERFIL["campos"]) | set(PERFIL["cero"]))))
        print("   Ítems (veces lleno): " + ", ".join(f"{k} {v}" for k, v in sorted(PERFIL["items"].items())))
        print("   Documentos relacionados (veces lleno): " + (", ".join(f"{k} {v}" for k, v in sorted(PERFIL["rel"].items())) or "ninguno"))
        print("   Códigos: " + " · ".join(f"{k}: {v}" for k, v in PERFIL["codigos"].items()))
    if VALID["n"]:
        v = VALID
        print(f"\n🔎 JSON vs XML oficial ({v['n']} comprobantes con los dos): total igual {v['total']} · IGV igual {v['igv']} "
              f"(de ellos calculado: {v['igv_calc_ok']} de {v['igv_calc_n']} bien) · mismos ítems {v['items']} · suma valor de venta igual {v['valor']}"
              f" · valor de cada línea igual {v['lineas_ok']} de {v['lineas']}")
    seg = int(time.time() - t0)
    txt = (f"### 🧾 {periodo} · {len(res)} comprobantes · {seg} s\n"
           f"- XML: {cuenta('xml')}\n- JSON: {cuenta('json')}\n- PDF: {cuenta('pdf')}\n")
    print(txt)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(txt + "\n")
    try:
        bot({"accion": "cpr_fin", "empresa": f"{ruc} {periodo}", "seg": seg,
             "resumen": f"{len(res)} comprobantes · XML {cuenta('xml')} · JSON {cuenta('json')} · PDF {cuenta('pdf')}"}, intentos=2)
    except Exception:  # noqa: BLE001
        pass


if __name__ == "__main__":
    main()
