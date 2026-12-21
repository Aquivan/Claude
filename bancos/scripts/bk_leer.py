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

from bk_bancos import plano, detectar_banco, banco_por_cuenta, tipo_documento, cuenta_de, moneda_de, periodo_de, rucs_de, banco_por_clave
from bk_motor import movimientos
from bk_cuadre import ordenar, cuadrar

DPI_OCR = 220
MIN_LETRAS_TEXTO = 40     # una página con menos letras que esto se lee con OCR


# ------------------------------------------------------------------ PDF con contraseña

def abrir_pdf(datos, contrasenas=()):
    """Devuelve (bytes del PDF sin contraseña, tenía_contraseña). Lanza ValueError si ninguna contraseña sirve.
    Algunos bancos (BCP por la web) ponen basura antes de «%PDF» (ej. «$BOP$»): se salta."""
    k = datos.find(b"%PDF", 0, 4096)
    if k > 0:
        datos = datos[k:]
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
                global _CLAVE_USADA
                _CLAVE_USADA = str(c)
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
                if not isinstance(item, (list, tuple)) or len(item) < 3:
                    continue      # página en blanco: el OCR no devuelve cajas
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


def palabras_ocr(datos, paginas=None, dpi=DPI_OCR, enderezar=True):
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
            if enderezar:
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
    if nom.endswith((".xls", ".xlsx")) and datos.lstrip()[:1] == b"<":
        return paginas_html(datos)              # muchos portales bancarios bajan «.xls» que en realidad es una página web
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


# ------------------------------------------------------------------ página web (.htm) → «palabras» por celda

def _tablas_html(txt):
    """Filas de todas las tablas de un HTML: [[(texto, columna, ancho_en_columnas), …], …] respetando COLSPAN y
    ROWSPAN. Tolera HTML viejo sin etiquetas de cierre (BCP)."""
    from html.parser import HTMLParser

    class P(HTMLParser):
        def __init__(self):
            super().__init__(convert_charrefs=True)
            self.tablas, self.fila, self.celda = [], None, None

        def _cerrar_celda(self):
            if self.celda is not None and self.fila is not None:
                self.fila.append(self.celda)
            self.celda = None

        def _cerrar_fila(self):
            self._cerrar_celda()
            if self.fila is not None and self.tablas:
                self.tablas[-1].append(self.fila)
            self.fila = None

        def handle_starttag(self, tag, attrs):
            a = {k.lower(): (v or "") for k, v in attrs}
            if tag == "table":
                self._cerrar_fila()
                self.tablas.append([])
            elif tag == "tr":
                self._cerrar_fila()
                if not self.tablas:
                    self.tablas.append([])
                self.fila = []
            elif tag in ("td", "th"):
                self._cerrar_celda()
                if self.fila is None:
                    self.fila = []
                num = lambda v: max(1, min(50, int(v))) if str(v).strip().isdigit() else 1
                self.celda = {"t": "", "cs": num(a.get("colspan", 1)), "rs": num(a.get("rowspan", 1))}
            elif tag == "br" and self.celda is not None:
                self.celda["t"] += " "

        def handle_endtag(self, tag):
            if tag in ("td", "th"):
                self._cerrar_celda()
            elif tag == "tr":
                self._cerrar_fila()
            elif tag == "table":
                self._cerrar_fila()

        def handle_data(self, data):
            if self.celda is not None:
                self.celda["t"] += data

    pa = P()
    pa.feed(txt)
    pa.close()
    pa._cerrar_fila()
    salida = []
    for tabla in pa.tablas:
        ocupado = {}      # (fila, columna) tomadas por un ROWSPAN de arriba
        filas = []
        for r, fila in enumerate(tabla):
            c, out = 0, []
            for cel in fila:
                while ocupado.get((r, c)):
                    c += 1
                t = re.sub(r"\s+", " ", cel["t"]).strip()
                out.append((t, c, cel["cs"]))
                for dr in range(1, cel["rs"]):
                    for dc in range(cel["cs"]):
                        ocupado[(r + dr, c + dc)] = True
                c += cel["cs"]
            filas.append(out)
        salida.append(filas)
    return salida


def paginas_html(datos):
    """Estado de cuenta en página web (BCP lo manda dentro del .zip): cada celda es una «palabra»; una celda que abarca
    varias columnas es igual de ancha. Entre tabla y tabla queda un espacio (así no se mezclan)."""
    txt = None
    for cod in ("utf-8", "latin-1"):
        try:
            txt = datos.decode(cod)
            break
        except UnicodeDecodeError:
            continue
    # BCP arma el recuadro RESUMEN con un script («book1.innerHTML = "<TABLE>…"»): se saca ese HTML del script
    txt = re.sub(r"<script[^>]*>(.*?)</script>",
                 lambda m: " ".join(re.findall(r"innerHTML\s*=\s*\"(.*?)\"\s*$", m.group(1), re.M | re.S | re.I)),
                 txt or "", flags=re.S | re.I)
    words, top = [], 0.0
    for tabla in _tablas_html(txt):
        for fila in tabla:
            for t, c, cs in fila:
                if t and t not in ("-", "-/-"):
                    words.append({"t": t, "x0": c * 100.0, "x1": (c + cs) * 100.0 - 10, "top": top, "bottom": top + 9, "celda": True})
            top += 12.0
        top += 36.0
    return [{"n": 1, "words": words, "letras": sum(len(w["t"]) for w in words)}]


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


RX_FECHA_LARGA = re.compile(r"(?<![\d/-])(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})(?![\d/-])")


def _texto_libre(paginas):
    """Texto de las primeras páginas SIN los renglones de movimientos (los que empiezan con fecha): cabecera y pie.
    Ahí está la cuenta del cliente; en las descripciones hay cuentas de otros (transferencias)."""
    from bk_motor import lineas, fecha_partes
    out = []
    for p in paginas[:2]:
        for L in lineas(p["words"]):
            if L["w"] and fecha_partes(L["w"][0]["t"]):
                continue
            out.append(L["texto"])
    return "\n".join(out)


def _texto_movs(paginas):
    """Los renglones de movimientos (los que empiezan con fecha) de las primeras páginas."""
    from bk_motor import lineas, fecha_partes
    return "\n".join(L["texto"] for p in paginas[:2] for L in lineas(p["words"]) if L["w"] and fecha_partes(L["w"][0]["t"]))


def _anio_nombre(nombre):
    """Fecha de corte que a veces trae el nombre del archivo: «…-260131» (AAMMDD), «01-26» (MM-AA), «2026»."""
    n = re.sub(r"\.[A-Za-z]+$", "", nombre or "")
    m = re.search(r"(?<!\d)(2\d)(0[1-9]|1[0-2])([0-3]\d)(?!\d)", n)
    if m and 1 <= int(m.group(3)) <= 31:
        return "20%s-%s-%s" % m.group(1, 2, 3)
    m = re.search(r"(?<!\d)(0[1-9]|1[0-2])[-_. ](2\d)(?!\d)", n)
    if m:
        return "20%s-%s-28" % (m.group(2), m.group(1))
    m = re.search(r"(?<!\d)(20[2-3]\d)(?!\d)", n)
    if m:
        return "%s-12-31" % m.group(1)
    return ""


# Empresas del grupo que manda la hoja (ruc + nombre) para reconocer de quién es un estado de cuenta que no trae el RUC
# arriba (BanBif pone solo el nombre). Nunca se imprimen.
_EMPRESAS = []
_CLAVE_USADA = ""      # la contraseña que abrió el PDF: si es el RUC de una empresa del grupo, el estado de cuenta es de ella
_SUFIJOS = re.compile(r"\b(?:E ?I ?R ?L|S ?A ?C|S ?A ?A|S ?R ?L|S ?A|SOCIEDAD ANONIMA(?: CERRADA| ABIERTA)?|EMPRESA INDIVIDUAL DE RESPONSABILIDAD LIMITADA|SOCIEDAD COMERCIAL DE RESPONSABILIDAD LIMITADA)\b")


def _limpio(t):
    t = re.sub(r"[^A-Z0-9Ñ ]", " ", plano(t))
    return re.sub(r"\s+", " ", t).strip()


def _nucleo(nombre):
    return re.sub(r"\s+", " ", _SUFIJOS.sub(" ", _limpio(nombre or ""))).strip()


_OCR_IGUAL = str.maketrans("01L58", "OIISB")


def _parecido(nucleo, texto):
    """0..1: lo más parecido al nombre (sin espacios) dentro del texto (sin espacios). Aguanta errores de OCR y espacios
    de más o de menos («A & B» = «A&B», «CORPORACI0N»)."""
    import difflib
    # letras que el escáner confunde: 0/O, 1/l/I, 5/S, 8/B (se igualan en los dos lados)
    n, t = (re.sub(r"\s+", "", x).translate(_OCR_IGUAL) for x in (nucleo, texto))
    if not n or not t:
        return 0.0
    if n in t:
        return 1.0
    mejor = 0.0
    for L in (len(n) - 1, len(n), len(n) + 1):
        for i in range(0, max(1, len(t) - L + 1)):
            sm = difflib.SequenceMatcher(None, n, t[i:i + L])
            if sm.real_quick_ratio() > mejor and sm.quick_ratio() > mejor:
                mejor = max(mejor, sm.ratio())
    return mejor


def rucs_por_nombre(arriba, empresas):
    """RUC de la empresa del grupo cuyo nombre sale en el texto (sin «E.I.R.L.», «S.A.C.»…). 1) el nombre seguido;
    2) todas sus palabras (personas: «APELLIDO NOMBRE» o «NOMBRE APELLIDO»); 3) parecido de 88 % o más (OCR, espacios).
    Solo si es UNA empresa: si dos son igual de posibles, no adivina."""
    if not empresas or not arriba:
        return []
    t = " " + _limpio(arriba) + " "
    pal = set(t.split())
    seguidos, sueltos, parecidos = [], [], []
    for e in empresas:
        ruc = re.sub(r"\D", "", str(e.get("ruc") or ""))
        nucleo = _nucleo(e.get("nombre"))
        if len(ruc) != 11 or len(nucleo) < 4:
            continue
        if " " + nucleo + " " in t:
            seguidos.append((len(nucleo), ruc, nucleo))
        elif len(nucleo.split()) >= 2 and all(w in pal for w in nucleo.split()):
            sueltos.append((len(nucleo), ruc, nucleo))
        elif len(nucleo.replace(" ", "")) >= 8:
            r = _parecido(nucleo, t)
            if r >= 0.88:
                parecidos.append((round(r, 3), ruc, nucleo))
    for l in (seguidos, sueltos, parecidos):
        if l:
            # «ANDINA» dentro de «COMERCIAL ANDINA»: queda el nombre más largo; dos empresas distintas: no adivina
            l = [x for x in l if not any(x[2] != y[2] and x[2] in y[2] for y in l)]
            l.sort(reverse=True)
            if len({x[1] for x in l}) == 1:
                return [l[0][1]]
            return []
    return []


def pista_nombre(texto, empresas):
    """Para el registro público: cuánto se parece (en %) el texto al nombre más parecido de una empresa. Solo el número."""
    t = _limpio(texto or "")
    return int(round(100 * max([_parecido(_nucleo(e.get("nombre")), t) for e in empresas or [] if len(_nucleo(e.get("nombre"))) >= 4] or [0])))


RX_MONTO_LINEA = re.compile(r"\d[\d,.]*[.,]\d{2}(?!\d)")


RX_TITULAR = re.compile(r"(?:NOMBRE DE (?:LA )?CUENTA|TITULAR(?: DE LA CUENTA)?|CLIENTE|RAZON SOCIAL|SENOR(?:ES)?|SR\.?(?:ES)?)\s*:\s*"
                        r"([A-Z0-9Ñ&.,'/ \-]{4,90}?)(?=\s{2,}|\s+(?:RUC|R\.U\.C|CUENTA|N(?:RO|°)|NUMERO|MONEDA|FECHA|DIRECCION|PERIODO|DEL\b)|$)", re.M)


def titular_de(texto):
    """Nombre del titular de la cuenta según la cabecera («NOMBRE DE CUENTA : …», «TITULAR: …», «CLIENTE: …»). Solo se
    usa para mostrarlo en la hoja (nunca en el registro público) y como pista para la IA. '' si no lo dice."""
    for L in plano(texto or "").split("\n"):
        m = RX_TITULAR.search(L)
        if m:
            t = re.sub(r"\s+", " ", m.group(1))
            t = re.sub(r"\bD\.?\s?LEG\.?.*$", "", t).strip(" .,-")      # «D.LEG. 940» = cuenta de detracciones, no es parte del nombre
            if len(re.sub(r"[^A-ZÑ]", "", t)) >= 4:
                return t[:90]
    return ""


def _ruc_por_clave():
    """El banco puso como contraseña el RUC del cliente: si abrió con el RUC de una empresa del grupo, es de esa empresa."""
    c = re.sub(r"\D", "", _CLAVE_USADA or "")
    if len(c) == 11 and any(re.sub(r"\D", "", str(e.get("ruc") or "")) == c for e in _EMPRESAS):
        return [c]
    return []


def _cabecera(paginas, nombre):
    arriba = "\n".join(_texto_cabecera(p, k == 0) for k, p in enumerate(paginas[:2]) if p["words"])
    todo = "\n".join(" ".join(w["t"] for w in sorted(p["words"], key=lambda w: (round(w["top"]), w["x0"]))) for p in paginas[:2])
    libre = _texto_libre(paginas)
    banco = detectar_banco(arriba, nombre)
    cuenta = cuenta_de(arriba) or cuenta_de(libre) or cuenta_de(todo)
    if banco[0] == "OTRO":       # el formato del número de cuenta también dice el banco (191-1234567-0-12 = BCP)
        banco = banco_por_cuenta(cuenta)
    if banco[0] == "OTRO":
        banco = detectar_banco(todo, nombre)
    desde, hasta = periodo_de(arriba)
    if not desde:
        desde, hasta = periodo_de(todo)
    if not desde:     # «ECE-01012026-31012026-…» (BCP): del día al día, en el nombre del archivo
        m = re.search(r"(?<!\d)([0-3]\d)([01]\d)(20\d{2})[-_ ]([0-3]\d)([01]\d)(20\d{2})(?!\d)", nombre or "")
        if m:
            desde, hasta = "%s-%s-%s" % (m.group(3), m.group(2), m.group(1)), "%s-%s-%s" % (m.group(6), m.group(5), m.group(4))
    # sin periodo escrito: la fecha de corte (BBVA la pone al pie) o la del nombre del archivo; solo sirve para saber
    # el año de las fechas «dd-mm»; el periodo se deduce después de los movimientos
    corte = ""
    if not desde:
        largas = []
        for m in RX_FECHA_LARGA.finditer(libre):
            d, mm, a = int(m.group(1)), int(m.group(2)), int(m.group(3))
            if 1 <= d <= 31 and 1 <= mm <= 12:
                largas.append("%04d-%02d-%02d" % (a, mm, d))
        corte = max(largas) if largas else _anio_nombre(nombre)
    # ¿de qué empresa es? RUC de la cabecera → RUC que abrió el PDF → nombre en la cabecera → nombre en los renglones
    # SIN montos de la primera página y del pie (no en los movimientos: una transferencia entre empresas del grupo confundiría)
    rucs, pista = rucs_de(arriba) or _ruc_por_clave(), None
    if not rucs and _EMPRESAS:
        sin_montos = "\n".join(L for L in libre.split("\n") if not RX_MONTO_LINEA.search(L))
        rucs = rucs_por_nombre(arriba, _EMPRESAS)
        if not rucs:     # fuera de la cabecera solo cuentan las empresas que NO salen en los movimientos (esas son contrapartes)
            movs = _limpio(_texto_movs(paginas))
            libres = [e for e in _EMPRESAS if _parecido(_nucleo(e.get("nombre")), movs) < 0.88]
            rucs = rucs_por_nombre(sin_montos, libres)
        if not rucs:
            pista = [pista_nombre(arriba, _EMPRESAS), pista_nombre(sin_montos, _EMPRESAS)]
    return {"banco": banco[0], "banco_nombre": banco[1], "cuenta": cuenta,
            "moneda": moneda_de(arriba) if arriba.strip() else moneda_de(todo), "desde": desde, "hasta": hasta, "corte": corte,
            "rucs": rucs, "pista_empresa": pista, "titular": titular_de(arriba) or titular_de(libre)}


def _intento(paginas, cab, metodo):
    crudo = movimientos(paginas)
    movs = ordenar(crudo, cab["desde"], cab["hasta"] or cab.get("corte", ""))
    cu = cuadrar(movs, crudo["res"])
    return {"metodo": metodo, "movimientos": movs, "cuadre": cu, "columnas": [c["rol"] for c in crudo["cols"]]}


def _peor(a, b):
    """¿El intento a es peor que b? (cuadra > sin_saldo con filas > diferencia chica > diferencia grande)."""
    rango = {"cuadra": 0, "sin_saldo": 1, "diferencia": 2}

    def clave(x):
        cu = x["cuadre"]
        return (rango[cu["estado"]] if cu["n"] else 9, abs(cu["diferencia"] or 0) + cu["filas_mal"] * 1000, -cu["n"])
    return clave(a) > clave(b)


def _choca(a, b):
    return a["x0"] < b["x1"] - 1 and a["x1"] > b["x0"] + 1 and a["top"] < b["bottom"] - 1 and a["bottom"] > b["top"] + 1


def _titulos_por_ocr(datos, pags, avisos):
    """PDF con texto cuyos títulos de columna (y rótulos del resumen) vienen como IMAGEN (Interbank): se leen con OCR
    solo las palabras que faltan; los montos siguen saliendo del texto del PDF, que es exacto."""
    from bk_motor import lineas, buscar_titulos
    con_texto = [p for p in pags if not p.get("ocr") and p["words"]]
    if not con_texto or any(buscar_titulos(lineas(p["words"]))[1] for p in pags if p["words"]):
        return pags
    objetivo = {p["n"] for p in con_texto[:3]}
    ocr = {p["n"]: p for p in palabras_ocr(datos, objetivo, enderezar=False)}
    out, sirvio = [], False
    for p in pags:
        q = ocr.get(p["n"])
        if q:
            extra = [w for w in q["words"] if not any(_choca(w, t) for t in p["words"])]
            p = dict(p, words=p["words"] + extra)
            sirvio = sirvio or bool(buscar_titulos(lineas(p["words"]))[1])
        out.append(p)
    if sirvio:
        avisos.append("títulos de columna leídos con OCR (el PDF los trae como imagen)")
        return out
    return pags


RX_PAG1 = re.compile(r"\b(?:PAGINA|PAG\.?|HOJA)\s*N?[°ºO]?\s*:?\s*0*1\s*(?:DE|/)\s*0*\d{1,3}\b")


def _partir(pags):
    """Un PDF puede traer varios estados de cuenta seguidos (enero, febrero… en un solo archivo). Cada uno empieza en
    una página que dice «PÁGINA 1 DE n». Devuelve la lista de grupos de páginas (uno solo si no hay varios)."""
    inicios = []
    for k, p in enumerate(pags):
        if not p["words"]:
            continue
        arriba = plano(_texto_cabecera(p, True))
        if RX_PAG1.search(arriba):
            inicios.append(k)
    if len(inicios) < 2:
        inicios = _inicios_por_periodo(pags)
    if len(inicios) < 2:
        return [pags]
    inicios[0] = 0
    return [pags[a:b] for a, b in zip(inicios, inicios[1:] + [len(pags)])]


def _inicios_por_periodo(pags):
    """Sin «PÁGINA 1 DE n»: un estado de cuenta nuevo empieza donde cambia la fecha de corte de la cabecera
    (Banco de la Nación escaneado: «ESTADO DE CTA CTE AL: 31/01/2025», luego «AL: 28/02/2025»…). Una página sin fecha
    sigue con la anterior. Se parte solo si TODAS las páginas con texto que traen fecha la traen distinta a la anterior
    o igual (nunca por una fecha suelta de una página del medio)."""
    cortes, inicios, previo = 0, [], None
    for k, p in enumerate(pags):
        if not p["words"]:
            continue
        _, hasta = periodo_de(_texto_cabecera(p, True))
        if not hasta:
            continue
        cortes += 1
        if hasta != previo:
            inicios.append(k)
            previo = hasta
    con_texto = sum(1 for p in pags if p["words"])
    return inicios if len(inicios) >= 2 and cortes >= con_texto * 0.8 else []


def leer_estado(datos, nombre, opciones=None):
    """Lee un archivo. Si trae varios estados de cuenta (varios meses), devuelve además «partes»: uno por estado de
    cuenta, cada uno con su propio cuadre; el resultado general junta los totales."""
    o = opciones or {}
    global _EMPRESAS, _CLAVE_USADA
    _EMPRESAS = o.get("empresas") or []
    _CLAVE_USADA = ""
    avisos = []
    nom = nombre.lower()
    if nom.endswith(".zip"):
        return _leer_zip(datos, o)
    if nom.endswith((".htm", ".html")):
        pags = paginas_html(datos)
        cab = _cabecera(pags, nombre)
        return _final(cab, _intento(pags, cab, "web"), 1, avisos, o, pags, nombre)
    if nom.endswith((".xlsx", ".xlsm", ".xls", ".csv", ".txt")):
        pags = paginas_excel(datos, nombre)
        cab = _cabecera(pags, nombre)
        mejor = _intento(pags, cab, "excel")
        return _final(cab, mejor, len(pags), avisos, o, pags, nombre)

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
    if o.get("ocr", True):
        try:
            pags = _titulos_por_ocr(datos, pags, avisos)
        except Exception as e:  # noqa: BLE001
            avisos.append("OCR de títulos falló: " + str(e)[:80])
    grupos = _partir(pags)
    if len(grupos) == 1:
        return _leer_grupo(datos, nombre, pags, set(sin_texto), o, avisos, completo=True)
    partes = [_leer_grupo(datos, nombre, g, set(sin_texto), o, list(avisos), completo=False) for g in grupos]
    partes.sort(key=lambda r: (r["desde"] or "", r["hasta"] or ""))
    # cartas y avisos del banco que vienen pegados al estado de cuenta (tarifario, comunicados): no son otro estado de
    # cuenta; se quitan para que el archivo sea UNO solo (si no, la hoja lo creía «otro documento» y no lo ordenaba)
    eecc = [r for r in partes if r["cuadre"]["estado"] != "otro_doc" or r["cuadre"]["n"]]
    if eecc and len(eecc) < len(partes):
        quitadas = sum(r["paginas"] for r in partes if r not in eecc)
        partes = eecc
        avisos = avisos + ["%d página(s) de carta o aviso del banco (no son movimientos)" % quitadas]
        if len(partes) == 1:
            r = partes[0]
            r["paginas"] = len(pags)
            r["avisos"] = avisos + [a for a in r["avisos"] if a not in avisos]
            return r
    return _juntar(partes, len(pags), avisos)


LEIBLES = (".pdf", ".xlsx", ".xlsm", ".xls", ".csv", ".htm", ".html")


def _leer_zip(datos, o):
    """Un .zip (BCP manda el estado de cuenta así: el mismo mes en .htm y en .txt). Se lee cada estado de cuenta de
    adentro; si hay .htm y .txt del mismo mes, solo el .htm (el .txt es el mismo, en formato de máquina)."""
    import zipfile
    import os.path
    z = zipfile.ZipFile(io.BytesIO(datos))
    infos = [i for i in z.infolist() if not i.is_dir() and i.file_size < 60 * 1024 * 1024][:100]
    if sum(i.file_size for i in infos) > 200 * 1024 * 1024:
        raise ValueError("ZIP demasiado grande")
    tallos = {os.path.splitext(os.path.basename(i.filename))[0].lower() for i in infos
              if i.filename.lower().endswith(LEIBLES)}
    elegidos = [i for i in infos if i.filename.lower().endswith(LEIBLES)]
    elegidos += [i for i in infos if i.filename.lower().endswith(".txt")
                 and os.path.splitext(os.path.basename(i.filename))[0].lower() not in tallos]
    if not elegidos:
        raise ValueError("el ZIP no trae estados de cuenta que se puedan leer")
    partes, malos = [], 0
    for i in sorted(elegidos, key=lambda i: i.filename):
        try:
            r = leer_estado(z.read(i), os.path.basename(i.filename), o)
        except Exception:  # noqa: BLE001
            malos += 1
            continue
        partes.extend(r.get("partes") or [r])
    if not partes:
        raise ValueError("no se pudo leer ningún archivo del ZIP")
    avisos = ["leído desde un ZIP (%d archivo(s))" % len(elegidos)] + (["%d archivo(s) del ZIP no se pudieron leer" % malos] if malos else [])
    if len(partes) == 1:
        partes[0]["avisos"] = avisos + partes[0]["avisos"]
        return partes[0]
    partes.sort(key=lambda r: (r["desde"] or "", r["hasta"] or ""))
    return _juntar(partes, sum(r["paginas"] for r in partes), avisos)


def _leer_grupo(datos, nombre, pags, sin_texto, o, avisos, completo):
    """Lee un estado de cuenta (todas las páginas del archivo, o solo las de un mes si el archivo trae varios)."""
    cab = _cabecera(pags, nombre)
    nums = {p["n"] for p in pags}
    escaneadas = nums & sin_texto
    metodo = "ocr" if escaneadas == nums else ("texto+ocr" if escaneadas else "texto")
    mejor = _intento(pags, cab, metodo)

    # respaldo 1: si con texto no cuadró, probar OCR (a veces el texto del PDF viene desordenado)
    if mejor["cuadre"]["estado"] != "cuadra" and metodo == "texto" and o.get("ocr", True) and o.get("reintentar_ocr", True):
        try:
            p2 = palabras_ocr(datos, None if completo else nums)
            otro = _intento(p2, cab, "ocr")
            if _peor(mejor, otro):
                mejor = otro
                avisos.append("se leyó mejor con OCR que con el texto del PDF")
        except Exception as e:  # noqa: BLE001
            avisos.append("OCR de respaldo falló: " + str(e)[:80])
    # respaldo 2: Docling (lee el archivo entero: solo cuando es un solo estado de cuenta)
    if mejor["cuadre"]["estado"] != "cuadra" and o.get("docling") and completo:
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
    if mejor["cuadre"]["estado"] != "cuadra" and o.get("ia_clave") and completo:
        try:
            import bk_ia
            otro = bk_ia.leer(datos, cab, o)
            if otro and _peor(mejor, otro):
                mejor = otro
                avisos.append("se leyó mejor con la IA")
        except Exception as e:  # noqa: BLE001
            avisos.append("IA falló: " + str(e)[:80])
    r = _final(cab, mejor, len(pags), avisos, o, pags, nombre)
    if not completo:
        r["paginas_del_archivo"] = "%d-%d" % (min(nums), max(nums))
    return r


def _juntar(partes, npag, avisos):
    """Resultado general de un archivo con varios estados de cuenta: el peor estado, la suma de movimientos y totales,
    el saldo inicial del primero y el final del último. Los movimientos van dentro de cada parte."""
    rango = {"cuadra": 0, "sin_saldo": 1, "diferencia": 2}
    validas = [r for r in partes if r["cuadre"]["estado"] in rango] or partes
    # el peor estado manda; una parte vacía solo desempata (no tapa un ⚠️ de otro mes)
    peor = max(validas, key=lambda r: (rango.get(r["cuadre"]["estado"], -1), 1 if r["cuadre"]["n"] else 0))
    cu = {"estado": peor["cuadre"]["estado"], "n": sum(r["cuadre"]["n"] for r in partes),
          "saldo_inicial": partes[0]["cuadre"]["saldo_inicial"], "saldo_final": partes[-1]["cuadre"]["saldo_final"],
          "total_cargos": round(sum(r["cuadre"]["total_cargos"] or 0 for r in partes), 2),
          "total_abonos": round(sum(r["cuadre"]["total_abonos"] or 0 for r in partes), 2),
          "total_itf": round(sum(r["cuadre"]["total_itf"] or 0 for r in partes), 2),
          "diferencia": round(sum(abs(r["cuadre"]["diferencia"] or 0) for r in partes), 2),
          "filas_mal": sum(r["cuadre"]["filas_mal"] for r in partes),
          "pagina_error": peor["cuadre"].get("pagina_error"), "avisos": []}
    ok = sum(1 for r in partes if r["cuadre"]["estado"] == "cuadra")
    base = validas[0]
    return dict(base, desde=partes[0]["desde"], hasta=partes[-1]["hasta"], periodo=partes[-1]["periodo"], paginas=npag,
                metodo=base["metodo"], movimientos=[], cuadre=cu, partes=partes,
                avisos=avisos + ["%d estados de cuenta en un solo archivo (%d cuadran)" % (len(partes), ok)])


RX_ES_EECC = re.compile(r"ESTADO DE (?:CUENTA|CTA)|MOVIMIENTOS? Y SALDO|MOVIMIENTOS DE LA CUENTA|EXTRACTO DE CUENTA|SALDO ANTERIOR|"
                        r"SALDO DISPONIBLE|SALDO CONTABLE|SALDO PREVIO|SALDO A LA FECHA")


RX_NO_ES_EECC_FUERTE = re.compile(r"PETICION DE DUPLICADO|SOLICITUD DE DUPLICADO|DUPLICADO DE ESTADO DE CUENTA|ASUNTO\s*:?\s*SOLICITO|SOLICITO (?:EL |LOS |UN )?ESTADOS? DE CUENTA")


def _texto_paginas(pags):
    return plano(" ".join(w["t"] for p in (pags or [])[:2] for w in sorted(p["words"], key=lambda w: (round(w["top"]), w["x0"]))))


def _clasificar(r, pags, nombre):
    """¿Es un estado de cuenta? Cronogramas, estados financieros, cartas, informes… van como «otro_doc»: se listan
    en 📂 Archivos pero no se mezclan con los estados de cuenta (sus números no son movimientos del banco)."""
    texto = _texto_paginas(pags)
    es_eecc = bool(RX_ES_EECC.search(texto))
    por_nombre = tipo_documento(nombre)          # el nombre manda («Depreciacion 2026.xlsx», «Cronograma…»)
    if por_nombre and re.search(r"EECC|ESTADO.?DE.?CUENTA|EXTRACTO", plano(nombre)):
        por_nombre = ""
    cu = r["cuadre"]
    if por_nombre == "solicitud o carta al banco" and es_eecc and cu["estado"] == "cuadra" and cu["n"]:
        por_nombre = ""                          # «Anexo 2 BCP marzo.pdf» que sí es un estado de cuenta y cuadra
    tipo = por_nombre or tipo_documento("", texto)
    vacio = not cu["n"] and cu["saldo_inicial"] is None and cu["saldo_final"] is None
    if vacio and RX_NO_ES_EECC_FUERTE.search(texto):     # menciona «estado de cuenta» pero es otro papel (BBVA: pedido de duplicado)
        tipo = tipo or "pedido de duplicado de estado de cuenta"
        es_eecc = False
    if por_nombre or (tipo and not es_eecc) or (vacio and not es_eecc):
        tipo = tipo or "no se halló una tabla de movimientos"
        r["tipo_doc"] = tipo
        r["movimientos"] = []
        r["cuadre"] = dict(cu, estado="otro_doc", n=0, diferencia=None, filas_mal=0, pagina_error=None, avisos=[], saldo_inicial=None,
                           saldo_final=None, total_cargos=0.0, total_abonos=0.0, total_itf=0.0)
        r["avisos"] = ["no es un estado de cuenta: " + tipo]
    return r


def _final(cab, mejor, npag, avisos, o, pags=None, nombre=""):
    movs = mejor["movimientos"]
    desde, hasta = cab["desde"], cab["hasta"]
    fechas = sorted(m["fecha"] for m in movs if m["fecha"])
    periodo = ""
    if not desde and fechas:
        desde, hasta = fechas[0], fechas[-1]
        meses = [f[:7] for f in fechas]
        periodo = max(sorted(set(meses)), key=meses.count).replace("-", "")    # el mes con más movimientos
        avisos.append("periodo deducido de las fechas de los movimientos")
    if desde and hasta and fechas:
        fuera = [f for f in fechas if f < desde or f > hasta]
        if fuera:
            avisos.append("%d movimiento(s) con fecha fuera del periodo" % len(fuera))
    periodo = periodo or (hasta or desde or "")[:7].replace("-", "")
    b = banco_por_clave(cab["banco"])
    r = dict(cab, banco_nombre=b[1], desde=desde, hasta=hasta, periodo=periodo, metodo=mejor["metodo"], paginas=npag,
             columnas=mejor.get("columnas", []), movimientos=movs, cuadre=mejor["cuadre"],
             avisos=avisos + mejor["cuadre"]["avisos"])
    if cab.get("banco") == "NACION":
        # cuenta de detracciones del Banco de la Nación: lo que entra son detracciones y lo que sale, pagos de tributos
        for m in movs:
            if m.get("tipo") in ("Otro", "Depósito", "Transferencia"):
                m["tipo"] = "Detracción" if (m.get("abono") or 0) > 0 else "Pago SUNAT"
    return _clasificar(r, pags, nombre) if pags is not None else r
