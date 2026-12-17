"""⚡ Kontaflux — conexión con SUNAT (módulo base del robot de GitHub).

Todo lo que se habla con SUNAT está aquí, en un solo lugar:
  · SIRE (Registro de Compras / Ventas): lista de comprobantes del mes (propuesta o registro presentado).
  · controlcpe: XML (ZIP) y datos (JSON) de cada comprobante, varios a la vez.
  · Consulta Integrada de Comprobantes: ¿existe, aceptado, anulado? (validez).
  · Padrón SSCO (Sujetos Sin Capacidad Operativa, D. Leg. 1532): Excel público de SUNAT.
Nada de lo que devuelve SUNAT se imprime: el registro de GitHub es público (solo cantidades y tiempos).
"""
import io
import json
import re
import threading
import time
import zipfile

import requests
from requests.adapters import HTTPAdapter

SEG = "https://api-seguridad.sunat.gob.pe/v1"
SIRE = "https://api-sire.sunat.gob.pe/v1/contribuyente/migeigv/libros"
CPE = "https://api-cpe.sunat.gob.pe/v1/contribuyente/controlcpe"
VALIDEZ = "https://api.sunat.gob.pe/v1/contribuyente/contribuyentes/{ruc}/validarcomprobante"
SSCO_XLSX = "https://www.sunat.gob.pe/padronesnotificaciones/ssco/sujesincapacidadOperativa.xlsx"
LIBRO = {"compra": "080000", "venta": "140000"}
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36"

# Tipo de comprobante (tabla 10) → palabra de controlcpe/comprobantes/{palabra}. «factura», «facturanotacredito» y
# «facturanotadebito» comprobadas (03/12/2026). Las demás se prueban en orden y se recuerda la que funcione.
PALABRAS = {
    "01": ["factura"],
    "07": ["facturanotacredito", "boletanotacredito"],
    "08": ["facturanotadebito", "boletanotadebito"],
    "03": ["boleta"],
    "04": ["liquidacioncompra", "liquidaciondecompra", "liquidacion", "liquidacioncompras", "lc"],
}
TIPOS_CPE = set(PALABRAS)


class SunatError(RuntimeError):
    pass


def _sesion(pool=40):
    s = requests.Session()
    a = HTTPAdapter(pool_connections=pool, pool_maxsize=pool, max_retries=0)
    s.mount("https://", a)
    s.headers["User-Agent"] = UA
    return s


def _usuario(ruc, u):
    u = re.sub(r"\s+", "", str(u or "")).upper()
    return u[11:] if u.startswith(ruc) and len(u) > 11 else u


class Sunat:
    """Una empresa: RUC, usuario y clave SOL, client_id y client_secret (los del SIRE)."""

    def __init__(self, ruc, usuario, clave, client_id, client_secret, pool=40):
        self.ruc, self.usuario, self.clave = ruc, _usuario(ruc, usuario), clave
        self.cid, self.csec = client_id, client_secret
        self.s = _sesion(pool)
        self._tk = {}
        self._lock = threading.Lock()
        self.palabra_ok = {}

    # ------------------------------------------------------------------ permisos (tokens)
    def _token(self, nombre, scope, grant="password", ruta="clientessol"):
        with self._lock:
            t = self._tk.get(nombre)
            if t and t[1] > time.time():
                return t[0]
            datos = {"grant_type": grant, "scope": scope, "client_id": self.cid, "client_secret": self.csec}
            if grant == "password":
                datos.update(username=self.ruc + self.usuario, password=self.clave)
            ultimo = ""
            for i in range(1, 5):
                try:
                    r = self.s.post(f"{SEG}/{ruta}/{self.cid}/oauth2/token/", data=datos, timeout=40)
                except requests.RequestException as e:
                    ultimo = f"red ({type(e).__name__})"
                    time.sleep(3 * i)
                    continue
                if r.status_code == 200:
                    try:
                        d = r.json()
                    except ValueError:
                        ultimo = "SUNAT respondió una página web (posible mantenimiento)"
                        time.sleep(3 * i)
                        continue
                    if d.get("access_token"):
                        self._tk[nombre] = (d["access_token"], time.time() + int(d.get("expires_in") or 3600) - 300)
                        return d["access_token"]
                if r.status_code in (400, 401):
                    raise SunatError(f"SUNAT rechazó las credenciales para {nombre} (HTTP {r.status_code})")
                ultimo = f"HTTP {r.status_code}"
                time.sleep(3 * i)
            raise SunatError(f"SUNAT no dio el permiso {nombre}: {ultimo}")

    def tk_sire(self):
        return self._token("sire", "https://api-sire.sunat.gob.pe")

    def tk_cpe(self):
        return self._token("cpe", CPE + "/consultaxml")

    validez_cred = None   # {"ruc", "id", "s"}: credencial «Consulta Integrada» (API SUNAT), la pone la hoja
    validez_rechazos = 0

    def tk_validez(self):
        """Consulta Integrada: necesita su PROPIA credencial de API (client_credentials por clientesextranet). Comprobado el
        03/12/2026: el token del usuario SOL o del SIRE da 401 en validarcomprobante."""
        c = self.validez_cred
        if not c:
            raise SunatError("sin credencial de Consulta Integrada")
        with self._lock:
            t = self._tk.get("validez")
            if t and t[1] > time.time():
                return t[0]
            r = self.s.post(f"{SEG}/clientesextranet/{c['id']}/oauth2/token/", timeout=40,
                            data={"grant_type": "client_credentials", "scope": "https://api.sunat.gob.pe/v1/contribuyente/contribuyentes",
                                  "client_id": c["id"], "client_secret": c["s"]})
            if r.status_code != 200 or not r.json().get("access_token"):
                raise SunatError(f"SUNAT no aceptó la credencial de Consulta Integrada (HTTP {r.status_code})")
            d = r.json()
            self._tk["validez"] = (d["access_token"], time.time() + int(d.get("expires_in") or 3600) - 300)
            return d["access_token"]

    # ------------------------------------------------------------------ SIRE
    def _sget(self, url, params=None, accept="application/json", intentos=4):
        ultimo = ""
        for i in range(1, intentos + 1):
            try:
                r = self.s.get(url, params=params, timeout=90, headers={
                    "Content-Type": "application/json", "Accept": accept, "Authorization": "Bearer " + self.tk_sire()})
            except requests.RequestException as e:
                ultimo = f"red ({type(e).__name__})"
                time.sleep(3 * i)
                continue
            if r.status_code == 200 and accept == "application/json" and r.text[:50].lstrip().startswith("<"):
                ultimo = "página web en vez de datos"
                time.sleep(3 * i)
                continue
            if r.status_code == 200:
                return r
            if r.status_code == 429:
                ultimo = "límite 429"
                time.sleep(10 * i)
                continue
            if r.status_code >= 500:
                ultimo = f"HTTP {r.status_code}"
                time.sleep(3 * i)
                continue
            raise SunatError(f"SIRE {r.status_code}: {r.text[:300]}")
        raise SunatError(f"SUNAT_CAIDO: el SIRE no respondió ({ultimo})")

    def _sjson(self, url, params=None):
        r = self._sget(url, params)
        try:
            return r.json()
        except ValueError:
            raise SunatError("SUNAT_CAIDO: el SIRE no respondió datos")

    @staticmethod
    def _ticket(d):
        if isinstance(d, dict) and d.get("numTicket"):
            return d["numTicket"]
        raise SunatError("sin ticket: " + json.dumps(d, ensure_ascii=False)[:300])

    @staticmethod
    def _vacio(e):
        t = str(e)
        return bool(re.search(r"(^|\D)(1070|1815)(\D|$)", t) or re.search(r"No se ha encontrado|No existen documentos", t))

    def _presentado(self, periodo, libro):
        est = ""
        for ej in self._sjson(f"{SIRE}/rvierce/padron/web/omisos/{LIBRO[libro]}/periodos") or []:
            for p in ej.get("lisPeriodos") or []:
                if p.get("perTributario") == periodo:
                    est = str(p.get("desEstado") or "")
        return est.strip().lower().startswith("presentado")

    def _pedir(self, periodo, libro, oficial):
        def go():
            if libro == "venta":
                if oficial:
                    return self._ticket(self._sjson(f"{SIRE}/rvierce/gestionlibro/web/registroslibros/descarga", {
                        "perTributario": periodo, "codOrigenEnvio": "2", "codTipoArchivo": "0", "codProceso": "23",
                        "codLibro": LIBRO["venta"]}))
                return self._ticket(self._sjson(f"{SIRE}/rvie/propuesta/web/propuesta/{periodo}/exportapropuesta",
                                                {"codTipoArchivo": "0"}))
            if oficial:
                return self._ticket(self._sjson(
                    f"{SIRE}/rce/ajustesposteriores/web/ajustesposteriores/{periodo}/solicitardescarga",
                    {"codTipoArchivo": "0", "codMoneda": "PEN", "codProceso": "70", "codOrigen": "2", "lisPeriodos": periodo}))
            return self._ticket(self._sjson(
                f"{SIRE}/rce/propuesta/web/propuesta/{periodo}/exportacioncomprobantepropuesta",
                {"codTipoArchivo": "0", "codOrigenEnvio": "2"}))
        try:
            return go()
        except SunatError as e:   # un pedido ya en curso (42209 «Ticket: N»): se espera ese
            m = "42209" in str(e) and re.search(r"Ticket:\s*(\d{8,})", str(e))
            if m:
                return m.group(1)
            raise

    def _esperar(self, ticket, periodo, tope=900):
        t0, pausa = time.time(), 3
        while time.time() - t0 < tope:
            d = self._sjson(f"{SIRE}/rvierce/gestionprocesosmasivos/web/masivo/consultaestadotickets",
                            {"perIni": periodo, "perFin": periodo, "page": 1, "perPage": 50, "numTicket": ticket})
            reg = next((r for r in d.get("registros") or [] if r.get("numTicket") == ticket or
                        (r.get("detalleTicket") or {}).get("numTicket") == ticket), None)
            if reg:
                det = reg.get("detalleTicket") or {}
                txt = (str(det.get("desEstadoEnvio") or "") + " " + str(reg.get("desEstadoProceso") or "")).lower()
                if "error" in txt:
                    raise SunatError("SUNAT_TICKET_ERROR")
                if "terminado" in txt:
                    return [{"nombre": a["nomArchivoReporte"],
                             "tipo": a.get("codTipoAchivoReporte") or a.get("codTipoArchivoReporte"),
                             "per": reg.get("perTributario") or periodo, "proc": reg.get("codProceso"),
                             "ticket": reg.get("numTicket") or ticket}
                            for a in (reg.get("archivoReporte") or det.get("archivoReporte") or [])
                            if a.get("nomArchivoReporte")]
            time.sleep(pausa)
            pausa = min(20, pausa * 2)
        raise SunatError("SUNAT_CAIDO: el SIRE no terminó el reporte a tiempo")

    def _bajar(self, a, libro):
        try:
            r = self._sget(f"{SIRE}/rvierce/gestionprocesosmasivos/web/masivo/archivoreporte", {
                "nomArchivoReporte": a["nombre"], "codTipoArchivoReporte": a["tipo"], "codLibro": LIBRO[libro],
                "perTributario": a["per"], "codProceso": a["proc"], "numTicket": a["ticket"]}, accept="*/*", intentos=3)
        except SunatError as e:
            # Probado (09/12/2026): en un mes SIN movimiento (o sin SIRE todavía) SUNAT termina el pedido normal, pero al
            # bajar el archivo responde «Error 500» siempre. Se toma como mes vacío (código 1070 = «sin documentos»).
            if "SUNAT_CAIDO" in str(e) and "HTTP 50" in str(e):
                raise SunatError("1070 SIN_ARCHIVO: SUNAT terminó el pedido pero no entrega archivo (mes sin movimiento)")
            raise
        if not r.content or r.content[:15].lstrip().lower().startswith((b"<!doctype", b"<html")):
            raise SunatError("SUNAT no entregó el archivo del reporte")
        return r.content

    ESPERA_SIRE = 300   # ⏱ lo más que se espera un reporte del SIRE (antes 15 min × 3 intentos: un mes podía trabar 45 min o más)

    def _reporte(self, periodo, libro, oficial):
        """Archivos crudos (bytes) de un reporte del SIRE: propuesta (oficial=False) o registro presentado (oficial=True)."""
        return [self._bajar(a, libro) for a in self._esperar(self._pedir(periodo, libro, oficial), periodo, tope=self.ESPERA_SIRE)]

    def sire_versiones(self, periodo, libro="compra"):
        """Propuesta y registro aceptado del mes (si está presentado). → {presentado, propuesta, registro, error_propuesta}
        con cada versión = {"crudo": [bytes], "filas": [dict]} o None si no se pudo. «filas» = la que se usa para el libro:
        el registro presentado; si está vacío o no está presentado, la propuesta (igual que antes)."""
        pres = self._presentado(periodo, libro)
        out = {"presentado": pres, "propuesta": None, "registro": None, "error_propuesta": ""}
        for ver in (["registro", "propuesta"] if pres else ["propuesta"]):
            for intento in range(3):
                try:
                    crudo = self._reporte(periodo, libro, ver == "registro")
                    out[ver] = {"crudo": crudo, "filas": filas_de(crudo, CAB_VENTAS if libro == "venta" else None)}
                    break
                except SunatError as e:
                    if "SIN_ARCHIVO" in str(e) and intento < 2:   # «Error 500» al bajar: puede ser vacío o un tropiezo de SUNAT → se pide de nuevo
                        time.sleep(8)
                        continue
                    if self._vacio(e):
                        out[ver] = {"crudo": [], "filas": []}
                        break
                    if "SUNAT_CAIDO" in str(e):   # ya se esperó el tope: no se vuelve a esperar otras 2 veces
                        if ver == "propuesta" and pres:
                            out["error_propuesta"] = str(e)[:120]
                            break
                        raise
                    if intento == 2:
                        if ver == "propuesta" and pres:   # la propuesta de un mes ya presentado es solo para comparar
                            out["error_propuesta"] = str(e)[:120]
                            break
                        raise
                    time.sleep(5)
        reg, pro = out["registro"], out["propuesta"]
        if pres and reg is not None and not reg["filas"] and pro and pro["filas"]:
            # Probado (09/12/2026): SUNAT a veces da el registro presentado «vacío» y minutos después completo. Si la propuesta
            # tiene comprobantes, se vuelve a pedir el registro antes de creer que se presentó sin comprobantes.
            for _ in range(2):
                time.sleep(15)
                try:
                    crudo = self._reporte(periodo, libro, True)
                    f = filas_de(crudo, CAB_VENTAS if libro == "venta" else None)
                    if f:
                        out["registro"] = reg = {"crudo": crudo, "filas": f}
                        break
                except SunatError:
                    pass
        if reg and reg["filas"]:
            out["filas"], out["modo"] = reg["filas"], "registro"
        elif pro and pro["filas"]:
            out["filas"], out["modo"] = pro["filas"], "propuesta"
        else:
            out["filas"], out["modo"] = [], "vacío"
        return out

    # 🗂️ Compras de un mes YA PRESENTADO: los otros archivos que da SUNAT (los mismos botones de «Descarga de Registros - RCE»).
    # Probado (17/12/2026) con el mismo servicio que el registro, cambiando codProceso: 70 = Descarga RCE (el registro vigente,
    # con los ajustes ya aplicados), 67 = Reporte de ajustes posteriores, 69 = Descarga consolidada (originales + cada ajuste
    # marcado «Ajuste»). 68 responde «sin información» cuando no hay nada: se toma como «Ajustes de periodos anteriores».
    EXTRAS_RCE = (("67", "Ajustes posteriores"), ("68", "Ajustes periodos anteriores"), ("69", "Consolidado"))

    def sire_extras(self, periodo):
        """→ {titulo: [bytes]} solo de los que existen. Si uno falla, se sigue con los demás (no traba la descarga)."""
        out = {}
        for cod, titulo in self.EXTRAS_RCE:
            try:
                tk = self._ticket(self._sjson(f"{SIRE}/rce/ajustesposteriores/web/ajustesposteriores/{periodo}/solicitardescarga",
                                              {"codTipoArchivo": "0", "codMoneda": "PEN", "codProceso": cod, "codOrigen": "2", "lisPeriodos": periodo}))
                crudo = [self._bajar(a, "compra") for a in self._esperar(tk, periodo, tope=300)]
                if crudo:
                    out[titulo] = crudo
            except SunatError as e:
                if not self._vacio(e) and "SIN_ARCHIVO" not in str(e):
                    out.setdefault("_errores", []).append(f"{titulo}: {str(e)[:80]}")
        return out

    def cuantos_ajustes(self, periodo):
        """🔎 Rápido: ¿el mes de compras tiene ajustes posteriores? Pide SOLO el «Consolidado» (69) y cuenta sus líneas «Ajuste».
        → (presentado: bool, n_ajustes: int). Si SUNAT no tiene el archivo: 0."""
        if not self._presentado(periodo, "compra"):
            return False, 0
        try:
            tk = self._ticket(self._sjson(f"{SIRE}/rce/ajustesposteriores/web/ajustesposteriores/{periodo}/solicitardescarga",
                                          {"codTipoArchivo": "0", "codMoneda": "PEN", "codProceso": "69", "codOrigen": "2", "lisPeriodos": periodo}))
            crudos = [self._bajar(a, "compra") for a in self._esperar(tk, periodo, tope=300)]
        except SunatError as e:
            if self._vacio(e) or "SIN_ARCHIVO" in str(e):
                return True, 0
            raise
        import io  # noqa: PLC0415
        import zipfile  # noqa: PLC0415
        n = 0
        for c in crudos:
            textos = [c]
            if c[:2] == b"PK":
                with zipfile.ZipFile(io.BytesIO(c)) as z:
                    textos = [z.read(x) for x in z.namelist() if not x.endswith("/")]
            for t in textos:
                n += sum(1 for ln in t.decode("utf-8", "replace").splitlines() if ln.split("|")[0].strip() == "Ajuste")
        return True, n

    def sire(self, periodo, libro="compra"):
        """→ (filas: list[dict], modo). Cada fila con sus columnas por nombre (encabezado del TXT de SUNAT)."""
        oficial = self._presentado(periodo, libro)
        modo = "registro" if oficial else "propuesta"
        archivos = None
        for intento in range(3):
            try:
                tk = self._pedir(periodo, libro, oficial)
                archivos = self._esperar(tk, periodo, tope=self.ESPERA_SIRE)
                contenidos = [self._bajar(a, libro) for a in archivos]
                break
            except SunatError as e:
                if self._vacio(e):
                    if oficial:   # el registro presentado vacío: se prueba la propuesta
                        oficial, modo = False, "propuesta"
                        continue
                    return [], "vacío"
                if intento == 2 or "SUNAT_CAIDO" in str(e):
                    raise
                time.sleep(5)
        filas = filas_de(contenidos, CAB_VENTAS if libro == "venta" else None)
        return filas, modo

    # ------------------------------------------------------------------ controlcpe (XML y JSON)
    def _cget(self, url, intentos=3):
        for i in range(1, intentos + 1):
            try:
                r = self.s.get(url, timeout=60, headers={"Authorization": "Bearer " + self.tk_cpe()})
            except requests.RequestException as e:
                self.ult_cpe = f"red ({type(e).__name__})"
                time.sleep(2 * i)
                continue
            self.ult_cpe = f"HTTP {r.status_code}"   # para decir por qué no respondió (solo el código, sin datos)
            if r.status_code == 401:
                with self._lock:
                    self._tk.pop("cpe", None)
                continue
            if r.status_code == 429 or r.status_code >= 500:
                time.sleep(3 * i)
                continue
            return r
        return None

    def xml(self, emisor, tipo, serie, numero):
        """→ bytes del XML del comprobante (sin la constancia R-), None si SUNAT no lo tiene, o lanza si no respondió."""
        r = self._cget(f"{CPE}/consultaxml/{emisor}-{tipo}-{serie}-{numero}")
        if r is None:
            raise SunatError("sin respuesta de controlcpe: " + str(getattr(self, "ult_cpe", "?")))
        if r.status_code != 200 or not r.content:
            return None
        try:
            with zipfile.ZipFile(io.BytesIO(r.content)) as z:
                for n in z.namelist():
                    if n.lower().endswith(".xml") and not n.split("/")[-1].upper().startswith("R-"):
                        return z.read(n)
        except zipfile.BadZipFile:
            if r.content.lstrip()[:5] == b"<?xml":
                return r.content
        return None

    def datos(self, emisor, tipo, serie, numero):
        """→ dict con los datos (JSON) del comprobante, o None si SUNAT no lo tiene."""
        palabras = PALABRAS.get(tipo, [])
        if tipo in self.palabra_ok:
            palabras = [self.palabra_ok[tipo]] + [p for p in palabras if p != self.palabra_ok[tipo]]
        for p in palabras:
            r = self._cget(f"{CPE}/comprobantes/{p}/{emisor}-{serie}-{numero}")
            if r is None:
                raise SunatError("sin respuesta de controlcpe: " + str(getattr(self, "ult_cpe", "?")))
            if r.status_code == 200:
                try:
                    d = r.json()
                except ValueError:
                    continue
                if isinstance(d, dict) and (d.get("numeroRuc") or d.get("serieComprobante")):
                    self.palabra_ok[tipo] = p
                    return d
        return None

    # ------------------------------------------------------------------ validez
    def validar(self, emisor, tipo, serie, numero, fecha_ddmmyyyy, monto):
        if not self.validez_cred or self.validez_rechazos >= 5:   # sin credencial o SUNAT la rechaza: no perder tiempo
            return None
        cuerpo = {"numRuc": emisor, "codComp": tipo, "numeroSerie": serie, "numero": str(int(numero)) if str(numero).isdigit() else numero,
                  "fechaEmision": fecha_ddmmyyyy}
        if monto not in (None, ""):
            cuerpo["monto"] = f"{float(monto):.2f}"
        for i in range(1, 4):
            try:
                r = self.s.post(VALIDEZ.format(ruc=self.validez_cred.get("ruc") or self.ruc), json=cuerpo, timeout=40,
                                headers={"Authorization": "Bearer " + self.tk_validez()})
            except requests.RequestException:
                time.sleep(2 * i)
                continue
            if r.status_code == 200:
                try:
                    j = r.json()
                except ValueError:
                    return None
                return j.get("data") if j.get("success") else {"error": str(j.get("message") or "")[:120]}
            if r.status_code in (401, 403):
                with self._lock:
                    self._tk.pop("validez", None)
                    self.validez_rechazos += 1
                if self.validez_rechazos >= 5:
                    return None
            time.sleep(i)
        return None


# ---------------------------------------------------------------------------------------------- TXT del SIRE
# Títulos del Registro de VENTAS. La PROPUESTA de ventas trae esta fila de títulos; el REGISTRO ya
# presentado (libro electrónico «LE…OIM…») viene SIN títulos y con una columna menos (sin «CLU»),
# pero con las MISMAS columnas en el MISMO orden. Cuando falta el encabezado se usan estos nombres por
# posición, así todo lo de abajo (de_sire, col) funciona igual que con la propuesta.
CAB_VENTAS = [
    "Ruc", "Razon Social", "Periodo", "CAR SUNAT", "Fecha de emisión", "Fecha Vcto/Pago",
    "Tipo CP/Doc.", "Serie del CDP", "Nro CP o Doc. Nro Inicial (Rango)", "Nro Final (Rango)",
    "Tipo Doc Identidad", "Nro Doc Identidad", "Apellidos Nombres/ Razón Social",
    "Valor Facturado Exportación", "BI Gravada", "Dscto BI", "IGV / IPM", "Dscto IGV / IPM",
    "Mto Exonerado", "Mto Inafecto", "ISC", "BI Grav IVAP", "IVAP", "ICBPER", "Otros Tributos",
    "Total CP", "Moneda", "Tipo Cambio", "Fecha Emisión Doc Modificado", "Tipo CP Modificado",
    "Serie CP Modificado", "Nro CP Modificado", "ID Proyecto Operadores Atribución", "Tipo de Nota",
    "Est. Comp", "Valor FOB Embarcado", "Valor OP Gratuitas", "Tipo Operación", "DAM / CP", "CLU",
]


def filas_de(contenidos, cab_conocida=None):
    """Archivos crudos del SIRE (zip o txt) → filas. cab_conocida: títulos a usar si el TXT no los trae."""
    filas = []
    for c in contenidos:
        textos = []
        if c[:2] == b"PK":
            with zipfile.ZipFile(io.BytesIO(c)) as z:
                textos = [z.read(n) for n in z.namelist() if not n.endswith("/")]
        else:
            textos = [c]
        for t in textos:
            filas += leer_txt(t.decode("utf-8", "replace"), cab_conocida)
    return filas


def leer_txt(txt, cab_conocida=None):
    """TXT del SIRE (separado por «|») → list[dict] con las columnas por nombre.
    Normalmente la 1ª línea es el encabezado. El registro de ventas presentado viene SIN encabezado
    (cada línea empieza por el RUC): ahí se usan los títulos 'cab_conocida' y TODAS las líneas son datos."""
    lin = [l for l in txt.replace("\r", "").split("\n") if l.strip()]
    if not lin:
        return []
    cab = [h.replace("﻿", "").strip() for h in lin[0].split("|")]
    if re.fullmatch(r"\d{11}", cab[0] or ""):
        if cab_conocida:
            return [dict(zip(cab_conocida, l.split("|"))) for l in lin]
        raise SunatError("el TXT del SIRE no trae encabezado")
    return [dict(zip(cab, l.split("|"))) for l in lin[1:]]


def col(fila, *patrones):
    """Valor de la primera columna cuyo nombre coincide con alguno de los patrones (sin distinguir mayúsculas)."""
    for p in patrones:
        rx = re.compile(p, re.I)
        for k, v in fila.items():
            if rx.search(k):
                return (v or "").strip()
    return ""


# ---------------------------------------------------------------------------------------------- SSCO
def ssco():
    """Padrón SSCO de SUNAT (Excel público) → {ruc: {nombre, resolucion, firme, publicada}} (fechas AAAA-MM-DD)."""
    import openpyxl
    r = requests.get(SSCO_XLSX, timeout=90, headers={"User-Agent": UA})
    r.raise_for_status()
    ws = openpyxl.load_workbook(io.BytesIO(r.content), read_only=True, data_only=True).worksheets[0]
    filas = ws.iter_rows(values_only=True)
    idx = None
    out = {}
    f = lambda v: v.strftime("%Y-%m-%d") if hasattr(v, "strftime") else str(v or "")
    for fila in filas:
        if idx is None:
            enc = [str(x or "").lower() for x in fila]
            if "ruc" in enc:
                b = lambda rx: next((j for j, h in enumerate(enc) if re.search(rx, h)), -1)
                idx = {"ruc": enc.index("ruc"), "nombre": b(r"raz.n social"), "resolucion": b(r"^resoluci"),
                       "firme": b(r"firme"), "publicada": b(r"publicaci")}
            continue
        ruc = re.sub(r"\D", "", str(fila[idx["ruc"]] or ""))
        if len(ruc) == 11 and ruc not in out:
            out[ruc] = {k: f(fila[j]) if j >= 0 else "" for k, j in idx.items() if k != "ruc"}
    return out
