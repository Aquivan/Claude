"""
🏦 Bancos · Grupo — abrir un estado de cuenta (PDF con texto, PDF escaneado, Excel o CSV) y leerlo de punta a punta.

  leer_estado(datos, nombre, opciones) → {banco, cuenta, moneda, desde, hasta, periodo, rucs, metodo, paginas,
                                           movimientos: [...], cuadre: {...}, avisos: [...]}

Orden de métodos (se queda con el primero que CUADRA; si ninguno cuadra, con el que menos diferencia deja):
  1. texto del PDF (pdfplumber)              → exacto y rápido
  2. OCR por página (RapidOCR · PP-OCR)       → páginas escaneadas o sin texto
  3. Docling (si está instalado y encendido)  → tablas de formatos raros
  4. IA (si está encendida y hay clave)       → último recurso; la hace bk_ia.py
Un PDF con contraseña se abre con pikepdf probando las contraseñas guardadas en la hoja.
"""
import csv
import datetime as dt
import io
import re

from bk_bancos import detectar_banco, cuenta_de, moneda_de, periodo_de, rucs_de, banco_por_clave
from bk_motor import movimientos
from bk_cuadre import ordenar, cuadrar

DPI_OCR = 220
MIN_LETRAS_TEXTO = 40     # una página con menos letras que esto se lee con OCR


# ------------------------------------------------------------------ PDF con contraseña

def abrir_pdf(datos, contrasenas=()):
    """Devuelve (bytes del PDF sin contraseña, tenía_contraseña). Lanza ValueError si ninguna contraseña sirve."""
    try:
        import pikepdf
    except Exception:  # noqa: BLE001   (sin pikepdf: se intenta tal cual)
        return datos, False
    try:
        with pikepdf.open(io.BytesIO(datos)):
            return datos, False
    except pikepdf.PasswordError:
        pass
    for c in [c for c in contrasenas if c]:
        try:
            with pikepdf.open(io.BytesIO(datos), password=str(c)) as p:
                out = io.BytesIO()
                p.save(out)
                return out.getvalue(), True
        except pikepdf.PasswordError:
            continue
    raise ValueError("PDF con contraseña: ninguna de las contraseñas guardadas (⚙️ Config) sirvió")


# ------------------------------------------------------------------ PDF → palabras

def palabras_texto(datos):
    """[{n, words, letras, ancho, alto}] del texto del PDF."""
    import pdfplumber
    out = []
    with pdfplumber.open(io.BytesIO(datos)) as pdf:
        for i, p in enumerate(pdf.pages):
            try:
                ws = p.extract_words(x_tolerance=1.5, y_tolerance=2.5, keep_blank_chars=False, use_text_flow=False)
            except Exception:  # noqa: BLE001
                ws = []
            words = [{"t": w["text"], "x0": float(w["x0"]), "x1": float(w["x1"]), "top": float(w["top"]), "bottom": float(w["bottom"])}
                     for w in ws if str(w.get("text", "")).strip()]
            out.append({"n": i + 1, "words": words, "letras": sum(len(w["t"]) for w in words),
                        "ancho": float(p.width), "alto": float(p.height)})
    return out


_OCR = {}


def motor_ocr():
    if "m" not in _OCR:
        try:
            import logging
            from rapidocr import RapidOCR
            logging.getLogger("RapidOCR").setLevel(logging.ERROR)
            _OCR["m"] = RapidOCR()
        except Exception as e:  # noqa: BLE001
            print("::warning::Sin OCR (" + str(e)[:80] + ")")
            _OCR["m"] = None
    return _OCR["m"]


def _ocr_imagen(img, escala):
    """Palabras de una imagen (numpy RGB) en puntos de PDF (escala = 72 / dpi)."""
    m = motor_ocr()
    if m is None:
        return []
    r = m(img, return_word_box=True)
    words = []
    wr = getattr(r, "word_results", None)
    if wr:
        for linea in wr:
            for item in linea or []:
                t, _conf, caja = item[0], item[1], item[2]
                xs = [p[0] for p in caja]
                ys = [p[1] for p in caja]
                if str(t).strip():
                    words.append({"t": str(t), "x0": min(xs) * escala, "x1": max(xs) * escala, "top": min(ys) * escala, "bottom": max(ys) * escala})
    elif r.boxes is not None:   # sin cajas por palabra: cada renglón del OCR se reparte por espacios
        for caja, t in zip(r.boxes, r.txts or []):
            xs = [p[0] for p in caja]
            ys = [p[1] for p in caja]
            partes = str(t).split()
            if not partes:
                continue
            x0, x1 = min(xs), max(xs)
            paso = (x1 - x0) / max(1, len(str(t)))
            pos = 0
            for pz in partes:
                i = str(t).find(pz, pos)
                words.append({"t": pz, "x0": (x0 + i * paso) * escala, "x1": (x0 + (i + len(pz)) * paso) * escala,
                              "top": min(ys) * escala, "bottom": max(ys) * escala})
                pos = i + len(pz)
    return words


def _enderezar(img):
    """Endereza una página escaneada torcida (hasta ±8°) con OpenCV; si no hay OpenCV, la deja igual."""
    try:
        import cv2
        import numpy as np
    except Exception:  # noqa: BLE001
        return img
    g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    _, b = cv2.threshold(g, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    lin = cv2.HoughLinesP(b, 1, np.pi / 720, threshold=200, minLineLength=img.shape[1] // 4, maxLineGap=20)
    angulos = []
    if lin is not None:
        for x1, y1, x2, y2 in lin.reshape(-1, 4):
            a = np.degrees(np.arctan2(y2 - y1, x2 - x1))
            if abs(a) < 8:
                angulos.append(a)
    if not angulos:   # sin líneas de tabla: por las palabras (renglones de texto)
        pts = np.column_stack(np.where(b > 0))
        if len(pts) < 500:
            return img
        a = cv2.minAreaRect(pts[:, ::-1].astype(np.float32))[-1]
        a = a - 90 if a > 45 else a
        angulos = [a] if abs(a) < 8 else []
    if not angulos:
        return img
    a = float(np.median(angulos))
    if abs(a) < 0.3:
        return img
    h, w = img.shape[:2]
    M = cv2.getRotationMatrix2D((w / 2, h / 2), a, 1.0)
    return cv2.warpAffine(img, M, (w, h), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))


def palabras_ocr(datos, paginas=None, dpi=DPI_OCR):
    """OCR de las páginas pedidas (todas si None)."""
    import numpy as np
    import pypdfium2 as pdfium
    pdf = pdfium.PdfDocument(datos)
    out = []
    try:
        for i in range(len(pdf)):
            if paginas is not None and (i + 1) not in paginas:
                continue
            p = pdf[i]
            img = np.array(p.render(scale=dpi / 72).to_pil().convert("RGB"))
            img = _enderezar(img)
            words = _ocr_imagen(img, 72 / dpi)
            out.append({"n": i + 1, "words": words, "letras": sum(len(w["t"]) for w in words), "ocr": True})
    finally:
        pdf.close()
    return out


# ------------------------------------------------------------------ Excel / CSV → «palabras» (cada celda es una)

def _celda_txt(v):
    if v is None:
        return ""
    if isinstance(v, (dt.datetime, dt.date)):
        return v.strftime("%d/%m/%Y")
    if isinstance(v, float):
        return "%.2f" % v if abs(v - round(v)) > 1e-9 or abs(v) < 1e7 else str(int(v))
    if isinstance(v, int):
        return str(v) if abs(v) >= 1e5 else "%.2f" % v
    return str(v).strip()


def _filas_a_pagina(filas, n=1):
    words = []
    for r, fila in enumerate(filas):
        for c, v in enumerate(fila):
            t = _celda_txt(v)
            if t:
                words.append({"t": t, "x0": c * 100.0, "x1": c * 100.0 + 90, "top": r * 12.0, "bottom": r * 12.0 + 9, "celda": True})
    return {"n": n, "words": words, "letras": sum(len(w["t"]) for w in words)}


def paginas_excel(datos, nombre):
    nom = nombre.lower()
    if nom.endswith(".csv") or nom.endswith(".txt"):
        txt = None
        for cod in ("utf-8-sig", "latin-1"):
            try:
                txt = datos.decode(cod)
                break
            except UnicodeDecodeError:
                continue
        sep = max([";", ",", "\t", "|"], key=lambda s: txt[:4000].count(s))
        filas = list(csv.reader(io.StringIO(txt), delimiter=sep))
        # en CSV los números llegan como texto: «1234.5» → con 2 decimales para que se reconozcan como monto
        filas = [[(("%.2f" % float(x.replace(",", ""))) if re.fullmatch(r"-?\d+(?:,\d{3})*\.\d{1,2}|-?\d+\.\d", x.strip()) else x) for x in f] for f in filas]
        return [_filas_a_pagina(filas)]
    if nom.endswith(".xls"):
        import xlrd
        libro = xlrd.open_workbook(file_contents=datos)
        out = []
        for k, hoja in enumerate(libro.sheets()):
            filas = []
            for r in range(hoja.nrows):
                fila = []
                for c in range(hoja.ncols):
                    cel = hoja.cell(r, c)
                    v = cel.value
                    if cel.ctype == xlrd.XL_CELL_DATE:
                        v = dt.datetime(*xlrd.xldate_as_tuple(v, libro.datemode))
                    fila.append(v)
                filas.append(fila)
            out.append(_filas_a_pagina(filas, k + 1))
        return out
    import openpyxl
    libro = openpyxl.load_workbook(io.BytesIO(datos), data_only=True, read_only=True)
    return [_filas_a_pagina([list(f) for f in h.iter_rows(values_only=True)], k + 1) for k, h in enumerate(libro.worksheets)]


# ------------------------------------------------------------------ Docling (respaldo opcional)

def paginas_docling(datos):
    """Tablas que reconoce Docling → «palabras» por celda (una página por tabla). [] si Docling no está instalado."""
    try:
        from docling.document_converter import DocumentConverter, DocumentStream
    except Exception:  # noqa: BLE001
        return []
    conv = DocumentConverter()
    doc = conv.convert(DocumentStream(name="estado.pdf", stream=io.BytesIO(datos))).document
    out = []
    for k, tabla in enumerate(doc.tables):
        df = tabla.export_to_dataframe()
        filas = [list(map(str, df.columns))] + [[str(x) for x in fila] for fila in df.itertuples(index=False)]
        pg = tabla.prov[0].page_no if getattr(tabla, "prov", None) else k + 1
        p = _filas_a_pagina(filas, pg)
        out.append(p)
    return out


# ------------------------------------------------------------------ leer un estado de cuenta

def _texto_cabecera(p, primera=True):
    """Texto de la parte de ARRIBA de una página: lo que está antes de los títulos de la tabla (o el primer tercio).
    Las descripciones de los movimientos nombran otros bancos («TRANSF. A BCP»): no deben decidir el banco."""
    from bk_motor import lineas, buscar_titulos
    lins = lineas(p["words"])
    fin, cols = buscar_titulos(lins)
    if cols:
        tope = lins[fin]["top"]
    elif not primera:
        return ""     # una página siguiente sin títulos es solo movimientos
    else:
        alto = max([w["bottom"] for w in p["words"]] or [800])
        tope = alto * 0.33
    return "\n".join(L["texto"] for L in lins if L["bottom"] <= tope + 1)


def _cabecera(paginas, nombre):
    arriba = "\n".join(_texto_cabecera(p, k == 0) for k, p in enumerate(paginas[:2]) if p["words"])
    todo = "\n".join(" ".join(w["t"] for w in sorted(p["words"], key=lambda w: (round(w["top"]), w["x0"]))) for p in paginas[:2])
    banco = detectar_banco(arriba, nombre)
    if banco[0] == "OTRO":
        banco = detectar_banco(todo, nombre)
    desde, hasta = periodo_de(arriba)
    if not desde:
        desde, hasta = periodo_de(todo)
    return {"banco": banco[0], "banco_nombre": banco[1], "cuenta": cuenta_de(arriba) or cuenta_de(todo),
            "moneda": moneda_de(arriba) if arriba.strip() else moneda_de(todo), "desde": desde, "hasta": hasta, "rucs": rucs_de(arriba)}


def _intento(paginas, cab, metodo):
    crudo = movimientos(paginas)
    movs = ordenar(crudo, cab["desde"], cab["hasta"])
    cu = cuadrar(movs, crudo["res"])
    return {"metodo": metodo, "movimientos": movs, "cuadre": cu, "columnas": [c["rol"] for c in crudo["cols"]]}


def _peor(a, b):
    """¿El intento a es peor que b? (cuadra > sin_saldo con filas > diferencia chica > diferencia grande)."""
    rango = {"cuadra": 0, "sin_saldo": 1, "diferencia": 2}

    def clave(x):
        cu = x["cuadre"]
        return (rango[cu["estado"]] if cu["n"] else 9, abs(cu["diferencia"] or 0) + cu["filas_mal"] * 1000, -cu["n"])
    return clave(a) > clave(b)


def leer_estado(datos, nombre, opciones=None):
    o = opciones or {}
    avisos = []
    nom = nombre.lower()
    if nom.endswith((".xlsx", ".xlsm", ".xls", ".csv", ".txt")):
        pags = paginas_excel(datos, nombre)
        cab = _cabecera(pags, nombre)
        mejor = _intento(pags, cab, "excel")
        return _final(cab, mejor, len(pags), avisos, o)

    datos, tenia_clave = abrir_pdf(datos, o.get("contrasenas") or ())
    if tenia_clave:
        avisos.append("PDF con contraseña (se abrió con una guardada)")
    pags = palabras_texto(datos)
    sin_texto = [p["n"] for p in pags if p["letras"] < MIN_LETRAS_TEXTO]
    if sin_texto and o.get("ocr", True):
        ocr = {p["n"]: p for p in palabras_ocr(datos, set(sin_texto))}
        pags = [ocr.get(p["n"], p) for p in pags]
        if ocr:
            avisos.append("%d de %d página(s) leídas con OCR (escaneadas)" % (len(ocr), len(pags)))
    cab = _cabecera(pags, nombre)
    metodo = "ocr" if len(sin_texto) == len(pags) else ("texto+ocr" if sin_texto else "texto")
    mejor = _intento(pags, cab, metodo)

    # respaldo 1: si con texto no cuadró, probar OCR de todo (a veces el texto del PDF viene desordenado)
    if mejor["cuadre"]["estado"] != "cuadra" and metodo == "texto" and o.get("ocr", True) and o.get("reintentar_ocr", True):
        try:
            p2 = palabras_ocr(datos)
            otro = _intento(p2, cab, "ocr")
            if _peor(mejor, otro):
                mejor = otro
                avisos.append("se leyó mejor con OCR que con el texto del PDF")
        except Exception as e:  # noqa: BLE001
            avisos.append("OCR de respaldo falló: " + str(e)[:80])
    # respaldo 2: Docling
    if mejor["cuadre"]["estado"] != "cuadra" and o.get("docling"):
        try:
            p3 = paginas_docling(datos)
            if p3:
                otro = _intento(p3, cab, "docling")
                if _peor(mejor, otro):
                    mejor = otro
                    avisos.append("se leyó mejor con Docling")
        except Exception as e:  # noqa: BLE001
            avisos.append("Docling falló: " + str(e)[:80])
    # respaldo 3: IA (bk_ia.py), solo si está encendida
    if mejor["cuadre"]["estado"] != "cuadra" and o.get("ia_clave"):
        try:
            import bk_ia
            otro = bk_ia.leer(datos, cab, o)
            if otro and _peor(mejor, otro):
                mejor = otro
                avisos.append("se leyó mejor con la IA")
        except Exception as e:  # noqa: BLE001
            avisos.append("IA falló: " + str(e)[:80])
    return _final(cab, mejor, len(pags), avisos, o)


def _final(cab, mejor, npag, avisos, o):
    movs = mejor["movimientos"]
    desde, hasta = cab["desde"], cab["hasta"]
    fechas = sorted(m["fecha"] for m in movs if m["fecha"])
    if not desde and fechas:
        desde, hasta = fechas[0], fechas[-1]
        avisos.append("periodo deducido de las fechas de los movimientos")
    if desde and hasta and fechas:
        fuera = [f for f in fechas if f < desde or f > hasta]
        if fuera:
            avisos.append("%d movimiento(s) con fecha fuera del periodo" % len(fuera))
    periodo = (hasta or desde or "")[:7].replace("-", "")
    b = banco_por_clave(cab["banco"])
    return dict(cab, banco_nombre=b[1], desde=desde, hasta=hasta, periodo=periodo, metodo=mejor["metodo"], paginas=npag,
                columnas=mejor.get("columnas", []), movimientos=movs, cuadre=mejor["cuadre"],
                avisos=avisos + mejor["cuadre"]["avisos"])
