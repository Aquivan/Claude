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


def pdf_tipo_a(movs, v):
    """«BCP»: títulos en dos renglones, fechas 02MAR, cargo y abono aparte, sin saldo por fila, saldos en un recuadro."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    por_pag = 28
    for k in range(0, len(movs), por_pag):
        y = H - 50
        c.setFont("Helvetica-Bold", 12)
        c.drawString(40, y, "BANCO DE CREDITO DEL PERU")
        c.setFont("Helvetica", 8)
        c.drawString(40, y - 14, "ESTADO DE CUENTA CORRIENTE      EMPRESA DEMO S.A.C.   RUC 20999999991")
        c.drawString(40, y - 26, "CUENTA: 191-9999999-0-99   MONEDA: SOLES   DEL 01/03/2026 AL 31/03/2026")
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
    return casos


if __name__ == "__main__":
    import sys
    for a, v in hacer(sys.argv[1] if len(sys.argv) > 1 else "ejemplos"):
        print(a, v["n"])
