"""
descargar_detracciones.py — Proyecto "Detracciones · Grupo".

Descarga de SUNAT SOL los DEPÓSITOS DE DETRACCIONES (SPOT) de UNA empresa, mes a
mes por fecha de pago, desde la opción de la nueva plataforma "Mis declaraciones
y pagos" → Consultas → "Consulta de Pago de Detracciones" (menú 55.2.1.1.4).

Lo bajado va DIRECTO a la hoja «Detracciones · Grupo» (su aplicación web), con la
llave de un solo uso que la hoja crea al pedir la descarga (variables DESTINO y
LLAVE). En el repositorio (público) NO se guarda nada, y el registro solo muestra
cuántos depósitos hubo por mes (sin montos, proveedores ni números de constancia).

Cuidado con SUNAT: a veces responde vacío un mes que sí tiene depósitos. Si un mes
llega vacío y la hoja ya tenía depósitos de ese mes, se vuelve a consultar; si
sigue vacío, NO se manda (se conservan los de la hoja) y la empresa queda «con
error» para que la hoja la reintente más tarde.

Cómo lo hace: entra con la clave SOL y pide el JSON de la Plataforma Única igual que lo
hace la pantalla, pero SIN abrir un navegador (reutiliza la sesión y sus cookies); lee la
ruta .../declapago/detracciones/t/consultar. Es rápida y no necesita Chrome. Solo LEE; no
paga ni modifica nada.

Las claves SOL llegan por variables de entorno (SUNAT_RUC, SUNAT_USUARIO,
SUNAT_CLAVE) y nunca se imprimen.

Uso:  DESTINO=... LLAVE=... python descargar_detracciones.py [--desde 202601] [--hasta 202609] [--ivap] [--constancias]
      Sin --desde: los últimos 30 días (por fecha de pago). DESTINO=prueba: no manda nada.
"""
import argparse
import calendar
import csv
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

PLATAFORMA = "https://e-menu.sunat.gob.pe/cl-ti-itmenu2/MenuInternetPlataforma.htm?pestana=*&agrupacion=*"
OPCION = "55.2.1.1.4"   # Consulta de Pago de Detracciones
API = "/detracciones/t/consultar"
DIAS = 30   # descarga automática y «lo nuevo»: los últimos 30 días por fecha de pago
CUENTAS = {"1": "Convencional", "2": "Especial IVAP", "3": "Ley 30737"}
TIPOS = {"pagosIndividuales": "Individual", "pagosMasivos": "Masivo"}
COLS = ["empresa_ruc", "rol", "consulta", "tipo_cuenta", "num_cuenta", "fecha_pago", "periodo",
        "tipo_comprobante", "serie", "numero", "constancia", "ruc_proveedor", "proveedor",
        "tipo_doc_adquiriente", "doc_adquiriente", "adquiriente", "tipo_operacion", "tipo_bien",
        "monto", "npd", "origen", "num_presentacion", "usuario_sol"]


def meses(desde, hasta):
    a, m = int(desde[:4]), int(desde[4:6])
    while f"{a}{m:02d}" <= hasta:
        yield a, m
        m += 1
        if m == 13:
            a, m = a + 1, 1


def fila(r, ruc, consulta, cuenta):
    doc_adq = str(r.get("num_doc_adq") or "").strip()
    ruc_prov = str(r.get("num_ruc_proveedor") or "").strip()
    rol = "COMPRA" if doc_adq == ruc else ("VENTA" if ruc_prov == ruc else "OTRO")
    return {
        "empresa_ruc": ruc, "rol": rol, "consulta": consulta,
        "tipo_cuenta": CUENTAS.get(str(r.get("cod_tipcta") or cuenta), str(r.get("cod_tipcta") or "")),
        "num_cuenta": str(r.get("num_cuenta") or "").strip(),
        "fecha_pago": str(r.get("fec_pago_desc") or "").strip(),
        "periodo": str(r.get("per_tributario") or "").strip(),
        "tipo_comprobante": str(r.get("cod_tipcomprobante") or "").strip(),
        "serie": str(r.get("num_serie") or "").strip(),
        "numero": str(r.get("num_comprobante") or "").strip(),
        "constancia": str(r.get("num_constancia") or "").strip(),
        "ruc_proveedor": ruc_prov, "proveedor": re.sub(r"\s+", " ", str(r.get("des_prov") or "")).strip(),
        "tipo_doc_adquiriente": str(r.get("tip_doc_adq") or "").strip(), "doc_adquiriente": doc_adq,
        "adquiriente": re.sub(r"\s+", " ", str(r.get("des_adq") or "")).strip(),
        "tipo_operacion": str(r.get("tip_operacion") or "").strip(),
        "tipo_bien": str(r.get("tip_bien") or "").strip(),
        "monto": r.get("mto_deposito") if r.get("mto_deposito") is not None else r.get("mto_deposito_desc", ""),
        "npd": str(r.get("num_npd") or "").strip(), "origen": str(r.get("origen_desc") or "").strip(),
        "num_presentacion": str(r.get("num_pres") or "").strip(),
        "usuario_sol": str(r.get("cod_usuario_sol") or "").strip(),
    }


class ConsultaDirecta:
    """Descarga SIN navegador: reutiliza la sesión SOL (cookies) y pide el JSON de la
    Plataforma Única (ruta .../declapago/detracciones). Métodos: consultar(), reabrir(), constancia()."""

    def __init__(self, ruc, usuario, clave):
        # Import perezoso de la sesión SOL compartida (vive en retenciones/scripts).
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "retenciones", "scripts"))
        from descargar_cre import Sol  # noqa: E402
        self.sol = Sol()
        self.sol.login(ruc, usuario, clave)
        self.sol.entrar_plataforma(OPCION, ruc, usuario, clave)
        self.base = f"{self.sol.PLAT}/v1/recaudacion/tributaria/declapago/detracciones"
        # Prueba corta: si la plataforma no responde bien, se corta con error.
        st, _ = self.sol.pedir(f"{self.base}/t/obtenervaloresparametrosiniciales?_={int(time.time()*1000)}",
                               headers=self.sol.cab_plataforma(), intentos=2)
        if st != 200:
            raise RuntimeError(f"la plataforma no respondió la prueba (HTTP {st})")

    def reabrir(self):
        return   # no hace falta reabrir ningún formulario

    def consultar(self, ini, fin, cuenta, tipo):
        q = urllib.parse.urlencode({"fechaInicio": ini, "fechaFin": fin, "tipoCuenta": cuenta,
                                    "tipoConsulta": tipo, "periodo": "", "_": str(int(time.time() * 1000))})
        st, t = self.sol.pedir(f"{self.base}/t/consultar?{q}", headers=self.sol.cab_plataforma(), intentos=3)
        d = json.loads(t)
        if str(d.get("cod")) != "200":
            msg = str(d.get("msg") or d)[:200]
            if re.search(r"no se encontr", msg, re.I):
                return []
            raise RuntimeError(f"SUNAT respondió: {msg}")
        return d.get("resultado") or []

    def constancia(self, numero, indice):
        """Constancia de Depósito oficial (HTML), por la vía directa:
        GET .../e/obtenerconstancia (valida) y POST .../t/descargarconstancia (baja el HTML)."""
        try:
            st, t = self.sol.pedir(f"{self.base}/e/obtenerconstancia?indice={indice}&numeroConstancia={numero}"
                                   f"&_={int(time.time()*1000)}", headers=self.sol.cab_plataforma(), intentos=2)
            d = json.loads(t)
            datos = (d.get("resultado") or {}).get("constancia") or {}
            if str(d.get("cod")) != "200" or str(datos.get("numeroConstancia")) != str(numero):
                return None
            cuerpo = json.dumps(datos, ensure_ascii=False).encode("utf-8")
            _, html = self.sol.pedir(f"{self.base}/t/descargarconstancia?numeroConstancia={numero}",
                                     datos=cuerpo, headers=self.sol.cab_plataforma(), intentos=2)
            if str(numero) in (html or ""):
                return html
        except Exception as e:   # noqa: BLE001
            print(f"     una constancia no se pudo bajar (directo): {re.sub(chr(92) + 'd{6,}', '#', str(e))[:150]}")
        return None


def enviar(destino, llave, datos, intentos=3):
    """Manda a la hoja (aplicación web de Apps Script) y devuelve su respuesta JSON. DESTINO=prueba: no manda nada."""
    if destino == "prueba":
        return {"ok": True, "meses": {}, "constancias": []} if datos.get("accion") == "estado" else {"ok": True}
    cuerpo = json.dumps(dict(datos, llave=llave), ensure_ascii=False).encode("utf-8")
    ultimo = None
    for i in range(intentos):
        try:
            req = urllib.request.Request(destino, data=cuerpo, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=180) as r:
                res = json.loads(r.read().decode("utf-8", "replace"))
            if not res.get("ok"):
                raise RuntimeError(res.get("error") or "la hoja no aceptó el envío")
            return res
        except Exception as e:   # noqa: BLE001
            ultimo = e
            time.sleep(5 * (i + 1))
    raise RuntimeError(f"No se pudo mandar a la hoja: {re.sub(r'https?://\S+', '<hoja>', str(ultimo))[:200]}")


def nombre_empresa(ruc):
    try:
        with open("empresas.json", encoding="utf-8") as fh:
            for e in json.load(fh).get("empresas", []):
                if str(e.get("ruc")) == ruc:
                    return str(e.get("nombre") or ruc)
    except Exception:   # noqa: BLE001
        pass
    return ruc


def procesar(c, a, ruc, empresa, destino, llave, desde, hasta, inicio, hoy, cuentas, en_hoja, ya, fallidos, conservados):
    """Recorre los meses con el motor directo 'c' y manda a la hoja."""
    total, fallidas = 0, 0
    for anio, mes in meses(desde, hasta):
        ult = calendar.monthrange(anio, mes)[1]
        fin_d = min(dt.date(anio, mes, ult), hoy)
        if fin_d < dt.date(anio, mes, 1):
            continue
        ini_d = max(dt.date(anio, mes, 1), inicio) if inicio else dt.date(anio, mes, 1)
        parcial = ini_d.day > 1   # mes empezado a la mitad: en la hoja solo se reemplaza desde ese día
        ini, fin = ini_d.strftime("%d/%m/%Y"), fin_d.strftime("%d/%m/%Y")
        clave_mes = f"{anio}{mes:02d}"
        antes = int(en_hoja.get(clave_mes) or 0)

        def consultar_mes():
            filas, crudos = {}, []
            for cuenta in cuentas:
                for tipo, nombre in TIPOS.items():
                    res = c.consultar(ini, fin, cuenta, tipo)
                    if tipo == "pagosIndividuales":
                        crudos = res
                    for r in res:
                        if r.get("num_constancia"):
                            f = fila(r, ruc, nombre, cuenta)
                            filas[(f["constancia"], f["num_presentacion"])] = f
                    time.sleep(1)
            return filas, crudos

        try:
            filas, individuales = consultar_mes()
            if not filas and antes:
                # SUNAT a veces responde vacío: se vuelve a abrir la consulta y se pregunta otra vez
                print(f"  {anio}-{mes:02d}: SUNAT respondió vacío y la hoja tiene {antes}; se vuelve a consultar…")
                time.sleep(10)
                c.reabrir()
                filas, individuales = consultar_mes()
        except Exception as e:   # noqa: BLE001
            # No se pisa lo que ya estaba en la hoja de ese mes; se sigue con los demás.
            print(f"  {anio}-{mes:02d}: NO se pudo consultar ({re.sub(chr(92) + 'd{6,}', '#', str(e))[:200]})")
            fallidos.append(clave_mes)
            continue
        if not filas and antes:
            print(f"  {anio}-{mes:02d}: SUNAT volvió a responder vacío; se CONSERVAN los {antes} depósitos de la hoja")
            conservados.append(clave_mes)
            continue
        r = enviar(destino, llave, {"accion": "mes", "ruc": ruc, "periodo": clave_mes, "filas": list(filas.values()),
                                    "desde": ini_d.isoformat() if parcial else ""})
        if r.get("conservado"):
            conservados.append(clave_mes)
        nuevas = 0
        if a.constancias:
            abierta = False
            porc = {f["constancia"]: f for f in filas.values()}
            # hay que volver a consultar «Pagos individuales» para abrir cada constancia desde su lista
            pendientes = [(k, str(x.get("num_constancia") or "").strip()) for k, x in enumerate(individuales)]
            pendientes = [(k, n) for k, n in pendientes if n and n not in ya]
            if pendientes:
                individuales = c.consultar(ini, fin, "1", "pagosIndividuales")
                for k, x in enumerate(individuales):
                    num = str(x.get("num_constancia") or "").strip()
                    if not num or num in ya:
                        continue
                    html = c.constancia(num, k)
                    abierta = True
                    if html:
                        enviar(destino, llave, {"accion": "constancia", "ruc": ruc, "empresa": empresa, "periodo": clave_mes,
                                                "num": num, "fila": porc.get(num) or {}, "html": html})
                        ya.add(num)
                        nuevas += 1
                    else:
                        fallidas += 1
            if abierta:
                c.reabrir()
        compras = sum(1 for f in filas.values() if f["rol"] == "COMPRA")
        print(f"  {anio}-{mes:02d}: {len(filas)} depósitos (como adquiriente {compras}, como proveedor {len(filas) - compras})"
              + (f" · constancias nuevas {nuevas}" if a.constancias else ""))
        total += len(filas)
    print(f"Listo: {total} depósitos." + (f" Meses que fallaron: {', '.join(fallidos)}" if fallidos else "")
          + (f" Meses conservados: {', '.join(conservados)}" if conservados else "")
          + (f" Constancias que no se pudieron bajar: {fallidas} (se reintentan la próxima vez)" if fallidas else ""))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", default="", help="AAAAMM (fecha de pago); vacío = los últimos 30 días")
    ap.add_argument("--hasta", default="", help="AAAAMM; vacío = este mes")
    ap.add_argument("--ivap", action="store_true", help="consultar también la cuenta especial IVAP")
    ap.add_argument("--constancias", action="store_true",
                    help="bajar también la Constancia de Depósito de cada detracción (solo las que la hoja aún no tiene)")
    a = ap.parse_args()
    ruc, usuario, clave = (os.environ.get(k, "") for k in ["SUNAT_RUC", "SUNAT_USUARIO", "SUNAT_CLAVE"])
    if not (ruc and usuario and clave):
        sys.exit("Faltan SUNAT_RUC / SUNAT_USUARIO / SUNAT_CLAVE")
    destino, llave = os.environ.get("DESTINO", ""), os.environ.get("LLAVE", "")
    if not (destino and (llave or destino == "prueba")):
        sys.exit("Falta la dirección y la llave de la hoja: pida la descarga desde la hoja «Detracciones · Grupo» "
                 "(menú 🏦 Detracciones) o desde el bot. Lo bajado ya no se guarda en el repositorio.")
    hoy = dt.datetime.now(dt.timezone(dt.timedelta(hours=-5))).date()
    hasta = (a.hasta or hoy.strftime("%Y%m")).strip()
    # Sin --desde: solo los últimos DIAS días (la descarga automática y «lo nuevo»). Con --desde: meses completos.
    inicio = None
    if a.desde.strip():
        desde = a.desde.strip()
    else:
        inicio = hoy - dt.timedelta(days=DIAS)
        desde = inicio.strftime("%Y%m")
    if not re.fullmatch(r"\d{6}", desde) or not re.fullmatch(r"\d{6}", hasta):
        sys.exit("--desde/--hasta deben ser AAAAMM")
    cuentas = ["1"] + (["2"] if a.ivap else [])
    empresa = nombre_empresa(ruc)
    print(f"Detracciones pagadas " + (f"de los últimos {DIAS} días (desde {inicio.strftime('%d/%m/%Y')})" if inicio else f"de {desde} a {hasta}")
          + f" · cuentas: {', '.join(CUENTAS[c] for c in cuentas)}")

    fallidos, conservados = [], []
    t0 = time.time()
    try:
        hoja = enviar(destino, llave, {"accion": "estado", "ruc": ruc, "desde": inicio.isoformat() if inicio else ""})
        en_hoja, ya = hoja.get("meses") or {}, set(str(x) for x in hoja.get("constancias") or [])
        # Vía DIRECTA (sin navegador): reutiliza la sesión SOL y pide el JSON de la plataforma.
        c = ConsultaDirecta(ruc, usuario, clave)
        procesar(c, a, ruc, empresa, destino, llave, desde, hasta, inicio, hoy, cuentas, en_hoja, ya, fallidos, conservados)
        print(f"⏱️ {time.time() - t0:.0f} s en total")
    except Exception as e:   # noqa: BLE001
        msg = re.sub(r"https?://\S+", "<hoja>", str(e))[:200]
        print(f"ERROR: {msg}")
        try:
            enviar(destino, llave, {"accion": "fin", "ruc": ruc, "ok": False, "error": msg})
        except Exception:   # noqa: BLE001
            pass
        sys.exit(1)
    malo = bool(fallidos or conservados)
    enviar(destino, llave, {"accion": "fin", "ruc": ruc, "ok": not malo, "fallidos": fallidos, "conservados": conservados,
                            "error": " · ".join(x for x in [("meses sin consultar: " + ", ".join(fallidos)) if fallidos else "",
                                                            ("SUNAT respondió vacío: " + ", ".join(conservados)) if conservados else ""] if x)})
    if malo:
        sys.exit(1)


if __name__ == "__main__":
    main()
