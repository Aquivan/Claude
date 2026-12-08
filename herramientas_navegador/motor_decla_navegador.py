"""
motor_decla_navegador.py — RESERVA (kit de navegador), proyecto "Declaraciones · Grupo".

Motor del MÉTODO ANTERIOR por navegador para la Consulta de Declaraciones y Pagos
(menú 55.2.1.1.1 de la Plataforma Única). YA NO se usa para descargar (eso es 100 %
directo, sin navegador); se guarda aquí solo como herramienta para INVESTIGAR pantallas
nuevas de SUNAT: lo usa `declaraciones_espiar.py` para observar, con un Chrome real, cómo
la pantalla pide los datos y así poder replicarlo después sin navegador.

No es parte de ninguna descarga automática ni de los workflows de producción. Solo LEE.
"""
import datetime as dt
import json
import re

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36")
PLATAFORMA = "https://e-menu.sunat.gob.pe/cl-ti-itmenu2/MenuInternetPlataforma.htm?pestana=*&agrupacion=*"
OPCION = "55.2.1.1.1"   # Consulta de Declaraciones y Pagos


class SunatLenta(Exception):
    """SUNAT respondió lenta o en mantenimiento (se puede reintentar más tarde)."""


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


class Consulta:
    """Navegación por navegador (Chrome) de la Consulta de Declaraciones y Pagos: entra a SOL,
    abre el formulario y sabe buscar/constancia/detalle. Hoy la descarga de producción es directa
    (sin navegador); esto se conserva solo como herramienta para investigar pantallas nuevas."""

    def __init__(self, pag, ruc, usuario, clave):
        self.pag = pag
        self.json = {}
        pag.context.on("response", self._respuesta)
        try:
            pag.goto(PLATAFORMA, wait_until="networkidle", timeout=90000)
        except Exception as e:
            raise SunatLenta(f"SUNAT SOL no cargó ({str(e)[:80]})")
        pag.wait_for_timeout(1500)
        if pag.locator("#txtRuc").count():
            pag.fill("#txtRuc", ruc)
            pag.fill("#txtUsuario", usuario)
            pag.fill("#txtContrasena", clave)
            pag.click("#btnAceptar")
            pag.wait_for_load_state("networkidle", timeout=90000)
        pag.wait_for_timeout(3000)
        if "MenuInternetPlataforma" not in pag.url:
            raise RuntimeError("No se pudo ingresar a SOL (¿clave o usuario?): " + pag.url.split("?")[0])
        for paso in range(12):
            if re.search(r'"name":"55\.2\.1\.1\.1"', pag.content()):
                break
            if paso == 6:
                try:
                    pag.reload(wait_until="networkidle", timeout=90000)
                except Exception:
                    pass
            pag.wait_for_timeout(5000)
        else:
            raise SunatLenta("El menú de SUNAT SOL no mostró 'Consulta de Declaraciones y Pagos' (55.2.1.1.1).")
        pag.goto(f"{PLATAFORMA}&exe={OPCION}", wait_until="networkidle", timeout=90000)
        self.fr = None
        for _ in range(40):
            self.fr = next((f for f in pag.frames if "consultaDeclaracionInternet" in f.url
                            and f.locator("select#periodo_tributario_1").count()), None)
            if self.fr:
                break
            pag.wait_for_timeout(1000)
        if not self.fr:
            raise SunatLenta("No abrió el formulario de Consulta de Declaraciones y Pagos")
        pag.wait_for_timeout(2000)

    def _respuesta(self, r):
        for clave in ("factoriaConstanciaFormulario", "factoriaDetalleFormulario"):
            if f"/{clave}/" in r.url:
                try:
                    self.json[(clave, r.url.rstrip("/").split("/")[-1])] = r.json()
                except Exception:
                    pass

    def buscar(self, anio, mes_ini, mes_fin):
        fr = self.fr
        # La página carga la lista de años después: sin ella, «Buscar» no hace nada (pasó el 06/11/2026).
        for _ in range(60):
            if fr.evaluate("(a) => [...document.querySelectorAll('select option')].some(o => o.value === 'number:' + a)", anio):
                break
            self.pag.wait_for_timeout(1000)
        else:
            raise SunatLenta("La consulta de SUNAT no cargó la lista de años")
        self.pag.wait_for_timeout(1500)
        for intento in range(2):
            try:
                return self._buscar(anio, mes_ini, mes_fin)
            except SunatLenta:
                raise
            except Exception as e:   # noqa: BLE001
                if intento:
                    msg = fr.evaluate("() => [...document.querySelectorAll('.alert,.modal-body,.text-danger,.help-block')].filter(e => e.offsetParent !== null).map(e => e.innerText).join(' / ')")
                    raise SunatLenta("SUNAT no respondió la búsqueda" + (": " + re.sub(r"\d{5,}", "…", msg)[:150] if msg else ""))
                self.pag.wait_for_timeout(5000)

    def _buscar(self, anio, mes_ini, mes_fin):
        fr = self.fr
        fr.select_option("#numFormulario", ["Todos"])
        fr.evaluate("""([mi, mf, anio]) => {
            const sel = [...document.querySelectorAll('select')];
            const fija = (s, v) => { s.value = v; s.dispatchEvent(new Event('change', {bubbles: true})); };
            for (const [id, m] of [['periodo_tributario_1', mi], ['periodo_tributario_2', mf]]) {
              const e = document.getElementById(id); fija(e, m);
              const y = sel[sel.indexOf(e) + 1]; if (y) fija(y, 'number:' + anio);
            } }""", [mes_ini, mes_fin, anio])
        with self.pag.expect_response(lambda r: "/factoriaConsulta/" in r.url, timeout=60000) as info:
            fr.evaluate("() => { const b = [...document.querySelectorAll('button')].find(b => /Buscar/.test(b.innerText) && b.offsetParent !== null); b.click(); }")
        r = info.value
        if r.status >= 500:
            raise SunatLenta(f"SUNAT respondió HTTP {r.status} a la consulta")
        datos = r.json() if r.status == 200 else []
        self.pag.wait_for_timeout(2500)
        return datos if isinstance(datos, list) else []

    def detalle(self, num):
        """PDF oficial «Detalle de la declaración» (todas las casillas). SUNAT lo da para el 621 y el 626
        presentados por Declara Fácil / formulario virtual; si no lo tiene, devuelve b'' (no es error)."""
        fr, pag = self.fr, self.pag
        abierto = fr.evaluate("""(num) => {
            if (!window.angular) return '';
            const links = [...document.querySelectorAll("a[ng-click^='mostrarConstancia']")];
            let s = null, c = null;
            for (const a of links) { const x = angular.element(a).scope(); if (x && x.constancia && String(x.constancia.numOrd) === num) { s = x; c = x.constancia; break; } }
            if (!s && links[0]) {
              s = angular.element(links[0]).scope();
              for (let y = s; y && !c; y = y.$parent) for (const k of Object.keys(y)) {
                const v = y[k]; if (Array.isArray(v) && v.length && v[0] && v[0].numOrd !== undefined) { c = v.find(z => String(z.numOrd) === num) || null; if (c) break; }
              }
            }
            if (!s || !c || !s.mostrarDetalle) return '';
            s.$apply(() => s.mostrarDetalle(c));
            return 'ok';
        }""", num)
        if not abierto:
            return b""
        boton = fr.locator("[ng-click='guardarDeclaracion()']:visible").first
        try:
            boton.wait_for(timeout=30000)
        except Exception:
            return b""
        pag.wait_for_timeout(3000)   # que termine de cargar las casillas (ecmCasillas)
        pdf = b""
        try:
            with pag.expect_download(timeout=60000) as d:
                boton.click(timeout=15000)
            pdf = open(d.value.path(), "rb").read()
        except Exception:
            pdf = b""
        try:
            fr.evaluate("() => { document.querySelectorAll(\"[ng-click='closeModal()']\").forEach(b => { if (b.offsetParent !== null) b.click(); }); }")
        except Exception:
            pass
        pag.wait_for_timeout(1200)
        return pdf if pdf.startswith(b"%PDF") else b""

    def constancia(self, num):
        """Abre la constancia de un N° de orden (en la tabla, o por la página si no está a la vista) y baja su PDF."""
        fr, pag = self.fr, self.pag
        for k in list(self.json):
            if k[1] == num:
                self.json.pop(k)
        hecho = fr.evaluate("""(num) => {
            const links = [...document.querySelectorAll("a[ng-click^='mostrarConstancia']")];
            for (const a of links) {
              const s = window.angular && angular.element(a).scope();
              if (s && s.constancia && String(s.constancia.numOrd) === num) { a.click(); return 'fila'; }
            }
            // No está en la página visible de la tabla: se abre con la misma función de la página.
            const a = links[0]; if (!a || !window.angular) return '';
            const s = angular.element(a).scope();
            let lista = null;
            for (let x = s; x && !lista; x = x.$parent) {
              for (const k of Object.keys(x)) {
                const v = x[k];
                if (Array.isArray(v) && v.length && v[0] && v[0].numOrd !== undefined && v.some(c => String(c.numOrd) === num)) { lista = v; break; }
              }
            }
            const c = lista && lista.find(c => String(c.numOrd) === num);
            if (!c) return '';
            s.$apply(() => s.mostrarConstancia(c));
            return 'pagina';
        }""", num)
        if not hecho:
            raise RuntimeError("no se encontró la fila en la tabla")
        for _ in range(60):
            if ("factoriaConstanciaFormulario", num) in self.json and ("factoriaDetalleFormulario", num) in self.json:
                break
            pag.wait_for_timeout(500)
        pag.wait_for_timeout(1500)
        with pag.expect_download(timeout=90000) as d:
            fr.locator("[ng-click='exportarConstancia()']:visible").first.click(timeout=15000)
        ruta = d.value.path()
        pdf = open(ruta, "rb").read()
        try:
            fr.evaluate("() => { const b = [...document.querySelectorAll(\"[ng-click='closeModal()']\")].find(e => e.offsetParent !== null); if (b) b.click(); }")
        except Exception:
            pass
        pag.wait_for_timeout(1200)
        if not pdf.startswith(b"%PDF"):
            raise RuntimeError("SUNAT no devolvió un PDF")
        return (pdf, self.json.get(("factoriaConstanciaFormulario", num)) or {},
                self.json.get(("factoriaDetalleFormulario", num)) or {})
