"""
🏦 Bancos · Grupo — motor que convierte las palabras de un estado de cuenta en movimientos.

Sirve igual para un PDF con texto, un PDF escaneado (palabras del OCR) y un Excel/CSV (cada celda es una «palabra»):
todos llegan como páginas con palabras y su posición (x0, x1, top, bottom).

Pasos:
  1. Junta las palabras en líneas.
  2. Busca la línea de TÍTULOS (Fecha, Descripción, Cargo, Abono, Saldo…; puede ocupar dos renglones) y de ahí saca
     dónde está cada columna. Si una página no repite los títulos, usa los de la página anterior.
  3. Cada línea que empieza con una fecha es un movimiento; los renglones siguientes sin fecha ni montos son la
     continuación de su descripción. Los montos (siempre con 2 decimales) van a la columna de monto más cercana por
     su borde derecho (los montos van alineados a la derecha).
  4. Anota los saldos y totales que el banco escribe (saldo anterior, saldo final, total cargos / abonos), estén en la
     tabla o en un recuadro aparte.
No decide si cuadra: eso es bk_cuadre.py.
"""
import re
from statistics import median

from bk_bancos import plano, rol_titulo, ROLES_MONTO, MESES

# ------------------------------------------------------------------ montos y fechas

RX_MONTO = re.compile(
    r"^(?P<neg1>\()?(?P<neg2>-)?\s*(?:S/\.?|US\$|\$|USD|PEN)?\s*(?P<neg3>-)?\s*"
    r"(?P<num>\d{1,3}(?:[,.' ]\d{3})*[.,]\d{2}|\d+[.,]\d{2})"
    r"\s*(?P<neg4>-)?\)?\s*(?P<marca>CR|DB|DR|D|C|\+|-)?$", re.I)


def monto(txt):
    """'1,234.50' → 1234.5 · '1.234,50' → 1234.5 · '-50.00' / '50.00-' / '(50.00)' → -50.0 · '50.00 DB' → -50.0.
    None si no es un monto (un N° de operación sin decimales no es monto)."""
    s = str(txt or "").strip().replace("\u2212", "-")
    m = RX_MONTO.match(s)
    if not m:
        return None
    num = m.group("num")
    dec = num[-3]
    entero = re.sub(r"[,.' ]", "", num[:-3])
    v = float(entero + "." + num[-2:]) if dec in ".," else None
    if v is None:
        return None
    marca = (m.group("marca") or "").upper()
    neg = bool(m.group("neg1") or m.group("neg2") or m.group("neg3") or m.group("neg4")) or marca in ("DB", "DR", "D", "-")
    return -v if neg else v


RX_FECHA = [
    (re.compile(r"^(\d{4})-(\d{2})-(\d{2})$"), "ymd"),
    (re.compile(r"^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$"), "dmy"),
    (re.compile(r"^(\d{1,2})[/.-](\d{1,2})$"), "dm"),
    (re.compile(r"^(\d{1,2})[/.\- ]?([A-Za-z]{3})\.?[/.\- ]?(\d{2,4})?$"), "dMy"),
]


def fecha_partes(txt):
    """(dia, mes, año|None) o None. Entiende 03/03/2026, 03-03-26, 03/03, 03MAR, 03-MAR-2026, 2026-03-03."""
    s = plano(txt).replace(" ", "") if not re.match(r"^\d{1,2} [A-Z]{3}", plano(txt)) else plano(txt)
    for rx, forma in RX_FECHA:
        m = rx.match(s)
        if not m:
            continue
        if forma == "ymd":
            a, mm, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        elif forma == "dMy":
            d, mm = int(m.group(1)), MESES.get(m.group(2).upper())
            a = int(m.group(3)) if m.group(3) else None
            if not mm:
                continue
        else:
            d, mm = int(m.group(1)), int(m.group(2))
            a = int(m.group(3)) if forma == "dmy" else None
        if a is not None and a < 100:
            a += 2000
        if 1 <= d <= 31 and 1 <= mm <= 12 and (a is None or 1990 <= a <= 2100):
            return d, mm, a
    return None


# ------------------------------------------------------------------ líneas

def _alto(words):
    hs = [w["bottom"] - w["top"] for w in words if w["bottom"] > w["top"]]
    return median(hs) if hs else 8.0


def lineas(words):
    """Palabras → líneas (de arriba abajo), cada una con sus palabras de izquierda a derecha."""
    if not words:
        return []
    h = _alto(words)
    ws = sorted(words, key=lambda w: ((w["top"] + w["bottom"]) / 2, w["x0"]))
    out = []
    for w in ws:
        c = (w["top"] + w["bottom"]) / 2
        if out and abs(c - out[-1]["c"]) <= h * 0.55:
            L = out[-1]
            L["w"].append(w)
            L["c"] = (L["c"] * (len(L["w"]) - 1) + c) / len(L["w"])
        else:
            out.append({"c": c, "w": [w]})
    for L in out:
        L["w"].sort(key=lambda w: w["x0"])
        L["top"] = min(w["top"] for w in L["w"])
        L["bottom"] = max(w["bottom"] for w in L["w"])
        L["texto"] = " ".join(w["t"] for w in L["w"])
        L["h"] = h
    return out


def frases(ws, h, hueco=0.6):
    """Junta palabras vecinas (separadas por menos de «hueco» × alto de letra) en frases."""
    out = []
    for w in ws:
        if out and w["x0"] - out[-1]["x1"] <= h * hueco and not out[-1].get("celda") and not w.get("celda"):
            f = out[-1]
            f["t"] += " " + w["t"]
            f["x1"] = max(f["x1"], w["x1"])
            f["ws"].append(w)
        else:
            out.append({"t": w["t"], "x0": w["x0"], "x1": w["x1"], "ws": [w], "celda": w.get("celda")})
    return out


# ------------------------------------------------------------------ títulos de columna

def _columnas_de(ws, h):
    """Palabras de 1 o 2 renglones de títulos → columnas [{rol, x0, x1, t}] (o [] si no parecen títulos)."""
    if not ws:
        return []
    # agrupar por columna: palabras que se tocan en horizontal (o casi) forman un título, aunque estén en dos renglones
    ws = sorted(ws, key=lambda w: w["x0"])
    grupos = []
    for w in ws:
        g = None
        for gg in grupos:
            if w["x0"] <= gg["x1"] + h * 0.6 and w["x1"] >= gg["x0"] - h * 0.6 and not w.get("celda") and not gg.get("celda"):
                g = gg
                break
        if g:
            g["ws"].append(w)
            g["x0"], g["x1"] = min(g["x0"], w["x0"]), max(g["x1"], w["x1"])
        else:
            grupos.append({"x0": w["x0"], "x1": w["x1"], "ws": [w], "celda": w.get("celda")})
    cols = []
    for g in grupos:
        t = " ".join(x["t"] for x in sorted(g["ws"], key=lambda x: (round(x["top"] / max(h, 1)), x["x0"])))
        rol = rol_titulo(t)
        if not rol:   # un grupo que junta dos títulos pegados («FECHA DESCRIPCION»): probar palabra por palabra
            partes = [(rol_titulo(x["t"]), x) for x in g["ws"]]
            if sum(1 for r, _ in partes if r) >= 2:
                for r, x in partes:
                    cols.append({"rol": r or "otro", "x0": x["x0"], "x1": x["x1"], "t": x["t"]})
                continue
        cols.append({"rol": rol or "?", "x0": g["x0"], "x1": g["x1"], "t": t})
    roles = [c["rol"] for c in cols]
    if "fecha" not in roles and "fvalor" in roles:      # «VALOR» suelto con otra fecha ya vista: la primera es la fecha
        roles[roles.index("fvalor")] = "fecha"
        cols[roles.index("fecha")]["rol"] = "fecha"
    # dos «fecha»: la segunda es la fecha valor; dos «saldo»: la segunda no se usa
    vistos = set()
    for c in cols:
        if c["rol"] == "fecha" and "fecha" in vistos:
            c["rol"] = "fvalor"
        elif c["rol"] in vistos and c["rol"] not in ("otro", "?"):
            c["rol"] = "otro"
        vistos.add(c["rol"])
    utiles = {c["rol"] for c in cols}
    tiene_fecha = "fecha" in utiles
    montos = utiles & {"cargo", "abono", "monto", "saldo"}
    if not tiene_fecha or not (montos & {"cargo", "abono", "monto"}) or len(utiles - {"?", "otro"}) < 3:
        return []
    return sorted(cols, key=lambda c: c["x0"])


def buscar_titulos(lins):
    """(índice de la línea donde terminan los títulos, columnas) o (None, [])."""
    mejor = (None, [], 0)
    for i, L in enumerate(lins):
        h = L["h"]
        opciones = [(i, L["w"])]
        if i + 1 < len(lins) and lins[i + 1]["top"] - L["bottom"] < h * 1.0:
            opciones.append((i + 1, L["w"] + lins[i + 1]["w"]))
        for fin, ws in opciones:
            if any(monto(w["t"]) is not None for w in ws):
                continue
            cols = _columnas_de(ws, h)
            if cols:
                p = len({c["rol"] for c in cols if c["rol"] not in ("?", "otro")}) * 10 - sum(1 for c in cols if c["rol"] == "?")
                if p > mejor[2]:
                    mejor = (fin, cols, p)
        if mejor[0] is not None and i > mejor[0] + 1:
            break
    return mejor[0], mejor[1]


# ------------------------------------------------------------------ resúmenes que escribe el banco

RESUMEN = [
    ("si", r"SALDO ANTERIOR|SALDO INICIAL|SALDO AL INICIO|SALDO DEL MES ANTERIOR|SALDO DEL PERIODO ANTERIOR|SALDO INICIO|SALDO APERTURA"),
    ("sf", r"SALDO FINAL|SALDO ACTUAL|SALDO AL CIERRE|NUEVO SALDO|SALDO AL CORTE|SALDO CONTABLE FINAL|SALDO DE CIERRE|SALDO AL \d"),
    ("tc", r"TOTAL (?:DE )?CARGOS|TOTAL (?:DE )?DEBITOS|TOTAL (?:DE )?RETIROS|TOTAL DEBE|TOTAL (?:DE )?EGRESOS|CARGOS DEL MES|TOTAL CARGO"),
    ("ta", r"TOTAL (?:DE )?ABONOS|TOTAL (?:DE )?CREDITOS|TOTAL (?:DE )?DEPOSITOS|TOTAL HABER|TOTAL (?:DE )?INGRESOS|ABONOS DEL MES|TOTAL ABONO"),
]


def _resumenes(lins, cols, res):
    """Saldos y totales del banco. Mira la misma línea («SALDO ANTERIOR 1,000.00») y el caso de títulos arriba con los
    valores en la línea de abajo («SALDO ANTERIOR  TOTAL CARGOS ... » / «1,000.00  500.00 ...»)."""
    for i, L in enumerate(lins):
        t = plano(L["texto"])
        etiquetas = []
        for k, rx in RESUMEN:
            for m in re.finditer(rx, t):
                etiquetas.append((m.start(), k))
        if not etiquetas:
            continue
        nums = [(w, monto(w["t"])) for w in L["w"] if monto(w["t"]) is not None]
        if nums and len(etiquetas) == 1:
            k = etiquetas[0][1]
            w, v = nums[-1]
            if k in ("tc", "ta") and cols and len(nums) >= 2:   # línea TOTAL con cargo y abono en sus columnas
                for w2, v2 in nums:
                    rol = _col_monto(w2, cols)
                    if rol == "cargo":
                        res.setdefault("tc", abs(v2))
                    elif rol == "abono":
                        res.setdefault("ta", abs(v2))
                continue
            res.setdefault(k, abs(v) if k in ("tc", "ta") else v)
        elif nums and len(etiquetas) > 1:
            # varias etiquetas y varios montos en la misma línea: en orden
            etiquetas.sort()
            if len(nums) == len(etiquetas):
                for (_, k), (_, v) in zip(etiquetas, nums):
                    res.setdefault(k, abs(v) if k in ("tc", "ta") else v)
        elif not nums and len(etiquetas) >= 2 and i + 1 < len(lins):
            # títulos de un recuadro y los valores debajo: cada valor va con la etiqueta más cercana en horizontal
            abajo = [(w, monto(w["t"])) for w in lins[i + 1]["w"] if monto(w["t"]) is not None]
            if not abajo:
                continue
            # ubicar cada etiqueta por las palabras que la forman
            fr = frases(L["w"], L["h"], 1.2)
            marcas = []
            for f in fr:
                pf = plano(f["t"])
                for k, rx in RESUMEN:
                    if re.search(rx, pf):
                        marcas.append(((f["x0"] + f["x1"]) / 2, k))
            for w, v in abajo:
                if not marcas:
                    break
                xc = (w["x0"] + w["x1"]) / 2
                k = min(marcas, key=lambda m: abs(m[0] - xc))[1]
                res.setdefault(k, abs(v) if k in ("tc", "ta") else v)
    return res


# ------------------------------------------------------------------ filas

def _col_monto(w, cols):
    """Rol de la columna de monto más cercana (por borde derecho y por centro)."""
    cand = [c for c in cols if c["rol"] in ROLES_MONTO]
    if not cand:
        return None
    xc = (w["x0"] + w["x1"]) / 2
    return min(cand, key=lambda c: min(abs(w["x1"] - c["x1"]), abs(xc - (c["x0"] + c["x1"]) / 2)))["rol"]


def _col_texto(f, cols):
    """Rol de la columna de texto donde cae la frase (zona: desde su título hasta el título siguiente)."""
    texto = [c for c in cols]
    xc = (f["x0"] + f["x1"]) / 2
    zona = None
    for k, c in enumerate(texto):
        ini = c["x0"] - 4 if k == 0 else min(c["x0"], (texto[k - 1]["x1"] + c["x0"]) / 2)
        fin = texto[k + 1]["x0"] if k + 1 < len(texto) else 1e9
        if ini - 2 <= xc < fin:
            zona = c
    if zona is None:
        zona = min(texto, key=lambda c: abs(xc - (c["x0"] + c["x1"]) / 2))
    return zona["rol"]


def _es_fecha_inicio(f, cols):
    """¿La frase es la fecha con que empieza un movimiento (en la columna Fecha)?"""
    p = fecha_partes(f["t"])
    if not p:
        return None
    fc = [c for c in cols if c["rol"] == "fecha"][0]
    xc = (f["x0"] + f["x1"]) / 2
    otras = [c for c in cols if c is not fc]
    sig = min([c["x0"] for c in otras if c["x0"] > fc["x0"]] or [1e9])
    if f["x0"] < sig - 2 and xc < sig:
        return p
    return None


PARAR = re.compile(r"\*{3}|FIN DEL ESTADO|RESUMEN DE|DETALLE DE CHEQUES|SALDO FINAL|SALDO ACTUAL|SALDO AL CIERRE|TOTAL(?:ES)?\b|"
                   r"PAGINA \d+ DE \d+|PAG\.? \d+ ?/ ?\d+")


def movimientos(paginas):
    """paginas: [{"n": 1, "words": [...]}] → {"filas": [...], "res": {si, sf, tc, ta}, "cols": [...], "texto": str}."""
    filas, res, cols, texto = [], {}, [], []
    for pg in paginas:
        lins = lineas(pg["words"])
        texto.extend(L["texto"] for L in lins)
        fin_tit, c2 = buscar_titulos(lins)
        if c2:
            cols = c2
            ini = fin_tit + 1
        elif cols:
            ini = 0       # la página no repite los títulos: se usan los anteriores
        else:
            _resumenes(lins, [], res)
            continue
        _resumenes(lins, cols, res)
        actual, ult_bottom = None, None
        for L in lins[ini:]:
            h = L["h"]
            fr = frases(L["w"], h)
            t = plano(L["texto"])
            fecha = None
            if fr:
                fecha = _es_fecha_inicio(fr[0], cols) if fecha_partes(fr[0]["t"]) else None
                if not fecha and len(fr[0]["ws"]) > 1 and fecha_partes(fr[0]["ws"][0]["t"]):
                    # «03/03 TRANSF…» pegados en una frase: separar la fecha
                    w0 = fr[0]["ws"][0]
                    fecha = _es_fecha_inicio({"t": w0["t"], "x0": w0["x0"], "x1": w0["x1"]}, cols)
                    if fecha:
                        resto = fr[0]["ws"][1:]
                        fr = [{"t": w0["t"], "x0": w0["x0"], "x1": w0["x1"], "ws": [w0]},
                              {"t": " ".join(x["t"] for x in resto), "x0": resto[0]["x0"], "x1": resto[-1]["x1"], "ws": resto}] + fr[1:]
            es_resumen = any(re.search(rx, t) for _, rx in RESUMEN)
            if not fecha and es_resumen:
                actual = None
                if PARAR.search(t):
                    ult_bottom = None
                continue
            nums = []
            textos = []
            fechas = []
            for k, f in enumerate(fr):
                ws_m = [w for w in f["ws"] if monto(w["t"]) is not None]
                if ws_m and len(ws_m) == len(f["ws"]):
                    for w in ws_m:
                        nums.append((_col_monto(w, cols), monto(w["t"]), w))
                    continue
                if ws_m:   # frase mezclada («COMISION 5.00»): los montos aparte, el texto aparte
                    for w in ws_m:
                        nums.append((_col_monto(w, cols), monto(w["t"]), w))
                    resto = [w for w in f["ws"] if monto(w["t"]) is None]
                    f = {"t": " ".join(w["t"] for w in resto), "x0": resto[0]["x0"], "x1": resto[-1]["x1"], "ws": resto}
                rol = _col_texto(f, cols)
                if fecha_partes(f["t"]) and rol in ("fecha", "fvalor", "?", "otro") and not (k == 0 and fecha):
                    fechas.append(f["t"])
                    continue
                if k == 0 and fecha:
                    continue
                textos.append((rol, f["t"]))
            if fecha:
                actual = {"pagina": pg["n"], "fecha_p": fecha, "fvalor_p": fecha_partes(fechas[0]) if fechas else None,
                          "desc": [], "oper": [], "otros": [], "cargo": None, "abono": None, "monto": None, "saldo": None, "itf": None,
                          "avisos": []}
                filas.append(actual)
                ult_bottom = L["bottom"]
            elif actual is None:
                continue
            else:
                lejos = ult_bottom is not None and L["top"] - ult_bottom > h * 2.6
                if lejos or PARAR.search(t):
                    actual = None
                    continue
                if nums and (actual["cargo"] is not None or actual["abono"] is not None or actual["monto"] is not None):
                    # montos sin fecha debajo de un movimiento ya completo: otro movimiento del mismo día
                    actual = dict(actual, desc=[], oper=[], otros=[], cargo=None, abono=None, monto=None, saldo=None, itf=None,
                                  avisos=["sin fecha propia: se usó la del movimiento de arriba"])
                    filas.append(actual)
                if not nums and len(textos) > 14:
                    actual = None
                    continue
                ult_bottom = L["bottom"]
            for rol, v, w in nums:
                if rol in ("cargo", "abono", "monto", "saldo", "itf"):
                    if actual[rol] is None:
                        actual[rol] = v
                    else:
                        actual["avisos"].append("dos montos en la columna " + rol)
            for rol, tx in textos:
                if rol == "operacion":
                    actual["oper"].append(tx)
                elif rol in ("descripcion", "?"):
                    actual["desc"].append(tx)
                elif rol in ("fecha", "fvalor"):
                    actual["desc"].append(tx)
                else:
                    actual["otros"].append(tx)
    # descripciones que el banco pone en la columna «otro» cuando no hay columna Descripción
    if cols and not any(c["rol"] == "descripcion" for c in cols):
        for f in filas:
            f["desc"] = f["desc"] + f["otros"]
    return {"filas": filas, "res": res, "cols": cols, "texto": "\n".join(texto)}
