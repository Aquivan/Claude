"""⚡ Kontaflux — PDF del comprobante armado con los datos de SUNAT (JSON + XML). Representa lo que SUNAT tiene registrado;
el documento legal es el XML.

Formato (09/12/2026, a pedido, con la muestra de Darwin IA): SIN código QR — recuadro negro con R.U.C., código del tipo y
serie-número; «CLIENTE:» y «N° DE DOC:» a la izquierda, fecha de emisión y moneda a la derecha; tabla con cuadrícula y
encabezados en mayúsculas; los 10 totales de Darwin (Op. Gravadas … Otros Tributos) aunque estén en 0.00 e «Importe Total».
Deshacer: variable de entorno CP_PDF_ESTILO=sobrio vuelve al diseño anterior (armar_sobrio, con QR)."""
import os
import io

from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from cp_modelo import NOMBRE_TIPO, dmy

ACENTO = colors.HexColor("#1F3A5F")
GRIS = colors.HexColor("#475569")   # más oscuro (10/12/2026: «más claro de leer»)
LINEA = colors.HexColor("#CBD5E1")
SUAVE = colors.HexColor("#F1F5F9")
ANCHO = 182 * mm

_p = ParagraphStyle("p", fontName="Helvetica", fontSize=8.6, leading=11, textColor=colors.HexColor("#0F172A"))
_pg = ParagraphStyle("pg", parent=_p, textColor=GRIS, fontSize=7.8, leading=9.8)
_pb = ParagraphStyle("pb", parent=_p, fontName="Helvetica-Bold")
_t1 = ParagraphStyle("t1", parent=_p, fontName="Helvetica-Bold", fontSize=11.5, leading=14)
_cj = ParagraphStyle("cj", parent=_p, alignment=1, textColor=colors.white, fontName="Helvetica-Bold", fontSize=9, leading=12)
_cn = ParagraphStyle("cn", parent=_cj, fontSize=12, leading=15)
_pr = ParagraphStyle("pr", parent=_p, alignment=2)


def _e(s):
    return str("" if s is None else s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _m(v):
    return "" if v is None else f"{v:,.2f}"


def _q(v):
    if v is None:
        return ""
    s = f"{v:,.4f}".rstrip("0").rstrip(".")
    return s


def _etq(titulo, valor):
    return Paragraph(f'<font color="#475569" size="7">{_e(titulo.upper())}</font><br/>{valor}', _p)


def armar(d):
    """d: datos de cp_modelo.datos_pdf → bytes del PDF. Por defecto el diseño propio (azul), SIN QR y con TODOS los totales
    listados como Darwin IA (09/12/2026, a pedido). CP_PDF_ESTILO=darwin = copia del formato Darwin; CP_PDF_QR=si = con QR."""
    if (os.environ.get("CP_PDF_ESTILO") or "").strip().lower() == "darwin":
        return armar_darwin(d)
    return armar_sobrio(d)


MONEDAS = {"PEN": "SOLES", "USD": "DÓLARES AMERICANOS", "EUR": "EUROS"}
_U = ["", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE", "DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE",
      "QUINCE", "DIECISÉIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE", "VEINTE", "VEINTIUNO", "VEINTIDÓS", "VEINTITRÉS",
      "VEINTICUATRO", "VEINTICINCO", "VEINTISÉIS", "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE"]
_D = ["", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"]
_C = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"]


def _cientos(n):
    if n == 100:
        return "CIEN"
    c, r = divmod(n, 100)
    t = _C[c]
    if r < 30:
        t += (" " if t and r else "") + _U[r]
    else:
        dd, u = divmod(r, 10)
        t += (" " if t else "") + _D[dd] + (" Y " + _U[u] if u else "")
    return t


def en_letras(monto, moneda="PEN"):
    """146.40 → «CIENTO CUARENTA Y SEIS CON 40/100 SOLES»."""
    try:
        v = round(abs(float(monto)), 2)
    except (TypeError, ValueError):
        return ""
    ent, cen = int(v), int(round((v - int(v)) * 100))
    if ent == 0:
        txt = "CERO"
    else:
        mill, resto = divmod(ent, 1000000)
        miles, cien = divmod(resto, 1000)
        partes = []
        if mill:
            partes.append("UN MILLÓN" if mill == 1 else _cientos(mill).replace("VEINTIUNO", "VEINTIÚN").replace("UNO", "UN") + " MILLONES")
        if miles:
            partes.append("MIL" if miles == 1 else _cientos(miles).replace("VEINTIUNO", "VEINTIÚN").replace("UNO", "UN") + " MIL")
        if cien:
            partes.append(_cientos(cien))
        txt = " ".join(partes)
    return f"{txt} CON {cen:02d}/100 {MONEDAS.get(str(moneda or '').upper(), str(moneda or ''))}".strip()


# Totales en el orden de Darwin IA (siempre los 10, aunque estén en 0.00)
_ORDEN_DARWIN = [("Op. Gravadas", ("gravad",)), ("Op. Inafecto", ("inafect",)), ("Op. Exonerado", ("exoner",)),
                 ("Op. Gratuita", ("gratuit",)), ("Anticipos", ("anticip",)), ("Descuentos", ("descuent",)), ("ISC", ("isc",)),
                 ("IGV", ("igv",)), ("Otros Cargos", ("otros cargos",)), ("Otros Tributos", ("otros tributos", "otros"))]


def _totales_darwin(totales):
    vistos, out = set(), []
    for nombre, claves in _ORDEN_DARWIN:
        v = 0
        for k, val in totales or []:
            kl = str(k).lower()
            if k not in vistos and any(c == kl or c in kl for c in claves):
                if nombre == "Otros Tributos" and "cargos" in kl:
                    continue
                v, _ = (val or 0), vistos.add(k)
                break
        out.append((nombre + ":", v))
    nograv = next((val for k, val in totales or [] if str(k).lower() == "no gravadas"), None)
    if nograv:   # sin JSON (solo SIRE): lo no gravado va como inafecto
        out[1] = ("Op. Inafecto:", nograv)
    return out


def _anchos_darwin(items, letra=7.2, relleno=7):
    """Anchos de columna según lo que traen los productos: la descripción se queda con todo el espacio que sobra."""
    from reportlab.pdfbase.pdfmetrics import stringWidth
    med = lambda textos, minimo, maximo: max(minimo, min(maximo, max([stringWidth(str(t or ""), "Helvetica", letra) + relleno for t in textos] or [0])))  # noqa: E731
    cant = med([_q(i.get("cant")) for i in items] + ["CANTIDAD"], 12 * mm, 20 * mm)
    um = med([i.get("um") for i in items], 11 * mm, 24 * mm)
    cod = med([i.get("cod") for i in items], 12 * mm, 26 * mm)
    num = lambda k: med([_m(i.get(k)) for i in items] + ["PRECIO UNIT."], 17 * mm, 26 * mm)  # noqa: E731
    vu, pu, vv = num("vu"), num("pu"), num("valor")
    return [cant, um, cod, ANCHO - (cant + um + cod + vu + pu + vv), vu, pu, vv]


def armar_darwin(d):
    """Formato de Darwin IA (muestra del usuario, 09/12/2026): blanco y negro, SIN código QR ni leyendas."""
    negro = colors.black
    p = ParagraphStyle("dp", fontName="Helvetica", fontSize=7.5, leading=9.2)
    pn = ParagraphStyle("dpn", parent=p, fontName="Helvetica-Bold")
    pe = ParagraphStyle("dpe", parent=p, fontName="Helvetica-Bold", fontSize=11.5, leading=14)
    pd = ParagraphStyle("dpd", parent=p, fontSize=6.3, leading=8)
    pc = ParagraphStyle("dpc", parent=p, alignment=1, fontName="Helvetica-Bold", fontSize=10, leading=13)
    pc2 = ParagraphStyle("dpc2", parent=pc, fontSize=12.5, leading=15)
    ph = ParagraphStyle("dph", parent=p, alignment=1, fontName="Helvetica-Bold", fontSize=6.5, leading=8)
    pt = ParagraphStyle("dpt", parent=p, fontSize=7.2, leading=8.6)
    buf = io.BytesIO()

    def numero_pagina(canv, doc_):
        canv.saveState()
        canv.setFont("Helvetica", 7)
        canv.drawRightString(A4[0] - 14 * mm, 14 * mm, str(doc_.page))
        canv.restoreState()

    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=14 * mm, bottomMargin=20 * mm,
                            title=f"{d.get('serie')}-{d.get('numero')}", author=str(d.get("emisor") or "")[:60],
                            subject=NOMBRE_TIPO.get(d.get("tipo"), "Comprobante"))
    # ── encabezado: emisor (izq.) · recuadro con R.U.C., código del tipo y serie-número (der.)
    emisor = [Paragraph(_e(d.get("emisor")), pe)]
    if d.get("emisor_dir"):
        emisor.append(Paragraph(_e(d["emisor_dir"]), pd))
    caja = Table([[Paragraph(f"R.U.C. {_e(d.get('emisor_ruc'))}", pc)],
                  [Paragraph(_e(NOMBRE_TIPO.get(d.get("tipo"), "COMPROBANTE " + str(d.get("tipo") or ""))), pc)],
                  [Paragraph(f"{_e(d.get('serie'))} - {_e(d.get('numero'))}", pc2)]], colWidths=[72 * mm])
    caja.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.9, negro), ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                              ("TOPPADDING", (0, 0), (-1, 0), 6), ("BOTTOMPADDING", (0, -1), (-1, -1), 6), ("TOPPADDING", (0, 1), (-1, 1), 2),
                              ("BOTTOMPADDING", (0, 1), (-1, 1), 2)]))
    cab = Table([[emisor, caja]], colWidths=[ANCHO - 74 * mm, 74 * mm])
    cab.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
    # ── cliente y datos del documento: recuadro con líneas, etiqueta en negrita y su dato al lado (izq. cliente · der. documento)
    tdoc = {"6": "RUC", "1": "DNI", "4": "C.E.", "7": "Pasaporte"}.get(str(d.get("cli_tipodoc")), "N° de doc.")
    mon = str(d.get("moneda") or "").upper()
    forma = d.get("forma") or ("Crédito" if d.get("cuotas") else "")
    c = lambda et, v: Paragraph(f"<b>{et}:</b> {_e(v)}", p)  # noqa: E731
    izq = [c("Cliente", d.get("cliente")), c(tdoc, d.get("cli_doc"))]
    der = [c("Fecha de emisión", dmy(d.get("fecha"))), c("Moneda", MONEDAS.get(mon, mon) + (f" ({mon})" if mon in MONEDAS else ""))]
    if d.get("vence") and d.get("vence") != d.get("fecha"):
        der.insert(1, c("Fecha de vencimiento", dmy(d["vence"])))
    if forma:   # va a la izquierda, bajo el documento del cliente: así las dos columnas quedan parejas
        izq.append(c("Forma de pago", forma))
    if d.get("motivo"):
        izq.append(c("Motivo de la nota", d["motivo"]))
    if d.get("referencia"):
        izq.append(c("Documento relacionado", d["referencia"]))
    n = max(len(izq), len(der))
    izq += [""] * (n - len(izq))
    der += [""] * (n - len(der))
    cli = Table([[x, y] for x, y in zip(izq, der)], colWidths=[ANCHO - 74 * mm, 74 * mm])
    cli.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.6, colors.HexColor("#555555")), ("LINEBEFORE", (1, 0), (1, -1), 0.4, colors.HexColor("#999999")),
                             ("LINEBELOW", (0, 0), (-1, -2), 0.25, colors.HexColor("#CCCCCC")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                             ("TOPPADDING", (0, 0), (-1, -1), 2.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5), ("LEFTPADDING", (0, 0), (-1, -1), 5)]))
    # ── productos (cuadrícula, encabezados en mayúsculas)
    tab = [[Paragraph(x, ph) for x in ("CANTIDAD", "U.M.", "CÓDIGO", "DESCRIPCIÓN", "VALOR UNIT.", "PRECIO UNIT.", "VALOR V.")]]
    for it in d.get("items") or []:
        tab.append([_q(it.get("cant")), Paragraph(_e(it.get("um")), ParagraphStyle("dum", parent=pt, alignment=1)), Paragraph(_e(it.get("cod")), pt),
                    Paragraph(_e(it.get("desc")), pt), _m(it.get("vu")), _m(it.get("pu")), _m(it.get("valor"))])
    det = Table(tab, colWidths=_anchos_darwin(d.get("items") or []), repeatRows=1)
    det.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 7.2), ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#555555")),
                             ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F2F2F2")), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                             ("ALIGN", (0, 1), (0, -1), "CENTER"), ("ALIGN", (4, 1), (-1, -1), "RIGHT"),
                             ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
                             ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3)]))
    # ── totales (der.): los 10 de siempre, aunque estén en 0.00, e «Importe Total»
    tot = [[k, _m(v)] for k, v in _totales_darwin(d.get("totales"))] + [["", ""], ["Importe Total:", _m(d.get("total"))]]
    tt = Table(tot, colWidths=[40 * mm, 24 * mm])
    tt.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 7.5), ("FONT", (0, -1), (-1, -1), "Helvetica-Bold", 7.8),
                            ("ALIGN", (0, 0), (-1, -1), "RIGHT"), ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0.6),
                            ("RIGHTPADDING", (-1, 0), (-1, -1), 0)]))
    # ── lo que Darwin no tiene pero conviene ver (solo si existe): detracción, cuotas, observaciones
    son = en_letras(d.get("total"), d.get("moneda")) or str(d.get("son") or "")
    extra = [Paragraph(f"<b>SON:</b> {_e(son)}", p)] if son else []
    det_ = d.get("det")
    if det_ and (det_.get("pct") or det_.get("monto")):
        partes = [f"Bien/servicio {_e(det_.get('cod'))} {_e(det_.get('bien'))}".strip() if det_.get("cod") else "",
                  f"{det_['pct']:g} %" if det_.get("pct") is not None else "",
                  f"S/ {_m(det_.get('monto'))}" if det_.get("monto") is not None else "",
                  f"Cta. Banco de la Nación {_e(det_.get('cuenta'))}" if det_.get("cuenta") else ""]
        extra += [Spacer(1, 2 * mm), Paragraph("<b>Operación sujeta a detracción:</b> " + " · ".join(x for x in partes if x), p)]
    if d.get("cuotas"):
        cu = [["Cuota", "Vence", "Monto"]] + [[c["n"], dmy(c.get("fecha")), _m(c.get("monto"))] for c in d["cuotas"]]
        tc = Table(cu, colWidths=[20 * mm, 22 * mm, 22 * mm])
        tc.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 7), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 7),
                                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#555555")), ("ALIGN", (2, 0), (2, -1), "RIGHT")]))
        extra += [Spacer(1, 2 * mm), tc]
    if d.get("nota"):
        extra += [Spacer(1, 2 * mm), Paragraph(f"<b>Observaciones:</b> {_e(d['nota'])}", p)]
    pie = Table([[extra or "", tt]], colWidths=[ANCHO - 66 * mm, 66 * mm])
    pie.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (0, 0), 8 * mm),
                             ("RIGHTPADDING", (-1, 0), (-1, 0), 0)]))
    doc.build([cab, Spacer(1, 5 * mm), cli, Spacer(1, 5 * mm), det, Spacer(1, 4 * mm), pie],
              onFirstPage=numero_pagina, onLaterPages=numero_pagina)
    return buf.getvalue()


def armar_sobrio(d):
    """Diseño anterior (hasta el 08/12/2026): acento azul y código QR."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=12 * mm, bottomMargin=12 * mm,
                            title=f"{d.get('serie')}-{d.get('numero')}", author=str(d.get("emisor") or "")[:60],
                            subject=NOMBRE_TIPO.get(d.get("tipo"), "Comprobante"))
    h = []
    # ── encabezado: emisor a la izquierda, recuadro del documento a la derecha
    emisor = [Paragraph(_e(d.get("emisor")), _t1)]
    if d.get("comercial") and d["comercial"] != d.get("emisor"):
        emisor.append(Paragraph(_e(d["comercial"]), _pg))
    if d.get("emisor_dir"):
        emisor.append(Paragraph(_e(d["emisor_dir"]), _pg))
    cjo = ParagraphStyle("cjo", parent=_cj, textColor=ACENTO)        # recuadro solo con borde (sin relleno azul)
    cno = ParagraphStyle("cno", parent=_cn, textColor=ACENTO)
    caja = Table([[Paragraph(f"R.U.C. {_e(d.get('emisor_ruc'))}", cjo)],
                  [Paragraph(_e(NOMBRE_TIPO.get(d.get("tipo"), "COMPROBANTE " + str(d.get("tipo")))), cjo)],
                  [Paragraph(f"{_e(d.get('serie'))} - {_e(d.get('numero'))}", cno)]], colWidths=[62 * mm])
    caja.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 1.2, ACENTO), ("LINEBELOW", (0, 1), (-1, 1), 0.4, LINEA),
                              ("TOPPADDING", (0, 0), (-1, -1), 3),
                              ("BOTTOMPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, 0), 7),
                              ("BOTTOMPADDING", (0, -1), (-1, -1), 7)]))
    cab = Table([[emisor, caja]], colWidths=[ANCHO - 64 * mm, 64 * mm])
    cab.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (0, 0), 0), ("RIGHTPADDING", (-1, 0), (-1, 0), 0)]))
    h += [cab, Spacer(1, 5 * mm)]

    # ── datos del cliente y del documento (etiquetas en gris, en rejilla)
    tdoc = {"6": "RUC", "1": "DNI", "4": "C.E.", "7": "Pasaporte"}.get(str(d.get("cli_tipodoc")), "Documento")
    fila1 = [_etq("Cliente", _e(d.get("cliente"))), _etq(tdoc, _e(d.get("cli_doc"))), _etq("Fecha de emisión", _e(dmy(d.get("fecha")))),
             _etq("Moneda", _e(MONEDAS.get(str(d.get("moneda") or "").upper(), d.get("moneda") or "")))]
    fila2 = [_etq("Forma de pago", _e(d.get("forma") or ("Crédito" if d.get("cuotas") else "—"))), _etq("Vencimiento", _e(dmy(d.get("vence")) or "—")), "", ""]
    filas = [fila1, fila2]
    if d.get("motivo"):
        filas.append([_etq("Motivo de la nota", _e(d["motivo"])), "", "", ""])
    if d.get("referencia"):
        filas.append([_etq("Documento relacionado", _e(d["referencia"])), "", "", ""])
    info = Table(filas, colWidths=[ANCHO * 0.46, ANCHO * 0.18, ANCHO * 0.18, ANCHO * 0.18])
    est = [("VALIGN", (0, 0), (-1, -1), "TOP"), ("LINEABOVE", (0, 0), (-1, 0), 0.6, ACENTO), ("LINEBELOW", (0, -1), (-1, -1), 0.4, LINEA),
           ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
    for i in range(2, len(filas)):
        est.append(("SPAN", (0, i), (-1, i)))
    info.setStyle(TableStyle(est))
    h += [info, Spacer(1, 5 * mm)]

    # ── productos
    pc = ParagraphStyle("pc", parent=_p, fontSize=8.2, leading=10)
    tab = [["#", "Cant.", "U.M.", "Código", "Descripción", "V. unit.", "P. unit.", "Valor venta"]]
    for i, it in enumerate(d.get("items") or [], 1):
        tab.append([str(i), _q(it.get("cant")), Paragraph(_e(it.get("um")), pc), Paragraph(_e(it.get("cod")), pc),
                    Paragraph(_e(it.get("desc")), pc), _m(it.get("vu")), _m(it.get("pu")), _m(it.get("valor"))])
    an = _anchos_darwin(d.get("items") or [], 8.2, 13)
    det = Table(tab, colWidths=[7 * mm] + an[:3] + [an[3] - 7 * mm] + an[4:], repeatRows=1)
    st = [("FONT", (0, 0), (-1, -1), "Helvetica", 8.2), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 7.6),
          ("TEXTCOLOR", (0, 0), (-1, 0), ACENTO), ("BACKGROUND", (0, 0), (-1, 0), SUAVE),
          ("LINEABOVE", (0, 0), (-1, 0), 0.8, ACENTO), ("LINEBELOW", (0, 0), (-1, 0), 0.8, ACENTO),
          ("ALIGN", (5, 0), (-1, -1), "RIGHT"), ("ALIGN", (0, 0), (1, -1), "RIGHT"), ("VALIGN", (0, 0), (-1, -1), "TOP"),
          ("LINEBELOW", (0, 1), (-1, -1), 0.25, LINEA), ("TOPPADDING", (0, 0), (-1, -1), 2.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5)]
    det.setStyle(TableStyle(st))
    h += [det, Spacer(1, 5 * mm)]

    # ── pie: QR + son / observaciones / detracción / cuotas (izq.) · totales (der.)
    izq = []
    if d.get("qr") and (os.environ.get("CP_PDF_QR") or "").strip().lower() == "si":   # sin QR (a pedido); CP_PDF_QR=si lo pone
        w = QrCodeWidget(d["qr"])
        b = w.getBounds()
        dib = Drawing(24 * mm, 24 * mm, transform=[24 * mm / (b[2] - b[0]), 0, 0, 24 * mm / (b[3] - b[1]), 0, 0])
        dib.add(w)
        izq.append(dib)
    son = en_letras(d.get("total"), d.get("moneda")) or str(d.get("son") or "")
    if son:
        izq.append(Paragraph(f"<b>SON:</b> {_e(son)}", _p))
    det_ = d.get("det")
    if det_ and (det_.get("pct") or det_.get("monto")):
        txt = "<b>Operación sujeta a detracción</b> (SPOT)"
        partes = [f"Bien/servicio {_e(det_.get('cod'))} {_e(det_.get('bien'))}".strip() if det_.get("cod") else "",
                  f"{det_['pct']:g} %" if det_.get("pct") is not None else "",
                  f"S/ {_m(det_.get('monto'))}" if det_.get("monto") is not None else "",
                  f"Cta. Banco de la Nación {_e(det_.get('cuenta'))}" if det_.get("cuenta") else ""]
        izq.append(Spacer(1, 2 * mm))
        izq.append(Paragraph(txt + "<br/>" + " · ".join(p for p in partes if p), _p))
    if d.get("cuotas"):
        cu = [["Cuota", "Vence", "Monto"]] + [[c["n"], dmy(c.get("fecha")), _m(c.get("monto"))] for c in d["cuotas"]]
        tc = Table(cu, colWidths=[22 * mm, 22 * mm, 22 * mm])
        tc.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 7.8), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 7.8),
                                ("TEXTCOLOR", (0, 0), (-1, 0), GRIS), ("LINEBELOW", (0, 0), (-1, 0), 0.4, LINEA),
                                ("ALIGN", (2, 0), (2, -1), "RIGHT"), ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
        izq += [Spacer(1, 2 * mm), tc]
    if d.get("nota"):
        izq += [Spacer(1, 2 * mm), Paragraph(f"<b>Observaciones:</b> {_e(d['nota'])}", _pg)]
    tot = [[k.rstrip(":"), _m(v)] for k, v in _totales_darwin(d.get("totales"))]   # los 10, aunque estén en 0.00
    tot.append([f"IMPORTE TOTAL {_e(d.get('moneda') or '')}", _m(d.get("total"))])
    tt = Table(tot, colWidths=[40 * mm, 28 * mm])
    i_igv = next((i for i, x in enumerate(tot) if str(x[0]).strip().upper() == "IGV"), None)
    tt.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 8.6), ("TEXTCOLOR", (0, 0), (0, -2), colors.HexColor("#334155")),
                            ("FONT", (0, -1), (-1, -1), "Helvetica-Bold", 10.5)] +
                           ([("FONT", (0, i_igv), (-1, i_igv), "Helvetica-Bold", 8.6)] if i_igv is not None else []) + [ ("TEXTCOLOR", (0, -1), (-1, -1), ACENTO),
                            ("LINEABOVE", (0, -1), (-1, -1), 1, ACENTO), ("LINEBELOW", (0, -1), (-1, -1), 1, ACENTO), ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                            ("LINEBELOW", (0, 0), (-1, -2), 0.25, LINEA), ("TOPPADDING", (0, 0), (-1, -1), 1.2),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 1.4), ("TOPPADDING", (0, -1), (-1, -1), 4), ("BOTTOMPADDING", (0, -1), (-1, -1), 4)]))
    pie = Table([[izq or "", tt]], colWidths=[ANCHO - 70 * mm, 70 * mm])
    pie.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (0, 0), 0), ("RIGHTPADDING", (-1, 0), (-1, 0), 0)]))
    h.append(pie)
    if d.get("hash") and (os.environ.get("CP_PDF_HASH") or "").strip().lower() == "si":   # sin «Valor resumen» (a pedido, 10/12/2026)
        h += [Spacer(1, 4 * mm), Paragraph(f"Valor resumen: {_e(d['hash'])}", _pg)]
    doc.build(h)
    return buf.getvalue()
