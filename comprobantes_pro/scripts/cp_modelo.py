"""⚡ Kontaflux — modelo de datos: SIRE + JSON + XML → un «registro» por comprobante (lo que va a la hoja) y los datos
del PDF. Es el MISMO formato que arma el motor de Apps Script (CP_Modelo.js): la hoja no sabe quién lo bajó.

Fuente de cada dato (la mejor disponible):
  · montos, fechas, proveedor, tipo de cambio, documento modificado, marca de detracción → SIRE (lo oficial del registro)
  · productos (cantidad, unidad, precios, valor)                                    → JSON de SUNAT (si no, del XML)
  · detracción (% , monto, código del bien, cuenta), forma de pago, cuotas, motivo   → XML (el JSON no los trae)
"""
import re
import xml.etree.ElementTree as ET

NOMBRE_TIPO = {"01": "FACTURA ELECTRÓNICA", "03": "BOLETA DE VENTA ELECTRÓNICA", "04": "LIQUIDACIÓN DE COMPRA ELECTRÓNICA",
               "07": "NOTA DE CRÉDITO ELECTRÓNICA", "08": "NOTA DE DÉBITO ELECTRÓNICA"}
CORTO_TIPO = {"01": "Factura", "03": "Boleta", "04": "Liquidación", "07": "N. crédito", "08": "N. débito", "14": "Serv. público",
              "02": "Rec. honorarios", "12": "Ticket", "50": "DUA", "00": "Otro"}
MOTIVO_NC = {"01": "Anulación de la operación", "02": "Anulación por error en el RUC", "03": "Corrección por error en la descripción",
             "04": "Descuento global", "05": "Descuento por ítem", "06": "Devolución total", "07": "Devolución por ítem",
             "08": "Bonificación", "09": "Disminución en el valor", "10": "Otros conceptos",
             "11": "Ajustes de operaciones de exportación", "12": "Ajustes afectos al IVAP",
             "13": "Corrección del monto pendiente de pago o de las fechas de pago"}
MOTIVO_ND = {"01": "Intereses por mora", "02": "Aumento en el valor", "03": "Penalidades / otros conceptos",
             "11": "Ajustes de operaciones de exportación", "12": "Ajustes afectos al IVAP"}
BIEN_DET = {"001": "Azúcar y melaza", "003": "Alcohol etílico", "004": "Recursos hidrobiológicos", "005": "Maíz amarillo duro",
            "007": "Caña de azúcar", "008": "Madera", "009": "Arena y piedra", "010": "Residuos y desechos", "011": "Bienes gravados (renuncia exon.)",
            "012": "Intermediación laboral y tercerización", "013": "Animales vivos", "014": "Carnes y despojos", "015": "Abonos, cueros y pieles",
            "016": "Aceite de pescado", "017": "Harina y polvo de pescado", "019": "Arrendamiento de bienes", "020": "Mantenimiento y reparación",
            "021": "Movimiento de carga", "022": "Otros servicios empresariales", "023": "Leche", "024": "Comisión mercantil",
            "025": "Fabricación por encargo", "026": "Servicio de transporte de personas", "027": "Transporte de carga",
            "030": "Contratos de construcción", "031": "Oro gravado", "032": "Páprika y otros capsicum", "034": "Minerales metálicos no auríferos",
            "035": "Bienes exonerados del IGV", "036": "Oro y minerales exonerados", "037": "Demás servicios gravados", "039": "Minerales no metálicos",
            "040": "Bien inmueble gravado", "041": "Plomo", "044": "Servicio de beneficio de minerales", "045": "Minerales de oro concentrados"}


def num(v):
    try:
        return float(str(v).replace(",", "").strip())
    except (TypeError, ValueError):
        return None


def iso(f):
    """dd/mm/aaaa o aaaa-mm-dd → aaaa-mm-dd ('' si no hay)."""
    f = str(f or "").strip()
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", f)
    if m:
        return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", f)
    return m.group(0) if m else ""


def dmy(f):
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", f or "")
    return f"{m.group(3)}/{m.group(2)}/{m.group(1)}" if m else (f or "")


def tipo2(t):
    t = re.sub(r"\D", "", str(t or ""))
    return ("0" + t.lstrip("0"))[-2:] if t else "00"


def numero_limpio(n):
    n = str(n or "").strip()
    return str(int(n)) if n.isdigit() else n


def clave(ruc, tipo, serie, numero):
    return f"{ruc}-{tipo}-{serie}-{numero_limpio(numero)}"


def limpiar_desc(t):
    """Quita los «@@», códigos de barras y «2 X 32.00» que algunos emisores meten en la descripción."""
    t = re.sub(r"\s+", " ", str(t or "")).strip()
    if "@@" not in t:
        return t
    partes = [x.strip() for x in t.split("@@") if x.strip()]
    buenas = [x for x in partes if re.search(r"[A-Za-zÁÉÍÓÚÑáéíóúñ]", x) and not re.fullmatch(r"[\d.,]+\s*[xX]\s*[\d.,]+", x)]
    return " ".join(buenas) or t.replace("@@", " ").strip()


# ============================================================================================ SIRE
def _c(f, *pat):
    for p in pat:
        rx = re.compile(p, re.I)
        for k, v in f.items():
            if rx.search(k):
                return (v or "").strip()
    return ""


def de_sire(f, periodo, libro="compra", ruc_propio=""):
    """Fila del TXT del SIRE (compras o ventas) → registro base. En ventas el emisor es la propia empresa y
    «ruc»/«nombre» son del cliente; en compras el emisor es el proveedor (ruc). r["emisor"] = quien emite."""
    venta = libro == "venta"
    t = tipo2(_c(f, r"^tipo cp"))
    serie, numero = _c(f, r"^serie del cdp", r"^serie"), numero_limpio(_c(f, r"^nro cp o doc", r"^nro cp"))
    ruc = re.sub(r"\D", "", _c(f, r"^nro doc identidad"))
    if venta:
        base = (num(_c(f, r"^bi gravada$")) or 0) + (num(_c(f, r"^bi grav ivap")) or 0) - abs(num(_c(f, r"^dscto bi")) or 0)
        igv = (num(_c(f, r"^igv / ipm$")) or 0) + (num(_c(f, r"^ivap$")) or 0) - abs(num(_c(f, r"^dscto igv")) or 0)
        nograv = sum(num(_c(f, p)) or 0 for p in (r"^valor facturado export", r"^mto exonerado", r"^mto inafecto"))
    else:
        base = sum(num(_c(f, p)) or 0 for p in (r"^bi gravado dg$", r"^bi gravado dgng", r"^bi gravado dng"))
        igv = sum(num(_c(f, p)) or 0 for p in (r"^igv / ipm dg$", r"^igv / ipm dgng", r"^igv / ipm dng"))
        nograv = num(_c(f, r"^valor adq")) or 0
    otros = sum(num(_c(f, p)) or 0 for p in (r"^isc$", r"^icbper", r"^otros trib"))
    total = num(_c(f, r"^total cp")) or 0
    moneda = (_c(f, r"^moneda") or "PEN").upper()
    tc = num(_c(f, r"^tipo de cambio")) or (1.0 if moneda == "PEN" else None)
    signo = -1 if t == "07" and total > 0 else 1   # la nota de crédito resta
    if t == "07" and total < 0:   # ventas: SUNAT ya trae la nota en negativo; se dejan las partes con el mismo signo
        base, igv, nograv, otros = -abs(base), -abs(igv), -abs(nograv), -abs(otros)
    emisor = ruc_propio if venta else ruc
    r = {
        "clave": clave(emisor, t, serie, numero), "periodo": periodo, "fecha": iso(_c(f, r"^fecha de emisi")),
        "vence": iso(_c(f, r"^fecha vcto")), "tipo": t, "serie": serie, "numero": numero, "ruc": ruc, "emisor": emisor,
        "libro": libro, "nombre": _c(f, r"^apellidos nombres/"), "moneda": moneda, "tc": tc,
        "base": round(signo * base, 2), "igv": round(signo * igv, 2), "nograv": round(signo * nograv, 2),
        "otros": round(signo * otros, 2), "total": round(signo * total, 2),
        "det_marca": (not venta) and _c(f, r"^detrac").upper() == "D", "est_sire": _c(f, r"^est\. comp"), "car": _c(f, r"^car sunat"),
        "mod": None, "productos": [], "obs": [],
    }
    # 💱 compras: el TXT del SIRE ya trae el total en soles aunque la factura sea en dólares (comprobado 17/12/2026, 25 de 25)
    r["total_pen"] = round(r["total"] * (tc or 1), 2) if moneda != "PEN" and venta else r["total"]
    # 🧮 liquidación de IGV: cada importe del SIRE por separado (en soles, como lo trae SUNAT; la nota de crédito resta)
    def L(*pat):
        v = num(_c(f, *pat)) or 0
        return round(-abs(v) if t == "07" else v, 2)
    if venta:
        r["liq"] = {"exp": L(r"^valor facturado export"), "bi": L(r"^bi gravada$"), "dbi": -abs(num(_c(f, r"^dscto bi")) or 0),
                    "igv": L(r"^igv / ipm$"), "digv": -abs(num(_c(f, r"^dscto igv")) or 0), "exo": L(r"^mto exonerado"),
                    "inaf": L(r"^mto inafecto"), "isc": L(r"^isc$"), "bivap": L(r"^bi grav ivap"), "ivap": L(r"^ivap$"),
                    "icb": L(r"^icbper"), "otros": L(r"^otros trib"), "total": L(r"^total cp")}
    else:
        r["liq"] = {"bdg": L(r"^bi gravado dg$"), "idg": L(r"^igv / ipm dg$"), "bdgng": L(r"^bi gravado dgng"),
                    "idgng": L(r"^igv / ipm dgng"), "bdng": L(r"^bi gravado dng"), "idng": L(r"^igv / ipm dng"),
                    "ng": L(r"^valor adq"), "isc": L(r"^isc$"), "icb": L(r"^icbper"), "otros": L(r"^otros trib"),
                    "total": L(r"^total cp")}
    if venta and moneda != "PEN" and tc:   # ventas: sin comprobar todavía (las ventas revisadas eran todas en soles); se deja como estaba
        r["liq"] = {k: round(v * tc, 2) for k, v in r["liq"].items()}
    # compras: comprobado (17/12/2026, 25 de 25 facturas en dólares contra el JSON de SUNAT) que el TXT del SIRE YA trae los
    # importes EN SOLES aunque la factura sea en dólares: NO se vuelven a multiplicar por el tipo de cambio.
    if t in ("07", "08"):
        ms, mn = _c(f, r"^serie cp modificado"), numero_limpio(_c(f, r"^nro cp modificado"))
        if ms or mn:
            r["mod"] = {"tipo": tipo2(_c(f, r"^tipo cp modificado")), "serie": ms, "numero": mn,
                        "fecha": iso(_c(f, r"^fecha emisi.n doc modificado"))}
            r["mod"]["clave"] = clave(emisor, r["mod"]["tipo"], ms, mn)
    return r


# ============================================================================================ JSON (controlcpe)
def de_json(d):
    """Datos para el PDF y los productos, desde el JSON de SUNAT (IGV y valor por línea calculados: ver notas)."""
    g = lambda k: None if d.get(k) in ("-", "", None) else d.get(k)  # noqa: E731
    items = [{"cant": num(i.get("cantidad")), "um": i.get("unidadMedidaDesc") or i.get("codigoUnidadMedida") or "",
              "umc": i.get("codigoUnidadMedida") or "",
              "cod": "" if i.get("codigoItem") in (None, "-") else str(i.get("codigoItem")), "desc": limpiar_desc(i.get("descripcion")),
              "vu": num(i.get("valorVtaUnitario")), "pu": num(i.get("precioUnitario")), "valor": None}
             for i in (g("detalleComprobanteBean") or [])]
    grav, inaf, exon = num(g("totalGravOner")), num(g("totalInafOner")), num(g("totalValorVentaExonerado"))
    if not grav and not inaf and not exon:
        grav = num(g("totalValorVenta"))
    total = num(g("montoTotalGeneral"))
    otros = sum(num(g(k)) or 0 for k in ("totalISC", "totalOtrosCargos", "totalOtrosTributos")) - (num(g("totalDescuentos")) or 0)
    igv = num(g("totalIGV")) or 0
    if not igv and total:   # SUNAT casi nunca trae el IGV en el JSON: total − bases − otros (verificado contra el XML)
        dif = round(total - (grav or 0) - (inaf or 0) - (exon or 0) - otros, 2)
        igv = dif if dif > 0.005 else 0
    # valor de cada línea = cantidad × precio ÷ (1 + tasa) (el valor unitario del JSON viene redondeado); centavos a la mayor
    tasa = igv / grav if igv and grav else 0
    tasa = 0.18 if abs(tasa - 0.18) < 0.005 else 0.10 if abs(tasa - 0.10) < 0.005 else tasa
    for it in items:
        c, pu, vu = it["cant"], it["pu"], it["vu"]
        if c is None:
            continue
        if pu and tasa and (vu is None or abs(pu - vu) > 0.005):
            it["valor"] = c * pu / (1 + tasa)
        elif pu and vu is not None and abs(pu - vu) <= 0.005:
            it["valor"] = c * pu
        elif vu is not None:
            it["valor"] = c * vu
        if it["valor"] is not None:
            it["valor"] = round(it["valor"], 2)
    con = [it for it in items if it["valor"] is not None]
    base = (grav or 0) + (inaf or 0) + (exon or 0)
    if con and base:
        dif = round(base - sum(it["valor"] for it in con), 2)
        if dif and abs(dif) <= max(1.0, 0.002 * base):
            m = max(con, key=lambda it: it["valor"])
            m["valor"] = round(m["valor"] + dif, 2)
    rel = [f"{x.get('desTipoDocuRela') or 'Doc.'}: {x.get('numeroDocumentoRelacionadoInicial')}"
           for x in (g("documentoRelacionadoBean") or []) if isinstance(x, dict) and x.get("numeroDocumentoRelacionadoInicial")]
    t = str(g("tipoComprobante") or "")
    sub = str(g("subTipoComprobante") or "")
    return {
        "tipo": t, "serie": str(g("serieComprobante") or ""), "numero": str(g("numeroComprobante") or ""),
        "emisor_ruc": str(g("numeroRuc") or ""), "emisor": g("razonSocial") or "", "comercial": g("razonComercial") or "",
        "emisor_dir": " - ".join(str(x) for x in [g("nombreCalle"), g("nombreDistrito"), g("nombreProvincia"), g("nombreDepartamento")] if x),
        "fecha": iso(g("fechaEmision")), "vence": iso(g("fechaVencimiento")), "moneda": g("codigoMoneda") or "",
        "cli_tipodoc": str(g("tipoDocumentoCliente") or "").lstrip("0") or "0", "cli_doc": str(g("numeroDocumentoCliente") or ""),
        "cliente": g("nombreCliente") or "", "items": items, "total": total, "igv": igv,
        "totales": [("Op. gravadas", grav), ("Op. inafectas", inaf), ("Op. exoneradas", exon),
                    ("Op. gratuitas", num(g("totalValorVentaOperaGratuitas"))), ("Descuentos", num(g("totalDescuentos"))),
                    ("Anticipos", num(g("totalAnticipos"))), ("ISC", num(g("totalISC"))), ("IGV", igv),
                    ("Otros cargos", num(g("totalOtrosCargos"))), ("Otros tributos", num(g("totalOtrosTributos")))],
        "referencia": "; ".join(rel),
        "motivo": f"{sub} · {MOTIVO_NC.get(sub, '')}".strip(" ·") if t == "07" and sub else "",
        "nota": " ".join(str(x) for x in [g("observacion"), g("glosa")] if x)[:400], "son": g("montoTotalTexto") or "",
    }


# ============================================================================================ XML (UBL 2.1)
def _l(tag):
    return tag.rsplit("}", 1)[-1]


def _h(e, *ruta):
    for n in ruta:
        if e is None:
            return None
        e = next((c for c in list(e) if _l(c.tag) == n), None)
    return e


def _hs(e, n):
    return [c for c in (list(e) if e is not None else []) if _l(c.tag) == n]


def _t(e, *ruta):
    x = _h(e, *ruta)
    return (x.text or "").strip() if x is not None and x.text else ""


def de_xml(x):
    """Lo que el JSON no trae: detracción, forma de pago y cuotas, motivo y documento de la nota, valor resumen (hash), y los
    productos por si no hubo JSON."""
    raiz = ET.fromstring(x)
    out = {"det": None, "forma": "", "cuotas": [], "motivo": "", "ref": "", "hash": "", "items": [], "total": None, "igv": None,
           "moneda": _t(raiz, "DocumentCurrencyCode"), "fecha": _t(raiz, "IssueDate"), "vence": _t(raiz, "DueDate"),
           "son": next((n.text.strip() for n in _hs(raiz, "Note") if n.get("languageLocaleID") == "1000" and n.text), "")}
    det = {}
    for pt in _hs(raiz, "PaymentTerms"):
        ident = _t(pt, "ID").lower()
        if ident.startswith("detrac"):
            det.update(cod=_t(pt, "PaymentMeansID"), pct=num(_t(pt, "PaymentPercent")), monto=num(_t(pt, "Amount")))
        elif ident == "formapago":
            medio = _t(pt, "PaymentMeansID")
            if medio.lower().startswith("cuota"):
                out["cuotas"].append({"n": medio, "monto": num(_t(pt, "Amount")), "fecha": _t(pt, "PaymentDueDate")})
            elif medio:
                out["forma"] = "Crédito" if medio.lower().startswith("cred") else "Contado" if medio.lower().startswith("cont") else medio
    for pm in _hs(raiz, "PaymentMeans"):
        if _t(pm, "ID").lower().startswith("detrac"):
            det["cuenta"] = _t(pm, "PayeeFinancialAccount", "ID")
            det["medio"] = _t(pm, "PaymentMeansCode")
    if det:
        out["det"] = det
    dr = _h(raiz, "DiscrepancyResponse")
    if dr is not None:
        out["motivo"] = " · ".join(v for v in [_t(dr, "ResponseCode"), _t(dr, "Description")] if v)
        out["ref"] = _t(dr, "ReferenceID")
    out["hash"] = next((e.text.strip() for e in raiz.iter() if _l(e.tag) == "DigestValue" and e.text), "")
    tt = _h(raiz, "TaxTotal")
    out["igv"] = num(_t(tt, "TaxAmount")) if tt is not None else None
    mt = _h(raiz, "LegalMonetaryTotal")
    if mt is None:
        mt = _h(raiz, "RequestedMonetaryTotal")
    out["total"] = num(_t(mt, "PayableAmount")) if mt is not None else None
    for ln in [c for c in list(raiz) if _l(c.tag) in ("InvoiceLine", "CreditNoteLine", "DebitNoteLine")]:
        cant = None
        for q in ("InvoicedQuantity", "CreditedQuantity", "DebitedQuantity"):
            if _h(ln, q) is not None:
                cant = _h(ln, q)
                break
        pu = None
        for alt in _hs(_h(ln, "PricingReference"), "AlternativeConditionPrice"):
            if _t(alt, "PriceTypeCode") == "01":
                pu = num(_t(alt, "PriceAmount"))
        item = _h(ln, "Item")
        # IGV de la línea (tributo 1000) y su tipo de afectación (catálogo 07: 10 gravado, 20 exonerado, 30 inafecto…)
        l_igv, l_tipo = None, ""
        for st in _hs(_h(ln, "TaxTotal"), "TaxSubtotal"):
            cat = _h(st, "TaxCategory")
            esquema, cod = _t(cat, "TaxScheme", "ID"), _t(cat, "TaxExemptionReasonCode")
            if esquema in ("1000", "1016"):   # IGV / IVAP: manda su código
                l_igv, l_tipo = num(_t(st, "TaxAmount")), cod or l_tipo
            elif cod and not l_tipo and esquema != "2000":   # exonerado / inafecto / gratuito / exportación (no ISC)
                l_tipo = cod
        out["items"].append({"tigv": l_tipo, "igv": l_igv,"cant": num(cant.text if cant is not None else ""), "um": cant.get("unitCode", "") if cant is not None else "",
                             "umc": cant.get("unitCode", "") if cant is not None else "",
                             "cod": _t(item, "SellersItemIdentification", "ID"),
                             "desc": limpiar_desc(" ".join((d.text or "").strip() for d in _hs(item, "Description"))),
                             "vu": num(_t(ln, "Price", "PriceAmount")), "pu": pu, "valor": num(_t(ln, "LineExtensionAmount"))})
    return out


# ============================================================================================ registro completo
TIPO_IGV = {"10": "Gravado", "11": "Gravado (gratuito)", "12": "Gravado (gratuito)", "13": "Gravado (gratuito)", "14": "Gravado (gratuito)",
            "15": "Gravado (gratuito)", "16": "Gravado (gratuito)", "17": "Gravado IVAP", "20": "Exonerado", "21": "Exonerado (gratuito)",
            "30": "Inafecto", "31": "Inafecto (gratuito)", "32": "Inafecto (gratuito)", "33": "Inafecto (gratuito)", "34": "Inafecto (gratuito)",
            "35": "Inafecto (gratuito)", "36": "Inafecto (gratuito)", "37": "Inafecto (gratuito)", "40": "Exportación"}


def igv_linea(r, it, x=None):
    """Tipo de IGV, IGV y total de una línea: del XML si lo trae (x = la misma línea del XML); si no, del precio con IGV
    (cantidad × precio − valor) o de la tasa del comprobante."""
    valor, cant, pu = it.get("valor"), it.get("cant"), it.get("pu")
    cod = (x or {}).get("tigv") or it.get("tigv") or ""
    igv = (x or {}).get("igv") if (x or {}).get("igv") is not None else it.get("igv")
    if valor is None:
        return (f"{cod} · {TIPO_IGV.get(cod, '')}".strip(" ·") if cod else ""), igv, None
    if igv is None:
        if cant is not None and pu:
            igv = round(cant * pu - valor, 2)
            igv = igv if abs(igv) > 0.009 else 0.0
        elif r.get("base") and r.get("igv"):
            tasa = abs(r["igv"]) / abs(r["base"]) if r["base"] else 0
            igv = round(valor * tasa, 2) if not r.get("nograv") else None
    if not cod and igv is not None and igv > 0.005:
        cod = "10"
    tipo = f"{cod} · {TIPO_IGV.get(cod, '')}".strip(" ·") if cod else ("Sin IGV" if igv == 0 else "")
    total = round(valor + (igv or 0), 2) if igv is not None else None
    return tipo, igv, total


def completar(r, dj=None, dx=None):
    """Agrega al registro del SIRE los productos (JSON o XML), detracción, forma de pago y motivo (XML)."""
    items = (dj or {}).get("items") or (dx or {}).get("items") or []
    xitems = (dx or {}).get("items") or []
    signo = -1 if r["tipo"] == "07" else 1
    r["productos"] = []
    for i, it in enumerate(items):
        x = xitems[i] if len(xitems) == len(items) else None   # la misma línea en el XML (mismo orden)
        tipo, igv, total = igv_linea(r, it, x)
        sg = lambda v: None if v is None else round(signo * v, 2)  # noqa: E731
        r["productos"].append({"n": i + 1, "cod": it["cod"], "desc": it["desc"], "um": it["um"], "cant": it["cant"], "vu": it["vu"],
                               "pu": it["pu"], "valor": sg(it["valor"]), "tigv": tipo, "igv": sg(igv), "ptotal": sg(total)})
    if dx:
        if dx.get("det"):
            d = dx["det"]
            r["det"] = {"cod": d.get("cod") or "", "bien": BIEN_DET.get(d.get("cod") or "", ""), "pct": d.get("pct"),
                        "monto": d.get("monto"), "cuenta": d.get("cuenta") or ""}
        r["forma"] = dx.get("forma") or ""
        if dx.get("cuotas"):
            r["cuotas"] = [{"n": c["n"], "monto": c["monto"], "fecha": iso(c["fecha"])} for c in dx["cuotas"]]
        if dx.get("motivo"):
            r["motivo"] = dx["motivo"]
            cod = dx["motivo"].split(" · ")[0]
            if r["tipo"] == "07" and cod in MOTIVO_NC and " · " not in dx["motivo"]:
                r["motivo"] = f"{cod} · {MOTIVO_NC[cod]}"
    if not r.get("motivo") and dj and dj.get("motivo"):
        r["motivo"] = dj["motivo"]
    if r.get("det_marca") and not r.get("det"):
        r["det"] = {"cod": "", "bien": "", "pct": None, "monto": None, "cuenta": ""}
    return r


def datos_pdf(r, dj, dx):
    """Datos para armar el PDF: JSON (lo que se ve en el comprobante) + XML (hash, detracción, cuotas) + SIRE (respaldo)."""
    d = dict(dj) if dj else {
        "tipo": r["tipo"], "serie": r["serie"], "numero": r["numero"], "emisor_ruc": r.get("emisor") or r["ruc"],
        "emisor": r.get("emisor_nombre", "") if r.get("libro") == "venta" else r["nombre"], "comercial": "",
        "emisor_dir": "", "fecha": r["fecha"], "vence": r["vence"], "moneda": r["moneda"], "cli_tipodoc": "6", "cli_doc": r["ruc"] if r.get("libro") == "venta" else "",
        "cliente": r["nombre"] if r.get("libro") == "venta" else "", "items": (dx or {}).get("items") or [], "total": abs(r["total"]), "igv": abs(r["igv"]),
        "totales": [("Op. gravadas", abs(r["base"])), ("No gravadas", abs(r["nograv"])), ("IGV", abs(r["igv"])), ("Otros", abs(r["otros"]))],
        "referencia": "", "motivo": "", "nota": "", "son": ""}
    d["hash"] = (dx or {}).get("hash", "")
    d["det"] = r.get("det")
    d["forma"] = r.get("forma", "")
    d["cuotas"] = r.get("cuotas") or []
    if r.get("motivo"):
        d["motivo"] = r["motivo"]
    if r.get("mod") and not d.get("referencia"):
        m = r["mod"]
        d["referencia"] = f"{CORTO_TIPO.get(m['tipo'], m['tipo'])} {m['serie']}-{m['numero']}"
    if not d.get("son") and dx:
        d["son"] = dx.get("son", "")
    fe = d.get("fecha") or r["fecha"]
    d["qr"] = (f"{d['emisor_ruc']}|{d['tipo']}|{d['serie']}|{d['numero']}|{(d.get('igv') or 0):.2f}|{(d.get('total') or 0):.2f}|"
               f"{fe}|{d.get('cli_tipodoc') or ''}|{d.get('cli_doc') or ''}|" + (f"{d['hash']}|" if d["hash"] else ""))
    return d
