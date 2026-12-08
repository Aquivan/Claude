"""
descargar_declaraciones.py — Proyecto "Declaraciones · Grupo" (carpeta declaraciones/).

Baja de SUNAT SOL las DECLARACIONES presentadas de UNA empresa (por defecto PDT 621 IGV-Renta,
PDT 601 PLAME y PDT 626 Agentes de Retención), con su constancia oficial en PDF, desde
«Mis declaraciones y pagos» → Consultas → «Consulta de Declaraciones y Pagos» (menú 55.2.1.1.1).
Si hay rectificatorias, baja TODAS (cada presentación tiene su N° de orden); la hoja decide cuál
es la vigente (la última) y deja las anteriores como respaldo.

NADA se guarda en GitHub (el repositorio es público): cada constancia se manda directo a la hoja
«Declaraciones · Grupo» (su aplicación web), con una llave de un solo uso que la hoja crea al pedir la
descarga. El registro solo dice cuántas hay; nunca muestra montos, números de orden ni claves.

Cómo lo hace: entra con la clave SOL y pide el JSON de la Plataforma Única igual que la pantalla, pero
SIN navegador (reutiliza la sesión y sus cookies): la lista en /factoriaConsulta, los datos en
/factoriaConstanciaFormulario y /factoriaDetalleFormulario, y los PDF (constancia y detalle) en
.../visorconstancia/factoriaGenerarReporteConstancia. Es rápida y no necesita Chrome. Solo LEE.

Variables: SUNAT_RUC, SUNAT_USUARIO, SUNAT_CLAVE (nunca se imprimen), DESTINO (URL de la hoja) y
LLAVE (llave de un solo uso).

Uso:  python descargar_declaraciones.py [--desde 202601] [--hasta 202609] [--formularios 0621,0601,0626] [--rehacer]
      Sin --desde: los últimos 3 periodos (el mes anterior y los 2 de antes).
      Exit 75 = SUNAT lenta o caída (se puede reintentar más tarde).
"""
import argparse
import base64
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

PLATAFORMA = "https://e-menu.sunat.gob.pe/cl-ti-itmenu2/MenuInternetPlataforma.htm?pestana=*&agrupacion=*"
OPCION = "55.2.1.1.1"   # Consulta de Declaraciones y Pagos
# Formularios que se piden en la consulta directa (la pantalla manda "Todos"); luego main() filtra.
FORMULARIOS = "0601,0621,0626,0648,1662,detr"
CAMPOS_LISTA = ["codFor", "desFor", "numOrd", "perTri", "strPerTri", "strFecPres", "mtoPag", "nomEntFin",
                "numOpebco", "descMedpag", "descTipoDecla", "medioPres", "tipoForm", "numOrdOri", "semFor"]


class SunatLenta(Exception):
    pass


def periodos_por_defecto():
    hoy = dt.date.today()
    a, m = hoy.year, hoy.month
    lista = []
    for _ in range(3):
        m -= 1
        if m == 0:
            a, m = a - 1, 12
        lista.append(f"{a}{m:02d}")
    return lista[-1], lista[0]


def tramos(desde, hasta):
    """Un tramo por año (la consulta de SUNAT pide mes y año de inicio y de fin)."""
    a1, a2 = int(desde[:4]), int(hasta[:4])
    for a in range(a1, a2 + 1):
        ini = desde[4:6] if a == a1 else "01"
        fin = hasta[4:6] if a == a2 else "12"
        yield str(a), ini, fin


def enviar(destino, llave, datos, intentos=3):
    """Manda a la hoja (aplicación web de Apps Script). Devuelve su respuesta JSON.
    Con DESTINO=prueba no manda nada (solo prueba la descarga): la «hoja» dice que le falta todo."""
    if destino == "prueba":
        if datos.get("accion") == "lista":
            todos = [str(i["numOrd"]) for i in datos.get("items", [])]
            return {"ok": True, "faltan": todos, "faltanDetalle": []}
        if datos.get("pdf") or datos.get("detalle"):
            print(f"     (prueba) constancia {len(base64.b64decode(datos.get('pdf') or ''))} bytes · detalle {len(base64.b64decode(datos.get('detalle') or ''))} bytes")
        return {"ok": True}
    cuerpo = json.dumps(dict(datos, llave=llave), ensure_ascii=False).encode("utf-8")
    ultimo = None
    for i in range(intentos):
        try:
            req = urllib.request.Request(destino, data=cuerpo, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=120) as r:
                txt = r.read().decode("utf-8", "replace")
            res = json.loads(txt)
            if not res.get("ok"):
                raise RuntimeError(res.get("error") or "la hoja no aceptó el envío")
            return res
        except Exception as e:   # noqa: BLE001
            ultimo = e
    raise RuntimeError(f"No se pudo mandar a la hoja: {str(ultimo)[:200]}")


class ConsultaDirecta:
    """Descarga SIN navegador: reutiliza la sesión SOL (cookies) y pide el JSON de la
    Plataforma Única. Métodos: buscar(), constancia(), detalle()."""

    def __init__(self, ruc, usuario, clave):
        # Import perezoso de la sesión SOL compartida (vive en retenciones/scripts).
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "retenciones", "scripts"))
        from descargar_cre import Sol  # noqa: E402
        self.sol = Sol()
        self.sol.login(ruc, usuario, clave)
        self.sol.entrar_plataforma(OPCION, ruc, usuario, clave)
        self.base = f"{self.sol.PLAT}/v1/recaudacion/tributaria/consultadeclaracion/t/internet/declaracion"
        self.pdf = f"{self.sol.PLAT}/v1/recaudacion/tributaria/consulta/t/visorconstancia/factoriaGenerarReporteConstancia"
        self._it = {}   # numOrd -> item del listado (para sacar ecmFormulario / ecmCasillas)
        # Prueba corta: pedir la consulta del mes actual. Si la plataforma no responde bien, se corta con error.
        hoy = dt.date.today()
        st, _ = self.sol.pedir(self._url_consulta(str(hoy.year), f"{hoy.month:02d}", str(hoy.year), f"{hoy.month:02d}"),
                               headers=self.sol.cab_plataforma(), intentos=2)
        if st != 200:
            raise RuntimeError(f"la plataforma no respondió la prueba (HTTP {st})")

    def _url_consulta(self, anio_i, mes_i, anio_f, mes_f):
        return (f"{self.base}/factoriaConsulta/{FORMULARIOS}/-/-/{mes_i}/{anio_i}/{mes_f}/{anio_f}/false/true"
                f"?_={int(time.time() * 1000)}")

    def buscar(self, anio, mes_ini, mes_fin):
        st, t = self.sol.pedir(self._url_consulta(anio, mes_ini, anio, mes_fin),
                               headers=self.sol.cab_plataforma(), intentos=3)
        if st >= 500:
            raise SunatLenta(f"SUNAT respondió HTTP {st} a la consulta")
        try:
            datos = json.loads(t)
        except Exception:
            raise SunatLenta("SUNAT no respondió la búsqueda (respuesta no esperada)")
        datos = datos if isinstance(datos, list) else []
        for x in datos:
            self._it[str(x.get("numOrd"))] = x
        return datos

    def _reporte_pdf(self, codigo_ecm, num):
        url = f"{self.pdf}?codigoEcm={urllib.parse.quote(str(codigo_ecm))}&numeroOrden={num}"
        _, b = self.sol.pedir(url, headers=self.sol.cab_plataforma({"Accept": "application/pdf,*/*"}),
                              binario=True, intentos=2)
        return b if isinstance(b, bytes) else b""

    def _json(self, clave, num):
        st, t = self.sol.pedir(f"{self.base}/{clave}/{num}", headers=self.sol.cab_plataforma(), intentos=2)
        try:
            return json.loads(t)
        except Exception:
            return {}

    def constancia(self, num):
        """Constancia oficial en PDF + los datos (factoriaConstanciaFormulario y factoriaDetalleFormulario)."""
        it = self._it.get(str(num)) or {}
        cons = self._json("factoriaConstanciaFormulario", num)
        det = self._json("factoriaDetalleFormulario", num)
        ecm = str(it.get("ecmFormulario") or "")
        if not ecm:
            raise RuntimeError("no se halló el código de la constancia (ecmFormulario)")
        pdf = self._reporte_pdf(ecm, num)
        if not pdf.startswith(b"%PDF"):
            raise RuntimeError("SUNAT no devolvió un PDF")
        return pdf, (cons if isinstance(cons, dict) else {}), (det if isinstance(det, dict) else {})

    def detalle(self, num):
        """PDF «Detalle de la declaración» (todas las casillas): mismo endpoint, con ecmCasillas.
        Si SUNAT no lo tiene, devuelve b'' (no es error)."""
        it = self._it.get(str(num)) or {}
        ecm = str(it.get("ecmCasillas") or "")
        if not ecm:
            return b""
        try:
            pdf = self._reporte_pdf(ecm, num)
        except Exception:   # noqa: BLE001
            return b""
        return pdf if pdf.startswith(b"%PDF") else b""


def procesar(c, a, ruc, destino, llave, desde, hasta, forms):
    """Recorre los periodos con el motor directo 'c' y manda a la hoja.
    Devuelve (bien, mal, total). Puede lanzar SunatLenta."""
    lista = []
    for anio, mi, mf in tramos(desde, hasta):
        lista += c.buscar(anio, mi, mf)
    items = []
    for x in lista:
        if str(x.get("codFor", "")).zfill(4) not in forms:
            continue
        it = {k: x.get(k) for k in CAMPOS_LISTA}
        it["codFor"] = str(it["codFor"]).zfill(4)
        it["numOrd"] = str(it["numOrd"])
        it["empresa"] = str(x.get("strNumRuc") or "").strip()
        items.append(it)
    print(f"SUNAT tiene {len(items)} declaración(es) de esos formularios en el rango.")
    res = enviar(destino, llave, {"accion": "lista", "ruc": ruc, "desde": desde, "hasta": hasta,
                                  "formularios": sorted(forms), "items": items, "rehacer": a.rehacer})
    faltan = set(map(str, res.get("faltan", [])))
    faltanDet = set(map(str, res.get("faltanDetalle", [])))
    pendientes = [it for it in items if it["numOrd"] in faltan]
    soloDet = [it for it in items if it["numOrd"] in faltanDet and it["numOrd"] not in faltan]
    print(f"La hoja ya tiene {len(items) - len(pendientes)}; se bajan {len(pendientes)}" +
          (f" y el detalle de {len(soloDet)} que ya estaban" if soloDet else "") + ".")
    bien, mal = 0, 0
    for i, it in enumerate(pendientes, 1):
        try:
            pdf, cons, det = c.constancia(it["numOrd"])
            detalle = c.detalle(it["numOrd"]) if it["codFor"] in ("0621", "0626") else b""
            enviar(destino, llave, {"accion": "guardar", "ruc": ruc, "item": it, "constancia": cons,
                                    "casillas": det, "pdf": base64.b64encode(pdf).decode(),
                                    "detalle": base64.b64encode(detalle).decode()})
            bien += 1
            print(f"  {i}/{len(pendientes)} formulario {it['codFor']} · periodo {it.get('strPerTri', '')} · ✓" + (" + detalle" if detalle else ""))
        except Exception as e:   # noqa: BLE001
            mal += 1
            msg = re.sub(r"\d{5,}", "…", str(e))[:160]
            print(f"  {i}/{len(pendientes)} formulario {it['codFor']} · periodo {it.get('strPerTri', '')} · ✗ {msg}")
    for i, it in enumerate(soloDet, 1):
        try:
            detalle = c.detalle(it["numOrd"])
            enviar(destino, llave, {"accion": "detalle", "ruc": ruc, "numOrd": it["numOrd"], "detalle": base64.b64encode(detalle).decode()})
            if detalle:
                bien += 1
            print(f"  detalle {i}/{len(soloDet)} formulario {it['codFor']} · periodo {it.get('strPerTri', '')} · " + ("✓" if detalle else "SUNAT no lo tiene"))
        except Exception as e:   # noqa: BLE001
            msg = re.sub(r"\d{5,}", "…", str(e))[:120]
            print(f"  detalle {i}/{len(soloDet)} · ✗ {msg}")
    return bien, mal, len(items)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", default="")
    ap.add_argument("--hasta", default="")
    ap.add_argument("--formularios", default="0621,0601,0626")
    ap.add_argument("--rehacer", action="store_true", help="volver a bajar también las que la hoja ya tiene")
    a = ap.parse_args()
    ruc, usuario, clave = (os.environ.get(k, "") for k in ["SUNAT_RUC", "SUNAT_USUARIO", "SUNAT_CLAVE"])
    destino, llave = os.environ.get("DESTINO", ""), os.environ.get("LLAVE", "")
    if not (ruc and usuario and clave):
        sys.exit("Faltan SUNAT_RUC / SUNAT_USUARIO / SUNAT_CLAVE")
    if not (destino and (llave or destino == "prueba")):
        sys.exit("Falta DESTINO o LLAVE: esta descarga se pide desde la hoja «Declaraciones · Grupo».")
    d0, h0 = periodos_por_defecto()
    desde = re.sub(r"\D", "", a.desde) or d0
    hasta = re.sub(r"\D", "", a.hasta) or h0
    if desde > hasta:
        desde, hasta = hasta, desde
    forms = {f.strip().zfill(4) for f in a.formularios.split(",") if f.strip()}
    print(f"Empresa {ruc[:2]}…{ruc[-3:]} · periodos {desde}–{hasta} · formularios {', '.join(sorted(forms))}")

    t0 = time.time()
    try:
        # Vía DIRECTA (sin navegador): reutiliza la sesión SOL y pide el JSON de la plataforma.
        c = ConsultaDirecta(ruc, usuario, clave)
        bien, mal, total = procesar(c, a, ruc, destino, llave, desde, hasta, forms)
        enviar(destino, llave, {"accion": "fin", "ruc": ruc, "bien": bien, "mal": mal, "total": total})
        print(f"Listo: {bien} constancia(s) nuevas en la hoja" + (f", {mal} con error" if mal else "") + ".")
        print(f"⏱️ {time.time() - t0:.0f} s en total")
        if mal:
            sys.exit(1)
    except SunatLenta as e:
        print(f"SUNAT lenta o en mantenimiento: {e}")
        try:
            enviar(destino, llave, {"accion": "fin", "ruc": ruc, "error": "SUNAT lenta: " + str(e)[:150]})
        except Exception:
            pass
        sys.exit(75)
    except SystemExit:
        raise
    except Exception as e:   # noqa: BLE001 — que la hoja sepa por qué no llegó nada
        msg = re.sub(r"\d{5,}", "…", str(e).splitlines()[0] if str(e) else type(e).__name__)[:150]
        print(f"Error: {msg}")
        try:
            enviar(destino, llave, {"accion": "fin", "ruc": ruc, "error": msg})
        except Exception:
            pass
        sys.exit(1)


if __name__ == "__main__":
    main()
