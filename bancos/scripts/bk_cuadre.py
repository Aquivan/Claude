"""
🏦 Bancos · Grupo — de filas crudas a movimientos ordenados, y la comprobación de contador.

  • Fechas completas (si el banco no pone el año, se toma del periodo; un 28/12 en un estado de enero es del año anterior).
  • Cargo / abono: por su columna; si el banco usa una sola columna «Importe», el signo decide.
  • Con el saldo fila por fila se corrige un cargo leído como abono (o al revés) y se ubica la primera fila que no cuadra.
  • Cuadre: saldo anterior + abonos − cargos = saldo final (con y sin la columna ITF, si el banco la trae aparte),
    y los totales de cargos y abonos que escribe el banco.
Resultado: ✅ cuadra · ⚠️ diferencia (cuánto y en qué página) · ❓ sin saldo para comprobar.
"""
import re

from bk_bancos import tipo_de, ruc_en, plano

TOL = 0.011


def _r(v):
    return None if v is None else round(v + 0.0, 2)


def _anio_base(desde, hasta):
    for f in (hasta, desde):
        if f:
            return int(f[:4]), int(f[5:7])
    return None, None


def _fecha_iso(p, anio, mes_fin):
    if not p:
        return ""
    d, m, a = p
    if not m:          # solo el día (BanBif): el mes es el del periodo
        if mes_fin is None:
            return ""
        m = mes_fin
    if a is None:
        if anio is None:
            return ""
        a = anio - 1 if (mes_fin is not None and m > mes_fin + 1) else anio
    return "%04d-%02d-%02d" % (a, m, d)


RX_OPER = re.compile(r"(?<![\d])(\d{5,12})(?![\d])")


def ordenar(crudo, desde="", hasta=""):
    """Filas del motor → movimientos [{fecha, fvalor, descripcion, operacion, cargo, abono, saldo, itf, tipo, ruc, pagina, avisos}]."""
    anio, mes_fin = _anio_base(desde, hasta)
    if anio is None:   # sin periodo en la cabecera: el año que más traen las fechas completas
        anios = [f["fecha_p"][2] for f in crudo["filas"] if f["fecha_p"] and f["fecha_p"][2]]
        if anios:
            anio = max(set(anios), key=anios.count)
            meses = [f["fecha_p"][1] for f in crudo["filas"] if f["fecha_p"]]
            mes_fin = max(meses) if meses else None
    out = []
    for f in crudo["filas"]:
        cargo, abono = f["cargo"], f["abono"]
        avisos = list(f["avisos"])
        if f["monto"] is not None and cargo is None and abono is None:
            if f["monto"] < 0:
                cargo = -f["monto"]
            else:
                abono = f["monto"]
        cargo = abs(cargo) if cargo is not None else 0.0
        abono = abs(abono) if abono is not None else 0.0
        desc = " ".join(x for x in f["desc"] if x).strip()
        oper = " ".join(f["oper"]).strip()
        if not oper:
            m = RX_OPER.search(desc)
            oper = m.group(1) if m and not re.search(r"(?:10|15|17|20)\d{9}", m.group(1)) else ""
        if not cargo and not abono:
            avisos.append("sin monto")
        out.append({
            "fecha": _fecha_iso(f["fecha_p"], anio, mes_fin), "fvalor": _fecha_iso(f.get("fvalor_p"), anio, mes_fin),
            "descripcion": re.sub(r"\s+", " ", desc)[:300], "operacion": oper[:40],
            "cargo": _r(cargo), "abono": _r(abono), "saldo": _r(f["saldo"]), "itf": _r(abs(f["itf"])) if f["itf"] is not None else None,
            "tipo": tipo_de(desc), "ruc": ruc_en(desc), "pagina": f["pagina"], "avisos": avisos,
        })
    # filas vacías (sin monto y sin texto): ruido del OCR
    return [m for m in out if m["cargo"] or m["abono"] or m["descripcion"]]


def cuadrar(movs, res):
    """Corrige signos con el saldo y comprueba. → dict con estado, saldos, totales, diferencia, pagina_error, avisos."""
    avisos = []
    si = res.get("si")
    sf = res.get("sf")
    con_saldo = [m for m in movs if m["saldo"] is not None]
    hay_saldo_fila = len(con_saldo) >= max(1, len(movs) // 2)

    # 1) saldo fila por fila: corrige cargo↔abono y deduce el saldo anterior si el banco no lo escribe
    previo = si
    if previo is None and movs and movs[0]["saldo"] is not None:
        m0 = movs[0]
        previo = round(m0["saldo"] - (m0["abono"] - m0["cargo"]) + (m0["itf"] or 0) * 0, 2)
        si_deducido = True
    else:
        si_deducido = False
    corregidas, fallas, pagina_error = 0, 0, None
    pend, pend_itf = 0.0, 0.0     # filas sin saldo desde el último saldo (Banco de la Nación: un saldo por día)
    for m in movs:
        if m["saldo"] is None or previo is None:
            if m["saldo"] is not None:
                previo = m["saldo"]
                pend, pend_itf = 0.0, 0.0
            elif previo is not None:
                pend += m["abono"] - m["cargo"]
                pend_itf += m["itf"] or 0
            continue
        delta = round(m["saldo"] - previo - pend, 2)
        neto = round(m["abono"] - m["cargo"], 2)
        itf = m["itf"] or 0
        if any(abs(delta - (neto - a - b)) <= TOL for a in (0, itf) for b in (0, pend_itf)):
            pass
        elif abs(delta + neto) <= TOL and (m["cargo"] or m["abono"]):
            m["cargo"], m["abono"] = m["abono"], m["cargo"]
            m["avisos"].append("cargo/abono corregido por el saldo")
            corregidas += 1
        elif not m["cargo"] and not m["abono"] and abs(delta) > TOL:
            # el monto no se leyó: se deduce del saldo
            if delta < 0:
                m["cargo"] = -delta
            else:
                m["abono"] = delta
            m["avisos"].append("monto deducido del saldo")
            corregidas += 1
        else:
            fallas += 1
            m["avisos"].append("el saldo no cuadra con la fila anterior (dif. %.2f)" % (delta - neto))
            if pagina_error is None:
                pagina_error = m["pagina"]
        previo = m["saldo"]
        pend, pend_itf = 0.0, 0.0
    if si is None and si_deducido:
        si = round(movs[0]["saldo"] - (movs[0]["abono"] - movs[0]["cargo"]), 2)
        avisos.append("saldo anterior deducido de la primera fila")
    if sf is None and con_saldo:
        sf = con_saldo[-1]["saldo"]
        avisos.append("saldo final tomado de la última fila")
    if corregidas:
        avisos.append("%d fila(s) corregidas con el saldo" % corregidas)

    tc = round(sum(m["cargo"] for m in movs), 2)
    ta = round(sum(m["abono"] for m in movs), 2)
    titf = round(sum(m["itf"] or 0 for m in movs), 2)

    # 2) totales que escribe el banco
    dif_totales = []
    if res.get("tc") is not None and abs(res["tc"] - tc) > TOL and abs(res["tc"] - (tc + titf)) > TOL:
        dif_totales.append("cargos: el banco dice %.2f y se leyó %.2f" % (res["tc"], tc))
    if res.get("ta") is not None and abs(res["ta"] - ta) > TOL:
        dif_totales.append("abonos: el banco dice %.2f y se leyó %.2f" % (res["ta"], ta))

    # 3) cuadre general
    dif = None
    if si is not None and sf is not None:
        d1 = round(si + ta - tc - sf, 2)
        d2 = round(si + ta - tc - titf - sf, 2)
        dif = d2 if (titf and abs(d2) < abs(d1)) else d1
    if dif is None and not hay_saldo_fila:
        estado = "sin_saldo"
    elif (dif is None or abs(dif) <= TOL) and not fallas and not dif_totales:
        estado = "cuadra"
    else:
        estado = "diferencia"
        if dif is not None and abs(dif) > TOL and pagina_error is None:
            pagina_error = _pagina_probable(movs)
    avisos.extend(dif_totales)
    return {"estado": estado, "saldo_inicial": _r(si), "saldo_final": _r(sf), "total_cargos": tc, "total_abonos": ta,
            "total_itf": titf, "diferencia": dif if dif is not None else None, "filas_mal": fallas, "pagina_error": pagina_error,
            "avisos": avisos, "n": len(movs)}


def _pagina_probable(movs):
    for m in movs:
        if any("no cuadra" in a or "sin monto" in a for a in m["avisos"]):
            return m["pagina"]
    return None


def resumen_mes(movs):
    """Totales del estado por tipo (para la hoja): {tipo: [cargos, abonos]}."""
    out = {}
    for m in movs:
        t = out.setdefault(m["tipo"], [0.0, 0.0])
        t[0] += m["cargo"]
        t[1] += m["abono"]
    return {k: [round(a, 2), round(b, 2)] for k, (a, b) in out.items()}
