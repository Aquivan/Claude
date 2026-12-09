"""⚡ Kontaflux — PDF del comprobante armado con los datos de SUNAT (JSON + XML). Representa lo que SUNAT tiene registrado;
el documento legal es el XML.

Formato (09/12/2026, a pedido): como el de Darwin IA, SIN código QR — recuadro negro con RUC, tipo y número, datos del
cliente en un recuadro, tabla de productos con cuadrícula y TODOS los totales (aunque estén en 0.00). Sin leyendas al pie.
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
GRIS = colors.HexColor("#64748B")
LINEA = colors.HexColor("#CBD5E1")
SUAVE = colors.HexColor("#F1F5F9")
ANCHO = 182 * mm

_p = ParagraphStyle("p", fontName="Helvetica", fontSize=8, leading=10.2, textColor=colors.HexColor("#0F172A"))
_pg = ParagraphStyle("pg", parent=_p, textColor=GRIS, fontSize=7, leading=9)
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
    return Paragraph(f'<font color="#64748B" size="6.5">{_e(titulo.upper())}</font><br/>{valor}', _p)


def armar(d):
    """d: datos de cp_modelo.datos_pdf → bytes del PDF (formato tipo Darwin, sin QR; CP_PDF_ESTILO=sobrio = el anterior)."""
    if (os.environ.get("CP_PDF_ESTILO") or "").strip().lower() == "sobrio":
        return armar_sobrio(d)
    return armar_darwin(d)


def armar_darwin(d):
    """Formato como el de Darwin IA: sencillo, en blanco y negro, SIN código QR."""
    negro, gris = colors.black, colors.grey
    p = ParagraphStyle("dp", fontName="Helvetica", fontSize=8, leading=10)
    pb = ParagraphStyle("dpb", parent=p, fontName="Helvetica-Bold", fontSize=10, leading=12)
    pc = ParagraphStyle("dpc", parent=p, alignment=1)
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=12 * mm, bottomMargin=14 * mm,
                            title=f"{d.get('serie')}-{d.get('numero')}", author=str(d.get("emisor") or "")[:60],
                            subject=NOMBRE_TIPO.get(d.get("tipo"), "Comprobante"))
    # ── encabezado: emisor (izq.) · recuadro con RUC, tipo y número (der.)
    emisor = [Paragraph(_e(d.get("emisor")), pb)]
    if d.get("comercial") and d["comercial"] != d.get("emisor"):
        emisor.append(Paragraph(_e(d["comercial"]), p))
    if d.get("emisor_dir"):
        emisor.append(Paragraph(_e(d["emisor_dir"]), p))
    caja = Table([[Paragraph(f"<b>R.U.C. {_e(d.get('emisor_ruc'))}</b>", pc)],
                  [Paragraph(f"<b>{_e(NOMBRE_TIPO.get(d.get('tipo'), 'COMPROBANTE ' + str(d.get('tipo'))))}</b>", pc)],
                  [Paragraph(f"<b>{_e(d.get('serie'))} - {_e(d.get('numero'))}</b>", pc)]], colWidths=[62 * mm])
    caja.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 1, negro), ("TOPPADDING", (0, 0), (-1, -1), 4)]))
    cab = Table([[emisor, caja]], colWidths=[ANCHO - 64 * mm, 64 * mm])
    cab.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (0, 0), 0), ("RIGHTPADDING", (-1, 0), (-1, 0), 0)]))
    # ── cliente y datos del documento, en un recuadro
    tdoc = {"6": "RUC", "1": "DNI", "4": "C.E.", "7": "Pasaporte"}.get(str(d.get("cli_tipodoc")), "Doc.")
    der2 = f"<b>Moneda:</b> {_e(d.get('moneda'))}" + (f" · <b>Vence:</b> {_e(dmy(d.get('vence')))}" if d.get("vence") else "")
    filas = [[Paragraph(f"<b>Cliente:</b> {_e(d.get('cliente'))}", p), Paragraph(f"<b>Fecha de emisión:</b> {_e(dmy(d.get('fecha')))}", p)],
             [Paragraph(f"<b>{tdoc}:</b> {_e(d.get('cli_doc'))}", p), Paragraph(der2, p)]]
    if d.get("forma"):
        filas.append([Paragraph(f"<b>Forma de pago:</b> {_e(d['forma'])}", p), ""])
    if d.get("motivo"):
        filas.append([Paragraph(f"<b>Motivo de la nota:</b> {_e(d['motivo'])}", p), ""])
    if d.get("referencia"):
        filas.append([Paragraph(f"<b>Documento relacionado:</b> {_e(d['referencia'])}", p), ""])
    cli = Table(filas, colWidths=[ANCHO - 64 * mm, 64 * mm])
    cli.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.5, gris), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    # ── productos (cuadrícula)
    tab = [["Cant.", "U.M.", "Código", "Descripción", "V. unit.", "P. unit.", "Valor venta"]]
    for it in d.get("items") or []:
        tab.append([_q(it.get("cant")), Paragraph(_e(it.get("um")), p), Paragraph(_e(it.get("cod")), p), Paragraph(_e(it.get("desc")), p),
                    _m(it.get("vu")), _m(it.get("pu")), _m(it.get("valor"))])
    det = Table(tab, colWidths=[14 * mm, 18 * mm, 18 * mm, 72 * mm, 20 * mm, 20 * mm, 20 * mm], repeatRows=1)
    det.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 7.5), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 7.5),
                             ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E8EAF6")), ("GRID", (0, 0), (-1, -1), 0.3, gris),
                             ("ALIGN", (4, 1), (-1, -1), "RIGHT"), ("ALIGN", (0, 1), (0, -1), "RIGHT"), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    # ── pie: son / detracción / cuotas / observaciones (izq.) · TODOS los totales, aunque estén en 0.00 (der.)
    izq = []
    if d.get("son"):
        izq.append(Paragraph(f"<b>SON:</b> {_e(d['son'])}", p))
    det_ = d.get("det")
    if det_ and (det_.get("pct") or det_.get("monto")):
        partes = [f"Bien/servicio {_e(det_.get('cod'))} {_e(det_.get('bien'))}".strip() if det_.get("cod") else "",
                  f"{det_['pct']:g} %" if det_.get("pct") is not None else "",
                  f"S/ {_m(det_.get('monto'))}" if det_.get("monto") is not None else "",
                  f"Cta. Banco de la Nación {_e(det_.get('cuenta'))}" if det_.get("cuenta") else ""]
        izq += [Spacer(1, 2 * mm), Paragraph("<b>Operación sujeta a detracción</b><br/>" + " · ".join(x for x in partes if x), p)]
    if d.get("cuotas"):
        cu = [["Cuota", "Vence", "Monto"]] + [[c["n"], dmy(c.get("fecha")), _m(c.get("monto"))] for c in d["cuotas"]]
        tc = Table(cu, colWidths=[22 * mm, 22 * mm, 22 * mm])
        tc.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 7), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 7),
                                ("GRID", (0, 0), (-1, -1), 0.3, gris), ("ALIGN", (2, 0), (2, -1), "RIGHT")]))
        izq += [Spacer(1, 2 * mm), tc]
    if d.get("nota"):
        izq += [Spacer(1, 2 * mm), Paragraph(f"<b>Observaciones:</b> {_e(d['nota'])}", p)]
    tot = [[k, _m(v or 0)] for k, v in d.get("totales") or []] + [[f"IMPORTE TOTAL {_e(d.get('moneda') or '')}", _m(d.get("total"))]]
    tt = Table(tot, colWidths=[42 * mm, 26 * mm])
    tt.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 8), ("FONT", (0, -1), (-1, -1), "Helvetica-Bold", 9),
                            ("TOPPADDING", (0, 0), (-1, -2), 0.5), ("BOTTOMPADDING", (0, 0), (-1, -2), 0.5),
                            ("ALIGN", (1, 0), (1, -1), "RIGHT"), ("LINEABOVE", (0, -1), (-1, -1), 0.8, negro)]))
    pie = Table([[izq or "", tt]], colWidths=[ANCHO - 70 * mm, 70 * mm])
    pie.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (0, 0), 0), ("RIGHTPADDING", (-1, 0), (-1, 0), 0)]))
    h = [cab, Spacer(1, 4 * mm), cli, Spacer(1, 4 * mm), det, Spacer(1, 4 * mm), pie]
    if d.get("hash"):
        h += [Spacer(1, 4 * mm), Paragraph(f"<i>Valor resumen: {_e(d['hash'])}</i>", ParagraphStyle("dl", parent=p, fontSize=7, textColor=gris))]
    doc.build(h)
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
    caja = Table([[Paragraph(f"R.U.C. {_e(d.get('emisor_ruc'))}", _cj)],
                  [Paragraph(_e(NOMBRE_TIPO.get(d.get("tipo"), "COMPROBANTE " + str(d.get("tipo")))), _cj)],
                  [Paragraph(f"{_e(d.get('serie'))} - {_e(d.get('numero'))}", _cn)]], colWidths=[62 * mm])
    caja.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), ACENTO), ("TOPPADDING", (0, 0), (-1, -1), 3),
                              ("BOTTOMPADDING", (0, 0), (-1, -1), 3), ("TOPPADDING", (0, 0), (-1, 0), 7),
                              ("BOTTOMPADDING", (0, -1), (-1, -1), 7)]))
    cab = Table([[emisor, caja]], colWidths=[ANCHO - 64 * mm, 64 * mm])
    cab.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (0, 0), 0), ("RIGHTPADDING", (-1, 0), (-1, 0), 0)]))
    h += [cab, Spacer(1, 5 * mm)]

    # ── datos del cliente y del documento (etiquetas en gris, en rejilla)
    tdoc = {"6": "RUC", "1": "DNI", "4": "C.E.", "7": "Pasaporte"}.get(str(d.get("cli_tipodoc")), "Documento")
    fila1 = [_etq("Cliente", _e(d.get("cliente"))), _etq(tdoc, _e(d.get("cli_doc"))), _etq("Fecha de emisión", _e(dmy(d.get("fecha")))),
             _etq("Moneda", _e(d.get("moneda")))]
    fila2 = [_etq("Forma de pago", _e(d.get("forma") or "—")), _etq("Vencimiento", _e(dmy(d.get("vence")) or "—")), "", ""]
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
    pc = ParagraphStyle("pc", parent=_p, fontSize=7.6, leading=9.4)
    tab = [["#", "Cant.", "U.M.", "Código", "Descripción", "V. unit.", "P. unit.", "Valor venta"]]
    for i, it in enumerate(d.get("items") or [], 1):
        tab.append([str(i), _q(it.get("cant")), Paragraph(_e(it.get("um")), pc), Paragraph(_e(it.get("cod")), pc),
                    Paragraph(_e(it.get("desc")), pc), _m(it.get("vu")), _m(it.get("pu")), _m(it.get("valor"))])
    det = Table(tab, colWidths=[7 * mm, 15 * mm, 17 * mm, 19 * mm, 67 * mm, 19 * mm, 19 * mm, 19 * mm], repeatRows=1)
    st = [("FONT", (0, 0), (-1, -1), "Helvetica", 7.6), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 7),
          ("TEXTCOLOR", (0, 0), (-1, 0), colors.white), ("BACKGROUND", (0, 0), (-1, 0), ACENTO),
          ("ALIGN", (5, 0), (-1, -1), "RIGHT"), ("ALIGN", (0, 0), (1, -1), "RIGHT"), ("VALIGN", (0, 0), (-1, -1), "TOP"),
          ("LINEBELOW", (0, 1), (-1, -1), 0.25, LINEA), ("TOPPADDING", (0, 0), (-1, -1), 2.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5)]
    for i in range(2, len(tab), 2):
        st.append(("BACKGROUND", (0, i), (-1, i), SUAVE))
    det.setStyle(TableStyle(st))
    h += [det, Spacer(1, 5 * mm)]

    # ── pie: QR + son / observaciones / detracción / cuotas (izq.) · totales (der.)
    izq = []
    if d.get("qr"):
        w = QrCodeWidget(d["qr"])
        b = w.getBounds()
        dib = Drawing(24 * mm, 24 * mm, transform=[24 * mm / (b[2] - b[0]), 0, 0, 24 * mm / (b[3] - b[1]), 0, 0])
        dib.add(w)
        izq.append(dib)
    if d.get("son"):
        izq.append(Paragraph(f"<b>SON:</b> {_e(d['son'])}", _p))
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
        tc.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 7), ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 7),
                                ("TEXTCOLOR", (0, 0), (-1, 0), GRIS), ("LINEBELOW", (0, 0), (-1, 0), 0.4, LINEA),
                                ("ALIGN", (2, 0), (2, -1), "RIGHT"), ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
        izq += [Spacer(1, 2 * mm), tc]
    if d.get("nota"):
        izq += [Spacer(1, 2 * mm), Paragraph(f"<b>Observaciones:</b> {_e(d['nota'])}", _pg)]
    tot = [[k, _m(v)] for k, v in d.get("totales") or [] if v]
    tot.append([f"IMPORTE TOTAL {_e(d.get('moneda') or '')}", _m(d.get("total"))])
    tt = Table(tot, colWidths=[40 * mm, 28 * mm])
    tt.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 8), ("TEXTCOLOR", (0, 0), (0, -2), GRIS),
                            ("FONT", (0, -1), (-1, -1), "Helvetica-Bold", 9.5), ("TEXTCOLOR", (0, -1), (-1, -1), colors.white),
                            ("BACKGROUND", (0, -1), (-1, -1), ACENTO), ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                            ("LINEBELOW", (0, 0), (-1, -2), 0.25, LINEA), ("TOPPADDING", (0, 0), (-1, -1), 2.2),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 2.2), ("TOPPADDING", (0, -1), (-1, -1), 4), ("BOTTOMPADDING", (0, -1), (-1, -1), 4)]))
    pie = Table([[izq or "", tt]], colWidths=[ANCHO - 70 * mm, 70 * mm])
    pie.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (0, 0), 0), ("RIGHTPADDING", (-1, 0), (-1, 0), 0)]))
    h.append(pie)
    if d.get("hash"):
        h += [Spacer(1, 4 * mm), Paragraph(f"Valor resumen: {_e(d['hash'])}", _pg)]
    doc.build(h)
    return buf.getvalue()
