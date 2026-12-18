"""
🏦 Bancos · Grupo — catálogo de bancos del Perú y lectura de los datos de cabecera de un estado de cuenta.

Cada banco es un «molde» corto: cómo se reconoce (textos que siempre trae) y, si hace falta, palabras propias de sus
títulos de columna. El trabajo pesado (ubicar columnas, unir descripciones, montos) lo hace bk_motor.py igual para todos,
así un banco nuevo se agrega con UNA entrada aquí. Si un PDF no se parece a ninguno, se usa el molde «Otro banco».

Aquí NO hay datos de clientes: solo nombres públicos de bancos y palabras de sus formatos.
"""
import re
import unicodedata


def plano(s):
    """MAYÚSCULAS sin tildes y con espacios simples (para comparar textos de bancos distintos)."""
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s.upper()).strip()


# clave, nombre corto (carpeta y pestaña), textos que lo reconocen (cualquiera; los primeros pesan más), títulos propios
BANCOS = [
    ("BCP", "BCP", ["BANCO DE CREDITO DEL PERU", "BANCO DE CREDITO", "VIABCP", "TELECREDITO", "BCP"], {}),
    ("BBVA", "BBVA", ["BBVA PERU", "BBVA CONTINENTAL", "BANCO CONTINENTAL", "BBVA"], {}),
    ("INTERBANK", "Interbank", ["BANCO INTERNACIONAL DEL PERU", "INTERBANK"], {}),
    ("SCOTIABANK", "Scotiabank", ["SCOTIABANK PERU", "SCOTIABANK"], {}),
    ("NACION", "Banco de la Nación", ["BANCO DE LA NACION", "BN DETRACCIONES", "CUENTA DE DETRACCIONES"], {}),
    ("BANBIF", "BanBif", ["BANCO INTERAMERICANO DE FINANZAS", "BANBIF"], {}),
    ("PICHINCHA", "Pichincha", ["BANCO PICHINCHA", "PICHINCHA"], {}),
    ("GNB", "GNB", ["BANCO GNB", "GNB PERU"], {}),
    ("CITI", "Citibank", ["CITIBANK DEL PERU", "CITIBANK"], {}),
    ("MIBANCO", "Mibanco", ["MIBANCO"], {}),
    ("COMERCIO", "Banco de Comercio", ["BANCO DE COMERCIO"], {}),
    ("ALFIN", "Alfin Banco", ["ALFIN BANCO", "ALFIN"], {}),
    ("CMAC_AQP", "Caja Arequipa", ["CAJA AREQUIPA", "CAJA MUNICIPAL DE AHORRO Y CREDITO DE AREQUIPA"], {}),
    ("CMAC_HYO", "Caja Huancayo", ["CAJA HUANCAYO", "CAJA MUNICIPAL DE AHORRO Y CREDITO DE HUANCAYO"], {}),
    ("CMAC_PIURA", "Caja Piura", ["CAJA PIURA", "CAJA MUNICIPAL DE AHORRO Y CREDITO DE PIURA"], {}),
    ("CMAC_CUSCO", "Caja Cusco", ["CAJA CUSCO", "CAJA MUNICIPAL DE AHORRO Y CREDITO CUSCO"], {}),
    ("CMAC_TRU", "Caja Trujillo", ["CAJA TRUJILLO", "CAJA MUNICIPAL DE AHORRO Y CREDITO DE TRUJILLO"], {}),
    ("CMAC_SULLANA", "Caja Sullana", ["CAJA SULLANA", "CAJA MUNICIPAL DE AHORRO Y CREDITO DE SULLANA"], {}),
    ("CMAC_ICA", "Caja Ica", ["CAJA ICA", "CAJA MUNICIPAL DE AHORRO Y CREDITO DE ICA"], {}),
]
OTRO = ("OTRO", "Otro banco", [], {})


def banco_por_clave(clave):
    for b in BANCOS:
        if b[0] == clave:
            return b
    return OTRO


def detectar_banco(texto, nombre_archivo=""):
    """Banco del estado de cuenta por los textos de las primeras páginas (y, de ayuda, el nombre del archivo).
    Gana el que más veces aparece; un texto largo («BANCO DE CREDITO DEL PERU») pesa más que uno corto («BCP»)."""
    t = " " + plano(texto) + " "
    f = " " + re.sub(r"[^A-Z0-9]+", " ", plano(nombre_archivo)) + " "
    mejor, puntos = OTRO, 0
    for b in BANCOS:
        p = 0
        for k, frase in enumerate(b[2]):
            patron = r"(?<![A-Z])" + re.escape(frase) + r"(?![A-Z])"
            n = len(re.findall(patron, t))
            p += n * (len(frase) + (6 if k == 0 else 0))
            if re.search(patron, f):
                p += 5
        if p > puntos:
            mejor, puntos = b, p
    return mejor


# ------------------------------------------------------------------ títulos de columna (todos los bancos)
# rol → palabras que puede traer el título (ya en plano()). Se prueban de la más larga a la más corta.
TITULOS = {
    "fvalor": ["FECHA VALOR", "F. VALOR", "F.VALOR", "FEC. VALOR", "FEC.VALOR", "FECHA DE VALOR", "VALOR"],
    "fecha": ["FECHA DE OPERACION", "FECHA OPERACION", "FECHA PROCESO", "FECHA PROC.", "FECHA PROC", "F. OPERACION",
              "F.OPERACION", "F. OPER.", "F.OPER.", "F. OPER", "F.OPER", "F. PROCESO", "F. PROC.", "F.PROC.", "F.PROC", "FEC. OPER.", "FEC.OPER", "FECHA MOV", "FECHA", "FEC.", "DIA"],
    "descripcion": ["DESCRIPCION DE LA OPERACION", "DESCRIPCION OPERACION", "DESCRIPCION", "CONCEPTO", "DETALLE", "GLOSA",
                    "MOVIMIENTO", "TRANSACCION", "OPERACIONES"],
    "operacion": ["NUMERO DE OPERACION", "NRO. OPERACION", "NRO OPERACION", "N° OPERACION", "NO. OPERACION", "NUM. OPERACION",
                  "NUM OPER", "NRO. OPER.", "NRO OPER", "N° OPER", "N. OPER", "NRO. DOC.", "NRO DOC", "DOCUMENTO", "NUMERO DOC",
                  "REFERENCIA", "REF.", "NRO.", "N° DOC", "OPERACION"],
    "cargo": ["CARGOS / DEBE", "CARGOS/DEBE", "CARGO / DEBE", "CARGOS", "CARGO", "DEBE", "DEBITOS", "DEBITO", "RETIROS", "RETIRO", "EGRESOS"],
    "abono": ["ABONOS / HABER", "ABONOS/HABER", "ABONO / HABER", "ABONOS", "ABONO", "HABER", "CREDITOS", "CREDITO", "DEPOSITOS", "INGRESOS"],
    "monto": ["CARGO / ABONO", "CARGO/ABONO", "IMPORTE", "MONTO", "VALOR TRANSACCION"],
    "saldo": ["SALDO CONTABLE", "SALDO DISPONIBLE", "SALDO FINAL", "SALDO"],
    "itf": ["ITF"],
    "otro": ["OFIC.", "OFIC", "SUCURSAL", "AGENCIA", "OFICINA", "CANAL", "LUGAR", "ORIGEN", "HORA", "MED. ATENCION", "MED.ATENCION", "MED ATENC",
             "USUARIO", "TERMINAL", "COD.", "CODIGO", "SUC-AGE", "SUC", "TIPO"],
}
ROLES_MONTO = ("cargo", "abono", "monto", "saldo", "itf")


def rol_titulo(txt):
    """Rol de un título de columna o None. 'FECHA VALOR' → fvalor; 'F.PROC.' → fecha; 'CARGOS/DEBE' → cargo."""
    t = plano(txt).replace("º", "°")
    if not t:
        return None
    candidatos = []
    for rol, frases in TITULOS.items():
        for fr in frases:
            if t == fr or t.startswith(fr + " ") or t.endswith(" " + fr) or (len(fr) >= 5 and fr in t):
                candidatos.append((len(fr), rol))
    if not candidatos:
        return None
    candidatos.sort(reverse=True)
    return candidatos[0][1]


# ------------------------------------------------------------------ cabecera: cuenta, moneda, periodo, titular
MESES = {"ENE": 1, "FEB": 2, "MAR": 3, "ABR": 4, "MAY": 5, "JUN": 6, "JUL": 7, "AGO": 8, "SET": 9, "SEP": 9, "OCT": 10, "NOV": 11, "DIC": 12,
         "JAN": 1, "APR": 4, "AUG": 8, "DEC": 12}
MESES_LARGOS = {"ENERO": 1, "FEBRERO": 2, "MARZO": 3, "ABRIL": 4, "MAYO": 5, "JUNIO": 6, "JULIO": 7, "AGOSTO": 8, "SETIEMBRE": 9,
                "SEPTIEMBRE": 9, "OCTUBRE": 10, "NOVIEMBRE": 11, "DICIEMBRE": 12}

RX_CUENTA = [
    re.compile(r"(?<!\d)(\d{3}-\d{7,8}-\d-\d{2})(?!\d)"),                 # BCP 191-1234567-0-12
    re.compile(r"(?<!\d)(\d{4}-\d{4}-\d{2}-?\d{8,10})(?!\d)"),            # BBVA 0011-0123-01-00012345
    re.compile(r"(?<!\d)(\d{3}-\d{3}-\d{6,10}-?\d{0,2})(?!\d)"),          # varios
    re.compile(r"(?<!\d)(\d{2}-\d{3}-\d{6})(?!\d)"),                      # Banco de la Nación 00-123-456789
    re.compile(r"(?<!\d)(\d{3}-\d{7,10})(?!\d)"),                         # Scotiabank / Interbank
]
RX_CCI = re.compile(r"(?<!\d)(\d{3}-?\d{3}-?\d{12}-?\d{2})(?!\d)")
RX_RUC = re.compile(r"(?<!\d)((?:10|15|17|20)\d{9})(?!\d)")


def cuenta_de(texto):
    """Número de cuenta de la cabecera. Primero los formatos con guiones de los bancos (191-1234567-0-12…); si no hay,
    el número que sigue a «CUENTA» / «N° DE CUENTA». Nunca el CCI (20 dígitos) ni un RUC (11 dígitos que empiezan
    con 10 o 20), que suelen estar en la misma cabecera."""
    t = plano(texto)
    cci = set(m.group(1) for m in RX_CCI.finditer(t))

    def valida(c):
        d = re.sub(r"\D", "", c)
        return c not in cci and len(d) >= 8 and len(d) != 20 and not RX_RUC.fullmatch(d)
    for rx in RX_CUENTA:
        for m in rx.finditer(t):
            if valida(m.group(1)):
                return m.group(1)
    for m in re.finditer(r"(?:N(?:RO|°|UMERO)?\.? ?(?:DE )?CUENTA|CTA\.?|CUENTA)\s*(?:N(?:RO|°)?\.?)?\s*:?\s*([0-9][0-9 \-]{6,30}[0-9])", t):
        c = re.sub(r"\s+", "", m.group(1))
        if valida(c):
            return c
    return ""


def moneda_de(texto):
    t = plano(texto)
    usd = len(re.findall(r"DOLAR|US\$|USD|U\.S\.\$|\bME\b|MONEDA EXTRANJERA", t))
    pen = len(re.findall(r"\bSOLES\b|\bS/\.?|\bPEN\b|NUEVOS SOLES|MONEDA NACIONAL|\bMN\b", t))
    # lo que dice junto a «MONEDA» manda
    m = re.search(r"MONEDA\s*:?\s*(SOLES|DOLARES|US\$|USD|S/|PEN|MN|ME|NACIONAL|EXTRANJERA)", t)
    if m:
        return "USD" if m.group(1) in ("DOLARES", "US$", "USD", "ME", "EXTRANJERA") else "PEN"
    return "USD" if usd > pen else "PEN"


def _fecha(dd, mm, aa):
    aa = int(aa)
    if aa < 100:
        aa += 2000
    return "%04d-%02d-%02d" % (aa, int(mm), int(dd))


def periodo_de(texto):
    """(desde, hasta) en AAAA-MM-DD según la cabecera; ('','') si no lo dice."""
    t = plano(texto)
    m = re.search(r"(?:DEL|DESDE|PERIODO|DE)\s*:?\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\s*(?:AL|HASTA|A|-)\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})", t)
    if m:
        return _fecha(*m.group(1, 2, 3)), _fecha(*m.group(4, 5, 6))
    m = re.search(r"(\d{1,2})\s*(?:DE\s*)?([A-Z]{3,10})\.?\s*(?:DE\s*)?(\d{4})\s*(?:AL|HASTA|-)\s*(\d{1,2})\s*(?:DE\s*)?([A-Z]{3,10})\.?\s*(?:DE\s*)?(\d{4})", t)
    if m:
        m1 = MESES_LARGOS.get(m.group(2)) or MESES.get(m.group(2)[:3])
        m2 = MESES_LARGOS.get(m.group(5)) or MESES.get(m.group(5)[:3])
        if m1 and m2:
            return _fecha(m.group(1), m1, m.group(3)), _fecha(m.group(4), m2, m.group(6))
    m = re.search(r"(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SETIEMBRE|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)\s*(?:DEL?\s*)?(20\d{2})", t)
    if m:
        import calendar
        mm, aa = MESES_LARGOS[m.group(1)], int(m.group(2))
        return "%04d-%02d-01" % (aa, mm), "%04d-%02d-%02d" % (aa, mm, calendar.monthrange(aa, mm)[1])
    return "", ""


def rucs_de(texto):
    return list(dict.fromkeys(m.group(1) for m in RX_RUC.finditer(plano(texto))))


# ------------------------------------------------------------------ tipo de movimiento (para filtros y para el cruce)
TIPOS = [
    ("ITF", r"\bITF\b|IMPUESTO A LAS TRANSAC|IMP\.? TRANSAC"),
    ("Detracción", r"DETRAC|\bSPOT\b|\bDET\.? ?(?:CTA|BN)"),
    ("Pago SUNAT", r"SUNAT|PAGO DE TRIBUT|PAGO TRIBUT|\bNPS\b|BOLETA DE PAGO|\bPDT\b|IMPUESTO RENTA|\bIGV\b"),
    ("Planilla / AFP / EsSalud", r"PLANILLA|HABERES|REMUNERAC|\bCTS\b|GRATIFIC|\bAFP\b|ESSALUD|ONP\b|PRIMA AFP|INTEGRA|PROFUTURO|HABITAT"),
    ("Comisión / mantenimiento", r"COMIS|MANTENIM|MANTEN\.|PORTES|CARGO POR SERV|MEMBRESIA|CUOTA DE MANEJO|ENVIO DE ESTADO|GASTOS? BANC"),
    ("Interés", r"INTERES"),
    ("Préstamo / leasing", r"PRESTAMO|CUOTA PREST|AMORTIZ|LEASING|PAGARE|DESEMBOLSO|FACTORING|DESCUENTO DE LETRA"),
    ("Cheque", r"\bCHEQUE|\bCHQ\b|\bCH\.? ?(?:N|NRO|PAG|COBR)"),
    ("Tarjeta / POS", r"\bPOS\b|NIUBIZ|IZIPAY|VISANET|MASTERCARD|\bVISA\b|CULQI|OPENPAY|LIQ\.? ?VENTAS"),
    ("Yape / Plin", r"\bYAPE|\bPLIN\b"),
    ("Pago a proveedores", r"PAGO PROV|PAGO A PROV|PAGOS MASIVOS|TELECREDITO|PAGO MASIVO"),
    ("Transferencia", r"TRANSF|\bTRF\b|\bTRAN\.|\bTRANS\.|\bCCI\b|INTERBANC|\bTIN\b|\bTEF\b|BCO\.? ?\w+ ?A ?\w+|ABONO CTA|CARGO CTA"),
    ("Depósito", r"DEPOSITO|\bDEP\.|DEP EFECT|EFECTIVO|VENTANILLA|AGENTE"),
    ("Retiro", r"RETIRO|CAJERO|\bATM\b"),
    ("Cambio de moneda", r"COMPRA ME|VENTA ME|COMPRA DE DOLARES|VENTA DE DOLARES|TIPO DE CAMBIO|\bT\.?C\.? ?\d"),
]


def tipo_de(descripcion):
    d = plano(descripcion)
    for nombre, rx in TIPOS:
        if re.search(rx, d):
            return nombre
    return "Otro"


def ruc_en(descripcion):
    m = RX_RUC.search(plano(descripcion))
    return m.group(1) if m else ""
