"""
🏦 Bancos · Grupo — estados de cuenta INVENTADOS para probar el lector (ningún dato real: empresas, cuentas y montos
salen de un generador con semilla fija). Imitan la forma general de varios bancos: títulos en uno o dos renglones,
fechas con y sin año, una o dos columnas de monto, saldo por fila o solo al final, descripciones en dos renglones,
varias páginas, un escaneado torcido y archivos Excel/CSV.

  hacer(carpeta) → [(archivo, verdad)]  con verdad = {n, cargos, abonos, si, sf}
"""
import io
import os
import random

from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas

MES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SET", "OCT", "NOV", "DIC"]
GLOSAS = ["TRANSF. CCI A PROVEEDOR EJEMPLO SAC", "ABONO CTA CLIENTE DEMO EIRL", "COMISION MANTENIMIENTO", "ITF",
          "PAGO SUNAT NPS 123456789", "DEP EFECTIVO VENTANILLA", "PAGO PLANILLA HABERES", "DETRACCION BN 0001234",
          "CHEQUE PAGADO 00012345", "LIQ VENTAS NIUBIZ", "INTERES GANADO", "PAGO PROV TELECREDITO LOTE 77"]


def fmt(v):
    return "{:,.2f}".format(v)


def generar(semilla, n, anio=2026, mes=3, si=25000.0):
    rnd = random.Random(semilla)
    movs, saldo = [], si
    dias = sorted(rnd.randint(1, 28) for _ in range(n))
    for d in dias:
        g = rnd.choice(GLOSAS)
        es_cargo = not g.startswith(("ABONO", "DEP", "LIQ", "INTERES"))
        v = round(rnd.uniform(0.5 if g == "ITF" else 50, 2 if g == "ITF" else 9000), 2)
        if es_cargo and saldo - v < 0:
            es_cargo = False
        saldo = round(saldo + (-v if es_cargo else v), 2)
        movs.append({"d": d, "m": mes, "a": anio, "g": g, "op": str(rnd.randint(100000, 9999999)), "cargo": v if es_cargo else 0.0,
                     "abono": 0.0 if es_cargo else v, "saldo": saldo, "largo": rnd.random() < 0.25})
    verdad = {"n": len(movs), "cargos": round(sum(m["cargo"] for m in movs), 2), "abonos": round(sum(m["abono"] for m in movs), 2),
              "si": si, "sf": saldo}
    return movs, verdad


def _pie(c, w):
    c.setFont("Helvetica", 6)
    c.drawString(40, 30, "Documento de prueba generado por computadora. No corresponde a ninguna cuenta real.")


def pdf_tipo_a(movs, v, mes=3):
    """«BCP»: títulos en dos renglones, fechas 02MAR, cargo y abono aparte, sin saldo por fila, saldos en un recuadro."""
    import calendar
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    por_pag = 28
    paginas = (len(movs) + por_pag - 1) // por_pag
    for k in range(0, len(movs), por_pag):
        y = H - 50
        c.setFont("Helvetica-Bold", 12)
        c.drawString(40, y, "BANCO DE CREDITO DEL PERU")
        c.setFont("Helvetica", 8)
        c.drawString(420, y, "PAGINA %d DE %d" % (k // por_pag + 1, paginas))
        c.drawString(40, y - 14, "ESTADO DE CUENTA CORRIENTE      EMPRESA DEMO S.A.C.   RUC 20999999991")
        c.drawString(40, y - 26, "CUENTA: 191-9999999-0-99   MONEDA: SOLES   DEL 01/%02d/2026 AL %02d/%02d/2026" % (mes, calendar.monthrange(2026, mes)[1], mes))
        if k == 0:
            c.drawString(40, y - 44, "SALDO ANTERIOR")
            c.drawString(160, y - 44, "TOTAL CARGOS")
            c.drawString(280, y - 44, "TOTAL ABONOS")
            c.drawString(400, y - 44, "SALDO FINAL")
            c.drawRightString(120, y - 56, fmt(v["si"]))
            c.drawRightString(240, y - 56, fmt(v["cargos"]))
            c.drawRightString(360, y - 56, fmt(v["abonos"]))
            c.drawRightString(480, y - 56, fmt(v["sf"]))
        y -= 80
        c.setFont("Helvetica-Bold", 7)
        for x, t1, t2 in [(40, "FECHA", "PROC."), (80, "FECHA", "VALOR"), (125, "DESCRIPCION", ""), (300, "MED.", "ATENCION"),
                          (350, "NRO.", "OPER")]:
            c.drawString(x, y, t1)
            if t2:
                c.drawString(x, y - 8, t2)
        c.drawRightString(470, y, "CARGOS /")
        c.drawRightString(470, y - 8, "DEBE")
        c.drawRightString(550, y, "ABONOS /")
        c.drawRightString(550, y - 8, "HABER")
        y -= 22
        c.setFont("Helvetica", 7)
        for m in movs[k:k + por_pag]:
            f = "%02d%s" % (m["d"], MES[m["m"] - 1])
            c.drawString(40, y, f)
            c.drawString(80, y, f)
            c.drawString(125, y, m["g"][:30])
            c.drawString(300, y, "BANCA")
            c.drawString(350, y, m["op"])
            if m["cargo"]:
                c.drawRightString(470, y, fmt(m["cargo"]))
            if m["abono"]:
                c.drawRightString(550, y, fmt(m["abono"]))
            y -= 11
            if m["largo"]:
                c.drawString(125, y, "REF. FACTURA F001-000%s" % m["op"][-3:])
                y -= 11
        _pie(c, W)
        c.showPage()
    c.save()
    return buf.getvalue()


def pdf_tipo_b(movs, v):
    """«BBVA»: una sola columna IMPORTE con signo, saldo por fila, fechas 03-03, sin saldo anterior escrito."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    y = H - 50
    c.setFont("Helvetica-Bold", 12)
    c.drawString(40, y, "BBVA")
    c.setFont("Helvetica", 8)
    c.drawString(40, y - 14, "Extracto de movimientos   Cuenta 0011-0999-01-00099999   Moneda: Soles")
    c.drawString(40, y - 26, "Periodo: del 01/03/2026 al 31/03/2026")
    y -= 50
    c.setFont("Helvetica-Bold", 7)
    for x, t in [(40, "F. OPER."), (85, "F. VALOR"), (130, "DESCRIPCION"), (330, "OFIC."), (360, "N°. OPER.")]:
        c.drawString(x, y, t)
    c.drawRightString(480, y, "IMPORTE")
    c.drawRightString(555, y, "SALDO")
    y -= 14
    c.setFont("Helvetica", 7)
    for m in movs:
        f = "%02d-%02d" % (m["d"], m["m"])
        c.drawString(40, y, f)
        c.drawString(85, y, f)
        c.drawString(130, y, m["g"][:34])
        c.drawString(330, y, "0123")
        c.drawString(360, y, m["op"])
        c.drawRightString(480, y, ("-" + fmt(m["cargo"])) if m["cargo"] else fmt(m["abono"]))
        c.drawRightString(555, y, fmt(m["saldo"]))
        y -= 11
        if y < 60:
            _pie(c, W)
            c.showPage()
            y = H - 50
            c.setFont("Helvetica", 7)
    _pie(c, W)
    c.showPage()
    c.save()
    return buf.getvalue()


def pdf_tipo_c(movs, v, apaisado=True):
    """«Interbank»: títulos en un renglón y repetidos en cada página, fechas con año, cargo, abono y saldo contable."""
    buf = io.BytesIO()
    size = landscape(A4) if apaisado else A4
    c = canvas.Canvas(buf, pagesize=size)
    W, H = size
    por_pag = 30

    def titulos(y):
        c.setFont("Helvetica-Bold", 8)
        for x, t in [(40, "Fecha de operación"), (130, "Fecha de proceso"), (215, "Nro. de operación"), (300, "Descripción"), (520, "Canal")]:
            c.drawString(x, y, t)
        c.drawRightString(640, y, "Cargo")
        c.drawRightString(720, y, "Abono")
        c.drawRightString(800, y, "Saldo contable")

    for k in range(0, len(movs), por_pag):
        y = H - 40
        c.setFont("Helvetica-Bold", 12)
        c.drawString(40, y, "Interbank")
        c.setFont("Helvetica", 8)
        c.drawString(40, y - 14, "Cuenta Corriente Negocios Soles  N° de cuenta: 200-9999999999   Empresa: COMERCIAL DEMO EIRL")
        c.drawString(40, y - 26, "Movimientos del 01/03/2026 al 31/03/2026")
        if k == 0:
            c.drawString(40, y - 40, "Saldo inicial: S/ " + fmt(v["si"]))
        y -= 60
        titulos(y)
        y -= 14
        c.setFont("Helvetica", 8)
        for m in movs[k:k + por_pag]:
            f = "%02d/%02d/%04d" % (m["d"], m["m"], m["a"])
            c.drawString(40, y, f)
            c.drawString(130, y, f)
            c.drawString(215, y, m["op"])
            c.drawString(300, y, m["g"][:40])
            c.drawString(520, y, "Banca Internet")
            if m["cargo"]:
                c.drawRightString(640, y, fmt(m["cargo"]))
            if m["abono"]:
                c.drawRightString(720, y, fmt(m["abono"]))
            c.drawRightString(800, y, fmt(m["saldo"]))
            y -= 12
        if k + por_pag >= len(movs):
            c.setFont("Helvetica-Bold", 8)
            c.drawString(300, y - 6, "Saldo final")
            c.drawRightString(800, y - 6, fmt(v["sf"]))
        _pie(c, W)
        c.showPage()
    c.save()
    return buf.getvalue()


def escanear(pdf, angulo=1.2, dpi=170):
    """Convierte un PDF en uno ESCANEADO (solo imagen, algo torcido y con ruido)."""
    import numpy as np
    import pypdfium2 as pdfium
    from PIL import Image, ImageFilter
    doc = pdfium.PdfDocument(pdf)
    imgs = []
    for i in range(len(doc)):
        im = doc[i].render(scale=dpi / 72).to_pil().convert("L")
        im = im.rotate(angulo, expand=False, fillcolor=255, resample=Image.BICUBIC).filter(ImageFilter.GaussianBlur(0.5))
        a = np.array(im).astype(np.int16)
        a = np.clip(a + np.random.default_rng(i).normal(0, 10, a.shape), 0, 255).astype(np.uint8)
        imgs.append(Image.fromarray(a).convert("RGB"))
    doc.close()
    out = io.BytesIO()
    imgs[0].save(out, format="PDF", save_all=True, append_images=imgs[1:], resolution=dpi)
    return out.getvalue()


def excel(movs, v):
    import openpyxl
    import datetime as dt
    wb = openpyxl.Workbook()
    h = wb.active
    h.append(["Banco Pichincha - Consulta de movimientos"])
    h.append(["Cuenta", "000-999-9999999-9", "Moneda", "Dólares"])
    h.append(["Saldo anterior", v["si"]])
    h.append([])
    h.append(["Fecha", "Descripción", "Nro. Operación", "Cargo", "Abono", "Saldo"])
    for m in movs:
        h.append([dt.datetime(m["a"], m["m"], m["d"]), m["g"], m["op"], m["cargo"] or None, m["abono"] or None, m["saldo"]])
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def csv_(movs, v):
    filas = ["Banco de la Nacion;Cuenta de detracciones 00-999-999999", "Fecha;Descripcion;Referencia;Cargo;Abono;Saldo"]
    for m in movs:
        filas.append("%02d/%02d/%04d;%s;%s;%s;%s;%.2f" % (m["d"], m["m"], m["a"], m["g"], m["op"],
                                                          ("%.2f" % m["cargo"]) if m["cargo"] else "", ("%.2f" % m["abono"]) if m["abono"] else "", m["saldo"]))
    return ("\n".join(filas)).encode("utf-8")


def pdf_dia(movs, v):
    """«BanBif»: la columna de fecha solo trae el DÍA (el mes sale de «Mes: MARZO 2026»); saldo por fila y al final
    «SALDO A LA FECHA»; el banco se reconoce por el código 038 del CCI."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    y = H - 60
    c.setFont("Helvetica", 8)
    c.drawString(40, y, "EMPRESA DEMO S.A.C.")
    c.drawString(380, y, "ESTADO DE CUENTA CONSOLIDADO")
    c.drawString(380, y - 10, "Mes: MARZO 2026")
    c.drawString(40, y - 40, "CTA SOLES CTE 9999999999")
    c.drawString(380, y - 40, "CCI 038-999-999999999999-99")
    y -= 62
    c.setFont("Helvetica-Bold", 7)
    for x, t in [(45, "DIA"), (75, "VALOR"), (160, "CONCEPTO Y Nº DE DOC")]:
        c.drawString(x, y, t)
    c.drawRightString(420, y, "CARGO")
    c.drawRightString(480, y, "ABONO")
    c.drawRightString(550, y, "SALDO")
    y -= 14
    c.setFont("Helvetica", 7)
    for m in movs:
        c.drawString(50, y, str(m["d"]))
        c.drawString(108, y, m["g"][:34])
        c.drawRightString(420 if m["cargo"] else 480, y, fmt(m["cargo"] or m["abono"]))
        c.drawRightString(550, y, fmt(m["saldo"]))
        y -= 11
    c.drawString(108, y, "SALDO A LA FECHA SOL")
    c.drawRightString(550, y, fmt(v["sf"]))
    _pie(c, W)
    c.showPage()
    c.save()
    return buf.getvalue()


def pdf_fecha_al_final(movs, v):
    """«Banco de la Nación»: la FECHA va en la última columna, el saldo solo en el último movimiento de cada día, y los
    totales en un recuadro (con asteriscos de protección en el saldo)."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    y = H - 60
    c.setFont("Helvetica", 8)
    c.drawString(40, y, "EMPRESA DEMO S.A.C.")
    c.drawString(430, y, "ESTADO DE CTA CTE AL :")
    c.drawString(40, y - 10, "AV. EJEMPLO 123 LIMA")
    c.drawString(470, y - 10, "31/03/2026")
    c.drawString(40, y - 30, "NOMBRE DE CUENTA : EMPRESA DEMO S.A.C. - D.LEG.940")
    c.drawString(40, y - 40, "NUMERO DE CUENTA : 00-999-999999")
    y -= 70
    c.setFont("Helvetica-Bold", 7)
    c.drawString(40, y, "CODIFICACION")
    c.drawRightString(200, y, "CARGOS")
    c.drawRightString(300, y, "ABONOS")
    c.drawRightString(400, y, "SALDOS")
    c.drawString(480, y, "DIA")
    c.setFont("Helvetica", 7)
    y -= 20
    c.drawString(40, y, "SALDO ANTERIOR")
    c.drawString(250, y, "28/02/2026")
    c.drawRightString(400, y, fmt(v["si"]))
    y -= 14
    for i, m in enumerate(movs):
        c.drawString(40, y, "EE 0721")
        c.drawRightString(200 if m["cargo"] else 300, y, fmt(m["cargo"] or m["abono"]))
        if i + 1 == len(movs) or movs[i + 1]["d"] != m["d"]:
            c.drawRightString(400, y, fmt(m["saldo"]))
        c.drawString(470, y, "%02d/%02d/%04d" % (m["d"], m["m"], m["a"]))
        y -= 11
    y -= 20
    for x, t in [(80, "TOTAL"), (180, "TOTAL CARGOS"), (280, "TOTAL ABONOS"), (430, "SALDO ACTUAL")]:
        c.drawString(x, y, t)
    y -= 12
    c.drawString(100, y, str(len(movs)))
    c.drawRightString(230, y, fmt(v["cargos"]))
    c.drawRightString(330, y, fmt(v["abonos"]))
    c.drawRightString(540, y, "*******" + fmt(v["sf"]))
    _pie(c, W)
    c.showPage()
    c.save()
    return buf.getvalue()


def varios_meses():
    """Un solo PDF con dos estados de cuenta seguidos (enero y febrero): cada uno empieza en «PAGINA 1 DE n»."""
    import pikepdf
    m1, v1 = generar(11, 35, mes=1)
    m2, v2 = generar(12, 20, mes=2, si=v1["sf"])
    salida = pikepdf.new()
    for datos in (pdf_tipo_a(m1, v1, mes=1), pdf_tipo_a(m2, v2, mes=2)):
        salida.pages.extend(pikepdf.open(io.BytesIO(datos)).pages)
    out = io.BytesIO()
    salida.save(out)
    return out.getvalue(), [v1, v2]


def html_zip(movs, v):
    """«BCP» en página web dentro de un .zip (con el .txt del mismo mes): tabla con COLSPAN/ROWSPAN, montos con signo
    y el RESUMEN armado por un script."""
    import zipfile
    filas = "".join(
        "<TR><TD>%02d/%02d<TD>-/-<TD>%s<TD>INT<TD>-<TD>999-000<TD>%s<TD>-<TD>-<TD>9999<TD>%s<TD>%s</TR>\n" % (
            m["d"], m["m"], m["g"], m["op"], fmt(-m["cargo"]) if m["cargo"] else fmt(m["abono"]), fmt(m["saldo"])) for m in movs)
    resumen = ("<TABLE><TR><TH COLSPAN=8>R E S U M E N</TH></TR><TR><TH ROWSPAN=2>SALDO CONTABLE<BR>AL<BR>01/03/2026</TH>"
               "<TH COLSPAN=2>ABONOS</TH><TH COLSPAN=2>CARGOS</TH><TH COLSPAN=2>INTERESES</TH><TH ROWSPAN=2>SALDO CONTABLE<BR>AL<BR>31/03/2026</TH></TR>"
               "<TR><TH>EFECTIVO<TH>OTROS<TH>CHEQUES<TH>OTROS<TH>ACREEDORES<TH>DEUDORES</TR>"
               "<TR><TD>%s<TD>0.00<TD>%s<TD>0.00<TD>%s<TD>0.00<TD>0.00<TD>%s</TR></TABLE>") % (fmt(v["si"]), fmt(v["abonos"]), fmt(v["cargos"]), fmt(v["sf"]))
    html = ("<HTML><BODY><TABLE><TR><TD>EMPRESA DEMO S.A.C.<TD>CODIGO DE CUENTA<TD>MONEDA</TR>"
            "<TR><TD>AV. EJEMPLO 123<TD>191-9999999-0-99<TD>SOLES</TR></TABLE>\n"
            "<TABLE><TR><TH COLSPAN=12>A C T I V I D A D E S</TH></TR>"
            "<TR><TH ROWSPAN=2>FECHA PROC.<TH ROWSPAN=2>FECHA VALOR<TH ROWSPAN=2>DESCRIPCION<TH ROWSPAN=2>MED. AT.<TH ROWSPAN=2>LUGAR"
            "<TH COLSPAN=5>REFERENCIAS ADICIONALES<TH ROWSPAN=2>CARGO/ABONO<TH ROWSPAN=2>SALDO CONTABLE</TR>"
            "<TR><TH>SUC-AGE<TH>NUM OPER<TH>HORA<TH>ORIGEN<TH>TIPO</TR>\n" + filas + "</TABLE>\n"
            "<SCRIPT language=\"vbscript\">\nSub window_onload()\nbook1.innerHTML =\"" + resumen + "\"\nEnd Sub\n</SCRIPT></BODY></HTML>")
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        z.writestr("ECE-01032026-31032026-1.htm", html.encode("latin-1"))
        z.writestr("ECE-01032026-31032026-1.txt", "texto de maquina del mismo mes\r\n")
    return out.getvalue()


def cronograma():
    """Un documento que NO es estado de cuenta (cronograma de pagos de un préstamo): debe quedar «otro_doc»."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    y = H - 60
    c.setFont("Helvetica-Bold", 11)
    c.drawString(200, y, "Cronograma de Pagos")
    c.setFont("Helvetica", 8)
    c.drawString(60, y - 30, "Nro. Credito 999999   Producto FINANCIAMIENTO - PAGARE   Moneda SOLES")
    y -= 60
    for x, t in [(60, "Nro."), (100, "Vencimiento"), (200, "Saldo Capital"), (300, "Principal"), (380, "Interes"), (450, "Cuota")]:
        c.drawString(x, y, t)
    for i in range(1, 7):
        y -= 12
        c.drawString(65, y, str(i))
        c.drawString(100, y, "%02d/%02d/2026" % (2, i))
        c.drawRightString(260, y, fmt(60000 - i * 10000))
        c.drawRightString(340, y, fmt(10000))
        c.drawRightString(420, y, fmt(350.5))
        c.drawRightString(490, y, fmt(10350.5))
    _pie(c, W)
    c.showPage()
    c.save()
    return buf.getvalue()


MES_LARGO = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SETIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"]


def pdf_saldo_final_al(meses=3):
    """Varios meses seguidos en un PDF, sin «PAGINA 1 DE n»: cada mes se reconoce por la fecha de corte del encabezado.
    El saldo anterior va arriba como «Saldo Final al 31 de Diciembre» y el del mes abajo con los totales en sus columnas."""
    import calendar
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    si, vs = 4000.0, []
    for k in range(meses):
        mes = k + 1
        movs, v = generar(20 + k, 18, mes=mes, si=si)
        vs.append(v)
        ult = calendar.monthrange(2026, mes)[1]
        y = H - 50
        c.setFont("Helvetica-Bold", 11)
        c.drawString(40, y, "ESTADO DE CUENTA CORRIENTE")
        c.setFont("Helvetica", 8)
        c.drawString(40, y - 14, "EMPRESA DEMO S.A.C.     CUENTA 000-9999999    MONEDA SOLES")
        c.drawString(40, y - 26, "Del 01-%s-2026 al %02d-%s-2026" % (MES[mes - 1], ult, MES[mes - 1]))
        y -= 50
        for x, t in [(40, "FECHA"), (90, "FECHA VALOR"), (160, "DESCRIPCION"), (400, "CARGOS"), (470, "ABONOS"), (540, "SALDO")]:
            (c.drawRightString if x >= 400 else c.drawString)(x, y, t)
        y -= 14
        ant = MES_LARGO[(mes - 2) % 12]
        c.drawString(160, y, "Saldo Final al %d de %s" % (calendar.monthrange(2026 if mes > 1 else 2025, (mes - 2) % 12 + 1)[1], ant.title()))
        c.drawRightString(540, y, fmt(si))
        for m in movs:
            y -= 12
            c.drawString(40, y, "%02d/%02d" % (m["d"], mes))
            c.drawString(90, y, "%02d/%02d" % (m["d"], mes))
            c.drawString(160, y, m["g"])
            c.drawRightString(400 if m["cargo"] else 470, y, fmt(m["cargo"] or m["abono"]))
            c.drawRightString(540, y, fmt(m["saldo"]))
        y -= 14
        c.drawString(160, y, "Saldo Final al %d de %s" % (ult, MES_LARGO[mes - 1].title()))
        c.drawRightString(400, y, fmt(v["cargos"]))
        c.drawRightString(470, y, fmt(v["abonos"]))
        c.drawRightString(540, y, fmt(v["sf"]))
        _pie(c, W)
        c.showPage()
        si = v["sf"]
    c.save()
    return buf.getvalue(), vs


def pedido_duplicado():
    """Constancia del banco por un pedido de duplicado: menciona «estado de cuenta» pero no lo es → «otro_doc»."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    c.setFont("Helvetica-Bold", 12)
    c.drawString(150, H - 60, "PETICION DE DUPLICADO DE ESTADO DE CUENTA")
    c.setFont("Helvetica", 9)
    for i, t in enumerate(["Cliente: EMPRESA DEMO S.A.C.", "Cuenta: 0000-0000-0000000000", "Periodo solicitado: MARZO 2026",
                           "Fecha de solicitud: 05/04/2026", "Comision: 0.00"]):
        c.drawString(60, H - 100 - 14 * i, t)
    _pie(c, W)
    c.showPage()
    c.save()
    return buf.getvalue()


def con_carta():
    """Estado de cuenta con una carta del banco pegada al final (aviso de tarifas, con su propia «PAGINA 1 DE 1»):
    la carta no es otro estado de cuenta, el archivo debe salir como UNO solo."""
    import pikepdf
    m, v = generar(21, 25, mes=4)
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    c.setFont("Helvetica", 9)
    c.drawString(W - 140, H - 40, "PAGINA 1 DE 1")
    for i, t in enumerate(["15 de marzo de 2026", "Estimado cliente:", "Le informamos que a partir del 15 de mayo del 2026 nuestro tarifario",
                           "se modificara de acuerdo al siguiente detalle:", "Tarifa vigente 10.00   Tarifa nueva 12.00"]):
        c.drawString(60, H - 90 - 14 * i, t)
    _pie(c, W)
    c.showPage()
    c.save()
    salida = pikepdf.new()
    for datos in (pdf_tipo_a(m, v, mes=4), buf.getvalue()):
        salida.pages.extend(pikepdf.open(io.BytesIO(datos)).pages)
    out = io.BytesIO()
    salida.save(out)
    return out.getvalue(), v


def hacer(carpeta):
    os.makedirs(carpeta, exist_ok=True)
    casos = []
    for nombre, semilla, n, f in [("a_bcp.pdf", 1, 45, pdf_tipo_a), ("b_bbva.pdf", 2, 90, pdf_tipo_b), ("c_interbank.pdf", 3, 70, pdf_tipo_c)]:
        movs, v = generar(semilla, n)
        datos = f(movs, v)
        open(os.path.join(carpeta, nombre), "wb").write(datos)
        casos.append((nombre, v))
        if nombre.startswith("c_"):
            open(os.path.join(carpeta, "d_escaneado.pdf"), "wb").write(escanear(datos))
            casos.append(("d_escaneado.pdf", v))
    movs, v = generar(4, 40, si=1500.0)
    open(os.path.join(carpeta, "e_pichincha.xlsx"), "wb").write(excel(movs, v))
    casos.append(("e_pichincha.xlsx", v))
    movs, v = generar(5, 30, si=800.0)
    open(os.path.join(carpeta, "f_nacion.csv"), "wb").write(csv_(movs, v))
    casos.append(("f_nacion.csv", v))
    movs, v = generar(6, 25, si=3000.0)
    open(os.path.join(carpeta, "g_solo_dia.pdf"), "wb").write(pdf_dia(movs, v))
    casos.append(("g_solo_dia.pdf", v))
    movs, v = generar(8, 30, si=900.0)
    open(os.path.join(carpeta, "h_fecha_al_final.pdf"), "wb").write(pdf_fecha_al_final(movs, v))
    casos.append(("h_fecha_al_final.pdf", v))
    movs, v = generar(9, 40, si=5000.0)
    open(os.path.join(carpeta, "i_web.zip"), "wb").write(html_zip(movs, v))
    casos.append(("i_web.zip", v))
    return casos


if __name__ == "__main__":
    import sys
    for a, v in hacer(sys.argv[1] if len(sys.argv) > 1 else "ejemplos"):
        print(a, v["n"])
