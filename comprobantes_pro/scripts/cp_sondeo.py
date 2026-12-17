"""⚡ Kontaflux — sondeo (solo para probar qué ofrece SUNAT). Imprime SOLO cantidades, nombres de campos y tiempos:
nunca RUC, series, números, nombres ni montos (el registro de GitHub es público)."""
import collections
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(__file__))
import cp_sunat as S  # noqa: E402

e = os.environ
ruc = e["SUNAT_RUC"]
sun = S.Sunat(ruc, e["SUNAT_USUARIO"], e["SUNAT_CLAVE"], e["SIRE_CLIENT_ID"], e["SIRE_CLIENT_SECRET"])
periodo = e.get("PERIODO") or "202611"

if e.get("MODO") == "ajustes":   # 🔧 ¿qué descargas de AJUSTES del RCE entrega la API? Solo códigos, cantidades y textos sin números
    import re as _re
    M = lambda x: _re.sub(r"[0-9]{8,}", "#", str(x))[:220]
    # 1) los pedidos (tickets) que ya existen para el mes, también los hechos a mano en SUNAT Operaciones en Línea: qué procesos son
    try:
        d = sun._sjson(f"{S.SIRE}/rvierce/gestionprocesosmasivos/web/masivo/consultaestadotickets",
                       {"perIni": periodo, "perFin": periodo, "page": 1, "perPage": 50})
        vistos = collections.Counter()
        for r in d.get("registros") or []:
            det = r.get("detalleTicket") or {}
            arch = r.get("archivoReporte") or det.get("archivoReporte") or []
            vistos[(str(r.get("codProceso")), M(r.get("desProceso") or ""), M(r.get("desEstadoProceso") or ""),
                    ",".join(sorted({M(_re.sub(r"\d", "9", a.get("nomArchivoReporte") or ""))[:60] for a in arch})))] += 1
        print(f"tickets del {periodo}: {len(d.get('registros') or [])}")
        import cp_modelo as Mo0
        for r in d.get("registros") or []:   # los archivos de ajustes / consolidado que ya existen (pedidos a mano): forma y cantidades
            if str(r.get("codProceso")) not in ("67", "69"):
                continue
            det = r.get("detalleTicket") or {}
            for a in r.get("archivoReporte") or det.get("archivoReporte") or []:
                try:
                    b = sun._bajar({"nombre": a["nomArchivoReporte"], "tipo": a.get("codTipoAchivoReporte") or a.get("codTipoArchivoReporte"),
                                    "per": r.get("perTributario") or periodo, "proc": r.get("codProceso"), "ticket": r.get("numTicket")}, "compra")
                    fl = S.filas_de([b])
                    cab = list(fl[0].keys()) if fl else []
                    est = collections.Counter((Mo0.de_sire(f, periodo, "compra").get("est_sire") or "(vacío)") for f in fl)
                    pers = collections.Counter(next((v for k, v in f.items() if k.strip().lower() == "periodo"), "?") for f in fl)
                    print(f"  ya existe proceso {r.get('codProceso')}: {len(b)} bytes · filas {len(fl)} · columnas {len(cab)} · Est.Comp {dict(est)} · periodos {dict(pers)}")
                except Exception as x:  # noqa: BLE001
                    print(f"  ya existe proceso {r.get('codProceso')}: no se pudo bajar: {M(x)}")
        for k, v in vistos.most_common():
            print(f"  proceso {k[0]} · {k[1]} · {k[2]} · archivos: {k[3]} · x{v}")
    except Exception as x:  # noqa: BLE001
        print("tickets: error", M(x))
    # 1b) FORMA de los archivos de ajustes (67) y consolidado (69): por columna, tipo de dato y (solo si son códigos cortos) sus valores
    def forma(cod):
        import io, zipfile
        tk = sun._ticket(sun._sjson(f"{S.SIRE}/rce/ajustesposteriores/web/ajustesposteriores/{periodo}/solicitardescarga",
                                    {"codTipoArchivo": "0", "codMoneda": "PEN", "codProceso": cod, "codOrigen": "2", "lisPeriodos": periodo}))
        for a in sun._esperar(tk, periodo):
            c = sun._bajar(a, "compra")
            txts = []
            if c[:2] == b"PK":
                with zipfile.ZipFile(io.BytesIO(c)) as z:
                    txts = [(_re.sub(r"\d", "9", n), z.read(n).decode("utf-8", "replace")) for n in z.namelist() if not n.endswith("/")]
            else:
                txts = [("(txt)", c.decode("utf-8", "replace"))]
            for nom, t in txts:
                lin = [l for l in t.replace("\r", "").split("\n") if l.strip()]
                sep = "|" if sum(l.count("|") for l in lin[:5]) >= sum(l.count(",") for l in lin[:5]) else ","
                filas = [l.split(sep) for l in lin]
                ncol = collections.Counter(len(f) for f in filas)
                print(f"proceso {cod} · archivo {nom[:40]} · separador '{sep}' · líneas {len(lin)} · columnas por línea {dict(ncol)}")
                for j in range(max(ncol) if ncol else 0):
                    vals = [f[j].strip() if j < len(f) else "" for f in filas]
                    def clase(v):
                        if not v: return "vacío"
                        if _re.fullmatch(r"-?[\d,]*\.\d+|-?\d+", v): return "número"
                        if _re.fullmatch(r"\d{2}/\d{2}/\d{4}|\d{4}-\d{2}-\d{2}", v): return "fecha"
                        return "texto"
                    cl = collections.Counter(clase(v) for v in vals)
                    dist = set(vals)
                    cod_ok = len(dist) <= 6 and all(len(v) <= 12 and " " not in v and "&" not in v for v in dist)
                    muestra = {M(_re.sub(r"\d", "9", v)) or "(vacío)": n for v, n in collections.Counter(vals).items()} if cod_ok else ""
                    print(f"  col {j + 1}: {dict(cl)} · distintos {len(dist)} {muestra}")
    for cod in ("67", "69"):
        try:
            forma(cod)
        except Exception as x:  # noqa: BLE001
            print(f"proceso {cod} forma: {M(x)}")
    if e.get("SOLO_FORMA", "1") == "1":
        sys.exit(0)
    # 2) el mismo servicio que usa el robot, con otros códigos de proceso
    base = None
    for cod in (e.get("MESES") if " " in (e.get("MESES") or "") else "70 00 01 02 03 71 72").split():
        t0 = time.time()
        try:
            tk = sun._ticket(sun._sjson(f"{S.SIRE}/rce/ajustesposteriores/web/ajustesposteriores/{periodo}/solicitardescarga",
                                        {"codTipoArchivo": "0", "codMoneda": "PEN", "codProceso": cod, "codOrigen": "2", "lisPeriodos": periodo}))
            arch = sun._esperar(tk, periodo)
            filas = S.filas_de([sun._bajar(a, "compra") for a in arch])
            import cp_modelo as Mo
            regs = {}
            for f in filas:
                r = Mo.de_sire(f, periodo, "compra")
                regs[r["clave"]] = (round(r["base"], 2), round(r["igv"], 2), round(r["nograv"], 2), round(r["total"], 2), r.get("est_sire"))
            nombres = sorted({M(_re.sub(r"\d", "9", a["nombre"]))[:60] for a in arch})
            cab = list(filas[0].keys()) if filas else []
            extra = ""
            if base is None:
                base = regs
            else:
                solo = len(set(regs) - set(base)); falta = len(set(base) - set(regs))
                dif = sum(1 for k in set(regs) & set(base) if regs[k][:4] != base[k][:4])
                extra = f" · vs proceso 70: solo aquí {solo}, faltan {falta}, con otro importe {dif}"
            est = collections.Counter(v[4] or "(vacío)" for v in regs.values())
            print(f"proceso {cod}: OK · archivos {len(arch)} {nombres} · filas {len(filas)} · columnas {len(cab)} · Est.Comp {dict(est)}{extra} · {time.time() - t0:.0f}s")
        except Exception as x:  # noqa: BLE001
            print(f"proceso {cod}: {M(x)} · {time.time() - t0:.0f}s")
    sys.exit(0)

if e.get("MODO") == "versiones":   # registro aceptado vs propuesta de un mes: estado, archivos y cantidad de filas (sin datos)
    import re as _re
    for lib in ("compra", "venta"):
        for nom, ofi in (("registro", True), ("propuesta", False)):
            t0 = time.time()
            try:
                tk = sun._pedir(periodo, lib, ofi)
                arch = sun._esperar(tk, periodo)
                info = []
                for a in arch:
                    try:
                        b = sun._bajar(a, lib)
                        info.append(f"{len(b)} bytes")
                    except Exception as x:  # noqa: BLE001
                        info.append(_re.sub(r"[0-9]{8,}", "#", str(x))[:120])
                filas = 0
                try:
                    filas = len(S.filas_de([sun._bajar(a, lib) for a in arch], S.CAB_VENTAS if lib == "venta" else None))
                except Exception:  # noqa: BLE001
                    pass
                print(f"{lib} {periodo} {nom}: archivos {len(arch)} · {info} · filas {filas} · {time.time() - t0:.0f}s")
            except Exception as x:  # noqa: BLE001
                print(f"{lib} {periodo} {nom}: {_re.sub(r'[0-9]{8,}', '#', str(x))[:200]} · {time.time() - t0:.0f}s")
        print(f"{lib} {periodo} presentado: {sun._presentado(periodo, lib)}")
    sys.exit(0)

if e.get("MODO") == "vacios":   # ¿qué dice SUNAT en un mes que da «error 500»? Estado del periodo y respuesta cruda (sin números)
    import re as _re
    for lib in ("compra", "venta"):
        est = "(el periodo no está en la lista)"
        try:
            for ej in sun._sjson(f"{S.SIRE}/rvierce/padron/web/omisos/{S.LIBRO[lib]}/periodos") or []:
                for p in ej.get("lisPeriodos") or []:
                    if p.get("perTributario") == periodo:
                        est = str(p.get("desEstado") or "") + " · " + str({k: v for k, v in p.items() if k not in ("perTributario",)})[:200]
        except Exception as x:  # noqa: BLE001
            est = "error " + type(x).__name__
        print(f"{lib} {periodo} · estado en SUNAT: {_re.sub(r'[0-9]{8,}', '#', est)}")
        if lib == "venta":
            urls = [("propuesta", f"{S.SIRE}/rvie/propuesta/web/propuesta/{periodo}/exportapropuesta", {"codTipoArchivo": "0"})]
        else:
            urls = [("propuesta", f"{S.SIRE}/rce/propuesta/web/propuesta/{periodo}/exportacioncomprobantepropuesta", {"codTipoArchivo": "0", "codOrigenEnvio": "2"})]
        for nom, url, par in urls:
            try:
                r = sun.s.get(url, params=par, timeout=90, headers={"Content-Type": "application/json", "Accept": "application/json", "Authorization": "Bearer " + sun.tk_sire()})
                print(f"   pedir {nom}: HTTP {r.status_code} · {_re.sub(r'[0-9]{8,}', '#', r.text[:300])}")
                tk = (r.json() or {}).get("numTicket") if r.status_code == 200 else None
            except Exception as x:  # noqa: BLE001
                print(f"   pedir {nom}: {type(x).__name__}"); tk = None
            t0 = time.time()
            while tk and time.time() - t0 < 300:   # seguir el pedido: estado del ticket y archivo
                q = sun.s.get(f"{S.SIRE}/rvierce/gestionprocesosmasivos/web/masivo/consultaestadotickets", timeout=90,
                              params={"perIni": periodo, "perFin": periodo, "page": 1, "perPage": 50, "numTicket": tk},
                              headers={"Accept": "application/json", "Authorization": "Bearer " + sun.tk_sire()})
                if q.status_code != 200:
                    print(f"   estado del pedido: HTTP {q.status_code} · {_re.sub(r'[0-9]{8,}', '#', q.text[:300])}"); break
                reg = next((x for x in (q.json() or {}).get("registros") or [] if x.get("numTicket") == tk or (x.get("detalleTicket") or {}).get("numTicket") == tk), None)
                if not reg:
                    time.sleep(5); continue
                det = reg.get("detalleTicket") or {}
                txt = (str(det.get("desEstadoEnvio") or "") + " / " + str(reg.get("desEstadoProceso") or ""))
                arch = reg.get("archivoReporte") or det.get("archivoReporte") or []
                if "terminado" not in txt.lower() and "error" not in txt.lower():
                    time.sleep(5); continue
                print(f"   estado del pedido: {txt} · archivos: {len(arch)} · {_re.sub(r'[0-9]{8,}', '#', str({k: v for k, v in det.items() if k not in ('archivoReporte',)}))[:300]}")
                for a in arch:
                    b2 = sun.s.get(f"{S.SIRE}/rvierce/gestionprocesosmasivos/web/masivo/archivoreporte", timeout=90, params={
                        "nomArchivoReporte": a["nomArchivoReporte"], "codTipoArchivoReporte": a.get("codTipoAchivoReporte") or a.get("codTipoArchivoReporte"),
                        "codLibro": S.LIBRO[lib], "perTributario": reg.get("perTributario") or periodo, "codProceso": reg.get("codProceso"), "numTicket": reg.get("numTicket") or tk},
                        headers={"Accept": "*/*", "Authorization": "Bearer " + sun.tk_sire()})
                    print(f"   bajar archivo: HTTP {b2.status_code} · {len(b2.content)} bytes" + ("" if b2.status_code == 200 else " · " + _re.sub(r'[0-9]{8,}', '#', b2.text[:300])))
                break
    sys.exit(0)

if e.get("MODO") == "permisos":   # ¿por qué controlcpe dice «no autorizado»? Solo códigos y sí/no (nada de datos)
    import base64 as _b64
    import hashlib as _h
    import json as _js
    import re as _re
    print("huella de la credencial de API (para ver si dos empresas usan la MISMA):", _h.sha256(e["SIRE_CLIENT_ID"].encode()).hexdigest()[:8])

    def _claims(tk):
        try:
            p = tk.split(".")[1]
            return _js.loads(_b64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))
        except Exception:  # noqa: BLE001
            return {}
    muestra = []
    for lib in ("compra", "venta"):
        try:
            fl, _md = sun.sire(periodo, lib)
        except Exception as x:  # noqa: BLE001
            print(lib, "SIRE:", type(x).__name__); fl = []
        for f in fl:
            tp = ("0" + S.col(f, r"^tipo cp").lstrip("0"))[-2:]
            if tp == "01":
                em = S.col(f, r"^nro doc identidad") if lib == "compra" else ruc
                muestra.append((lib, em, S.col(f, r"^serie"), S.col(f, r"^nro cp o doc|^nro cp|^nro cp inicial")))
                break
    print("comprobantes de prueba:", [m[0] for m in muestra])
    alcances = [("actual (consultaxml)", S.CPE + "/consultaxml"), ("controlcpe", S.CPE), ("api-cpe", "https://api-cpe.sunat.gob.pe"),
                ("comprobantes", S.CPE + "/comprobantes"), ("sire", "https://api-sire.sunat.gob.pe")]
    for nombre, scope in alcances:
        sun._tk.pop("prueba", None)
        try:
            tk = sun._token("prueba", scope)
        except Exception as x:  # noqa: BLE001
            print(f"[{nombre}] permiso: NO ({_re.sub(r'[0-9]{8,}', '#', str(x))[:90]})"); continue
        cl = _claims(tk)
        txt = _js.dumps(cl)
        ud = cl.get("userdata")
        if isinstance(ud, str):
            try:
                ud = _js.loads(ud)
            except ValueError:
                pass
        if isinstance(ud, dict):   # solo nombres de campos y forma del valor (dígitos→#, letras→X), nunca el dato
            print("    userdata:", {k: _re.sub(r"[A-Za-z]", "X", _re.sub(r"[0-9]", "#", str(v)))[:24] if k not in ("nroRegistro", "orden", "tipOrigen", "isCloned", "tipUsuario", "id", "nombreCompleto", "login", "ruc", "usuarioSOL", "correo", "ticketSession", "map") else
                                      (str(v)[:6] if k in ("tipOrigen", "isCloned", "tipUsuario", "orden") else _re.sub(r"[A-Za-z]", "X", _re.sub(r"[0-9]", "#", str(v)))[:24]) for k, v in ud.items()})
        if nombre != "actual (consultaxml)":
            continue
        print(f"[{nombre}] permiso: sí · campos del permiso: {sorted(cl.keys())[:14]} · ¿lleva el RUC de la empresa?: {'sí' if ruc in txt else 'no'}"
              + f" · ¿lleva el ID de la credencial?: {'sí' if e['SIRE_CLIENT_ID'] in txt else 'no'}")
        for lib, em, se, nu in muestra:
            for que, url in (("XML", f"{S.CPE}/consultaxml/{em}-01-{se}-{nu}"), ("JSON", f"{S.CPE}/comprobantes/factura/{em}-{se}-{nu}")):
                try:
                    r = sun.s.get(url, timeout=40, headers={"Authorization": "Bearer " + tk})
                    print(f"    {lib} {que}: HTTP {r.status_code}" + (f" · {_re.sub(r'[0-9]{4,}', '#', r.text[:120])}" if r.status_code != 200 else ""))
                except Exception as x:  # noqa: BLE001
                    print(f"    {lib} {que}: {type(x).__name__}")
    sys.exit(0)

if e.get("MODO") == "tipos":   # recorre meses: cuántos de cada tipo, liquidaciones (04) y la columna Detracción
    import collections as C
    tot = C.Counter(); det = C.Counter(); est = C.Counter()
    a, m = int(periodo[:4]), int(periodo[4:])
    for _ in range(int(e.get("MESES") or 6)):
        per = f"{a}{m:02d}"
        try:
            fl, _md = sun.sire(per, "compra")
        except Exception as x:
            print(per, "error", str(x)[:80]); fl = []
        c = C.Counter(S.col(f, r"^tipo cp") for f in fl)
        tot.update(c)
        for f in fl:
            det[S.col(f, r"^detrac") or "(vacío)"] += 1
            est[S.col(f, r"^est\. comp") or "(vacío)"] += 1
            if S.col(f, r"^tipo cp") in ("04", "4"):
                x = sun.xml(S.col(f, r"^nro doc identidad"), "04", S.col(f, r"^serie"), S.col(f, r"^nro cp o doc|^nro cp"))
                j = sun.datos(S.col(f, r"^nro doc identidad"), "04", S.col(f, r"^serie"), S.col(f, r"^nro cp o doc|^nro cp"))
                print(f"  {per} liquidación: XML {'sí' if x else 'no'} · JSON {'sí ' + sun.palabra_ok.get('04','') if j else 'no'}")
        print(per, dict(c))
        m -= 1
        if m == 0: a, m = a - 1, 12
    print("TOTAL por tipo:", dict(tot)); print("Columna Detracción (valores):", dict(det)); print("Est. Comp.:", dict(est))
    for nombre, grant, ruta in (("validez-sol", "password", "clientessol"),):
        try:
            sun._tk.pop("validez", None)
            t = sun._token("v2", "https://api.sunat.gob.pe/v1/contribuyente/contribuyentes", grant=grant, ruta=ruta)
            print("Validez por", nombre, ": token OK")
        except Exception as x:
            print("Validez por", nombre, ":", str(x)[:100])
    sys.exit(0)

if e.get("MODO") == "validez":   # respuesta cruda de la Consulta Integrada (solo código, campos y mensaje sin números)
    import re as _re
    fl, _md = sun.sire(periodo, "compra")
    fl = [f for f in fl if ("0" + S.col(f, r"^tipo cp").lstrip("0"))[-2:] == "01"][:3]
    for f in fl:
        fe = S.col(f, r"^fecha de emisi")
        if "-" in fe[:5]:
            a = fe[:10].split("-"); fe = f"{a[2]}/{a[1]}/{a[0]}"
        for variante in ("con monto", "sin monto"):
            cuerpo = {"numRuc": S.col(f, r"^nro doc identidad"), "codComp": "01", "numeroSerie": S.col(f, r"^serie"),
                      "numero": str(int(S.col(f, r"^nro cp o doc|^nro cp"))), "fechaEmision": fe}
            if variante == "con monto":
                cuerpo["monto"] = f"{float(S.col(f, r'^total cp') or 0):.2f}"
            for nombre, url in (("ruc empresa", S.VALIDEZ.format(ruc=ruc)),):
                try:
                    r = sun.s.post(url, json=cuerpo, timeout=40, headers={"Authorization": "Bearer " + sun.tk_validez()})
                    txt = _re.sub(r"[0-9]{4,}", "#", r.text[:300])
                    print(f"{variante} · {nombre}: HTTP {r.status_code} · {txt}")
                except Exception as x:
                    print(f"{variante} · {nombre}: {type(x).__name__}")
    sys.exit(0)

if e.get("MODO") == "ventasreg":   # FORMA del archivo crudo del registro de VENTAS presentado (sin datos reales)
    import re as _re
    import zipfile as _zip
    import io as _io

    def _forma(linea):   # dígitos→# , letras→X ; conserva separadores | / - . : y espacios (nada real)
        s = _re.sub(r"[0-9]", "#", linea)
        return _re.sub(r"[^\W\d_]", "X", s, flags=_re.UNICODE)

    def _mostrar(crudo, etiqueta):
        print(f"\n== {etiqueta}: {len(crudo)} archivo(s) ==")
        for i, cont in enumerate(crudo):
            textos = []
            if cont[:2] == b"PK":
                with _zip.ZipFile(_io.BytesIO(cont)) as z:
                    nombres = [n for n in z.namelist() if not n.endswith("/")]
                    print(f"  archivo {i}: ZIP con {len(nombres)} adentro ({', '.join(_re.sub(r'[0-9]', '#', n) for n in nombres)})")
                    textos = [z.read(n) for n in nombres]
            else:
                print(f"  archivo {i}: TXT suelto ({len(cont)} bytes)")
                textos = [cont]
            for t in textos:
                lin = [l for l in t.decode("utf-8", "replace").replace("\r", "").split("\n") if l.strip()]
                print(f"    líneas: {len(lin)}")
                if lin:
                    print(f"    campos en la 1ª línea: {len(lin[0].split('|'))}")
                for k, l in enumerate(lin[:3]):
                    campos = l.split("|")
                    print(f"    línea {k} (forma): {_forma(l)[:400]}")
                    if k == 0:
                        print("      por campo: " + " · ".join(f"{j}:{_forma(c)[:16]}" for j, c in enumerate(campos)))

    pres = sun._presentado(periodo, "venta")
    print(f"ventas {periodo}: ¿presentado?: {pres}")
    try:
        _mostrar(sun._reporte(periodo, "venta", True), "REGISTRO presentado (oficial)")
    except Exception as x:
        print("  registro oficial:", type(x).__name__, str(x)[:120])
    try:
        crudo_p = sun._reporte(periodo, "venta", False)
        _mostrar(crudo_p, "PROPUESTA (para comparar)")
        # títulos de la propuesta (nombres de columnas; no son datos) para alinear posiciones
        for cont in crudo_p:
            t = cont
            if cont[:2] == b"PK":
                with _zip.ZipFile(_io.BytesIO(cont)) as z:
                    t = z.read([n for n in z.namelist() if not n.endswith("/")][0])
            cab = t.decode("utf-8", "replace").replace("\r", "").split("\n")[0]
            print("  TÍTULOS propuesta:", cab[:600])
            break
    except Exception as x:
        print("  propuesta:", type(x).__name__, str(x)[:120])
    sys.exit(0)

if e.get("MODO") == "ventas":   # columnas y cantidades del registro de VENTAS (nada de datos)
    import collections as C
    fl, md = sun.sire(periodo, "venta")
    print(f"SIRE ventas {periodo}: {len(fl)} filas · modo {md}")
    if fl:
        print("Columnas:", " | ".join(fl[0].keys()))
    print("Por tipo:", dict(C.Counter(S.col(f, r"^tipo cp") for f in fl)))
    print("Doc. cliente (largo):", dict(C.Counter(len(S.col(f, r"^nro doc identidad")) for f in fl)))
    vacias = {k: sum(1 for f in fl if str(f.get(k) or "").strip() not in ("", "0", "0.00")) for k in (fl[0].keys() if fl else [])}
    print("Columnas con datos:", {k: v for k, v in vacias.items() if v})
    sys.exit(0)

t0 = time.time()
filas, modo = sun.sire(periodo, "compra")
print(f"SIRE compras {periodo}: {len(filas)} filas · modo {modo} · {time.time()-t0:.1f}s")
if filas:
    print("Columnas del TXT:", " | ".join(filas[0].keys()))
tipos = collections.Counter(S.col(f, r"^tipo cp") for f in filas)
print("Por tipo:", dict(tipos))

docs = []
for f in filas:
    t = ("0" + S.col(f, r"^tipo cp").lstrip("0"))[-2:]
    docs.append((S.col(f, r"^nro doc identidad"), t, S.col(f, r"^serie"), S.col(f, r"^nro cp o doc|^nro cp"),
                 S.col(f, r"fecha de emisi"), S.col(f, r"^total cp")))

# 1) liquidaciones de compra (04) y boletas: ¿existen XML / JSON?
for tipo in ["04", "03", "07", "08"]:
    muestra = [d for d in docs if d[1] == tipo][:2]
    for d in muestra:
        x = sun.xml(d[0], d[1], d[2], d[3])
        j = sun.datos(d[0], d[1], d[2], d[3])
        print(f"tipo {tipo}: XML {'sí' if x else 'no'} · JSON {'sí (' + sun.palabra_ok.get(tipo, '') + ')' if j else 'no'}")

# 2) campos del JSON de una factura (solo nombres)
fac = [d for d in docs if d[1] == "01"]
claves, claves_item, claves_rel = set(), set(), set()
for d in fac[:5]:
    j = sun.datos(d[0], d[1], d[2], d[3]) or {}
    claves |= set(j.keys())
    for it in j.get("detalleComprobanteBean") or []:
        claves_item |= set(it.keys())
    for r in j.get("documentoRelacionadoBean") or []:
        claves_rel |= set(r.keys())
print("Campos JSON:", sorted(claves))
print("Campos de cada ítem:", sorted(claves_item))
print("Campos documento relacionado:", sorted(claves_rel))
# ¿Qué campos traen algo que suene a detracción / pago / cuotas? (solo el nombre y si viene lleno)
for d in fac[:30]:
    j = sun.datos(d[0], d[1], d[2], d[3]) or {}
    llenos = [k for k, v in j.items() if any(p in k.lower() for p in ("detrac", "pago", "cuota", "credito", "spot", "porcent", "medio"))
              and v not in (None, "", "-", [], {})]
    if llenos:
        print("  campos con datos (detracción/pago):", sorted(llenos))
        break

# 3) velocidad: XML + JSON de hasta 120 facturas, con 8, 16 y 24 a la vez
lote = fac[:120]
for par in (8, 16, 24):
    sub = lote[: max(1, len(lote) // 3)] if par != 24 else lote[2 * len(lote) // 3:]
    if par == 16:
        sub = lote[len(lote) // 3: 2 * len(lote) // 3]
    t1, err = time.time(), 0

    def uno(d):
        try:
            return bool(sun.xml(d[0], d[1], d[2], d[3])), bool(sun.datos(d[0], d[1], d[2], d[3]))
        except Exception:
            return None

    with ThreadPoolExecutor(par) as ex:
        res = list(ex.map(uno, sub))
    dt = time.time() - t1
    ok = sum(1 for r in res if r and r[0] and r[1])
    print(f"velocidad {par} a la vez: {len(sub)} comprobantes en {dt:.1f}s ({dt/max(1,len(sub)):.2f}s c/u) · completos {ok} · sin respuesta {sum(1 for r in res if r is None)}")

# 4) validez (Consulta Integrada) con las credenciales del SIRE
try:
    sun.tk_validez()
    print("Validez: token OK con las credenciales del SIRE")
    est = collections.Counter()
    for d in fac[:10]:
        f = d[4]
        if "-" in f[:5] or len(f.split("/")) != 3:
            a = f[:10].split("-")
            f = f"{a[2]}/{a[1]}/{a[0]}" if len(a) == 3 else f
        r = sun.validar(d[0], d[1], d[2], d[3], f, d[5])
        est[str((r or {}).get("estadoCp", (r or {}).get("error", "sin respuesta")))[:40]] += 1
    print("Validez estados:", dict(est))
except Exception as x:
    print("Validez: no funcionó con las credenciales del SIRE →", str(x)[:120])

# 5) SSCO
try:
    lista = S.ssco()
    prov = {d[0] for d in docs}
    print(f"SSCO: {len(lista)} en el padrón · proveedores del mes en la lista: {len(prov & set(lista))}")
except Exception as x:
    print("SSCO: error", str(x)[:120])
print(f"Total {time.time()-t0:.0f}s")
