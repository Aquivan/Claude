#!/usr/bin/env python3
"""
🔗 Cruce Facturas y Guías — leer los XML en GitHub (robot «Cruce · leer XML en GitHub», cruce-guias-xml.yml).

Lo mismo que hace la hoja por turnos (CG_completarIndice_ en cruce_guias/apps_script/CG_Fuentes.js), pero de golpe:
  1) pide a la hoja (puerta de tareas, con clave) la lista de XML que faltan de una empresa y un permiso de Drive;
  2) los baja de Drive muchos a la vez y los lee igual que CG_leerGuia_ (guías) y CG_refsFactura_ (facturas);
  3) los suma al «_indice_cruce.json» de la empresa en Drive y avisa a la hoja, que sigue sola con el cruce.
El registro de GitHub es público: aquí solo se imprimen números (nada de RUC, nombres ni enlaces).

Variables: CRUCE_URL (aplicación web de la hoja), CRUCE_CLAVE, EMPRESA («3», «3,7»), ANIO (vacío = actual), PARALELO.
"""
import concurrent.futures as cf
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

URL = os.environ.get("CRUCE_URL", "")
CLAVE = os.environ.get("CRUCE_CLAVE", "")
DRV = {"token": ""}


def puerta(d, intentos=4):
    """Llama a la puerta de tareas de la hoja (POST; Google redirige y la respuesta llega por GET)."""
    cuerpo = json.dumps(dict(d, accion="tarea", clave=CLAVE)).encode()
    for i in range(intentos):
        try:
            req = urllib.request.Request(URL, data=cuerpo, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=360) as r:
                t = r.read().decode("utf-8", "replace")
            if t.strip().startswith("{"):
                return json.loads(t)
            raise RuntimeError("la hoja no respondió JSON" + (" (falta autorizar el proyecto)" if "utoriz" in t or "uthoriz" in t else ""))
        except Exception as e:   # noqa: BLE001
            if i == intentos - 1:
                raise RuntimeError(f"puerta de la hoja: {str(e)[:120]}")
            time.sleep(5 * (i + 1))


def drive(metodo, url, datos=None, cab=None, intentos=6):
    """Drive con el permiso que da la hoja; si vence (401) pide otro. → bytes, o None si el archivo no existe."""
    for i in range(intentos):
        h = {"Authorization": "Bearer " + DRV["token"]}
        h.update(cab or {})
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=datos, headers=h, method=metodo), timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 401:
                DRV["token"] = puerta({"tarea": "xml_token"})["token"]
                continue
            if e.code in (403, 429, 500, 502, 503, 504) and i < intentos - 1:
                time.sleep(min(30, 2 ** i))
                continue
            raise
        except Exception:   # noqa: BLE001 (corte de red)
            if i == intentos - 1:
                raise
            time.sleep(min(30, 2 ** i))


# ───────────────────────────────────────────── lectura (igual que la hoja)

def sn(idv):
    """CG_sn_: «F001-00123» → {serie, numero}."""
    s = re.sub(r"\s+", "", str(idv or "")).upper()
    m = re.match(r"^([A-Z0-9]{1,4})-0*(\d+)$", s)
    return {"serie": m.group(1), "numero": int(m.group(2))} if m else None


def texto_de(b):
    """Como la hoja: UTF-8 y, si sale con caracteres rotos, ISO-8859-1."""
    u = b.decode("utf-8", "replace")
    return u if "�" not in u else b.decode("latin-1")


def refs_factura(xml):
    """CG_refsFactura_: guías que cita una factura."""
    refs, vistos = [], set()
    patron = r"<(?:\w+:)?(?:DespatchDocumentReference|AdditionalDocumentReference)\b[\s\S]*?</(?:\w+:)?(?:DespatchDocumentReference|AdditionalDocumentReference)>"
    for b in re.findall(patron, xml):
        desp = "DespatchDocumentReference" in b[:60]
        m = re.search(r"<(?:\w+:)?ID\b[^>]*>([^<]+)<", b)
        tc = re.search(r"<(?:\w+:)?DocumentTypeCode\b[^>]*>([^<]+)<", b)
        tc = (tc.group(1) if tc else "").strip()
        if not desp and tc not in ("09", "31"):
            continue
        s = sn(m.group(1) if m else "")
        if not s:
            continue
        k = tc + s["serie"] + str(s["numero"])
        if k in vistos:
            continue
        vistos.add(k)
        refs.append({"tipo": tc if tc in ("09", "31") else "", "serie": s["serie"], "numero": s["numero"]})
    return refs


def _n(tag):
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def X(el, ruta):
    cur = [el] if el is not None else []
    for p in ruta.split("/"):
        cur = [h for c in cur for h in c if _n(h.tag) == p]
    return cur


def T(el, ruta):
    e = X(el, ruta)
    return (e[0].text or "").strip() if e else ""


def A(el, ruta, attr):
    e = X(el, ruta)
    return (e[0].get(attr) or "") if e else ""


def D(el):
    return (T(el, "AddressLine/Line") or T(el, "StreetName")) if el is not None else ""


def num(s):
    """Number() de JavaScript: vacío → 0, no numérico → null."""
    s = str(s or "").strip()
    if not s:
        return 0
    try:
        v = float(s)
    except ValueError:
        return None
    return int(v) if v.is_integer() else v


MOTIVO = {"01": "Venta", "02": "Compra", "03": "Venta con entrega a terceros", "04": "Traslado entre establecimientos de la misma empresa",
          "05": "Consignación", "06": "Devolución", "07": "Recojo de bienes transformados", "08": "Importación", "09": "Exportación",
          "13": "Otros", "14": "Venta sujeta a confirmación del comprador", "17": "Traslado de bienes para transformación",
          "18": "Traslado emisor itinerante CP", "19": "Traslado a zona primaria"}


def raiz_de(b):
    try:
        return ET.fromstring(b)
    except ET.ParseError:
        t = re.sub(r"^﻿?\s*<\?xml[^>]*\?>", "", texto_de(b))
        return ET.fromstring(t)


def leer_guia(b):
    """CG_leerGuia_: guía (UBL DespatchAdvice) → objeto del cruce."""
    raiz = raiz_de(b)

    def parte(ruta):
        p = X(raiz, ruta)
        return [T(p[0], "PartyIdentification/ID"), T(p[0], "PartyLegalEntity/RegistrationName")] if p else ["", ""]
    em, de, orig = parte("DespatchSupplierParty/Party"), parte("DeliveryCustomerParty/Party"), parte("OriginatorCustomerParty/Party")
    shs = X(raiz, "Shipment")
    sh = shs[0] if shs else None
    st = X(sh, "ShipmentStage") if sh is not None else []
    dels = X(sh, "Delivery") if sh is not None else []
    dl = dels[0] if dels else None
    cars = X(st[0], "CarrierParty") if st else []
    car = cars[0] if cars else None
    placas, cond = [], []
    for s0 in st:
        for d in X(s0, "DriverPerson"):
            cond.append((T(d, "FirstName") + " " + T(d, "FamilyName")).strip() + " · DNI " + T(d, "ID"))
        for p in X(s0, "TransportMeans/RoadTransport/LicensePlateID"):
            placas.append((p.text or "").strip())
    if sh is not None:
        for te in X(sh, "TransportHandlingUnit/TransportEquipment"):
            placas.append(T(te, "ID"))
    ind = " ".join((e.text or "") for e in X(sh, "SpecialInstructions")) if sh is not None else ""
    s = sn(T(raiz, "ID")) or {"serie": "", "numero": 0}
    docs = []
    for d in X(raiz, "AdditionalDocumentReference"):
        x = sn(T(d, "ID"))
        if x:
            docs.append({"tipo": T(d, "DocumentTypeCode"), "serie": x["serie"], "numero": x["numero"], "ruc": T(d, "IssuerParty/PartyIdentification/ID")})
    lineas = [{"cant": num(T(l, "DeliveredQuantity")), "um": A(l, "DeliveredQuantity", "unitCode"), "desc": T(l, "Item/Description")[:160]}
              for l in X(raiz, "DespatchLine")]
    mot = T(sh, "HandlingCode") if sh is not None else ""
    peso = num(T(sh, "GrossWeightMeasure")) if sh is not None else ""
    da = X(dl, "Despatch/DespatchAddress") if dl is not None else []
    la = X(dl, "DeliveryAddress") if dl is not None else []
    return {
        "tipo": T(raiz, "DespatchAdviceTypeCode") or "09", "serie": s["serie"], "numero": s["numero"], "fecha": T(raiz, "IssueDate"),
        "inicio": T(st[0], "TransitPeriod/StartDate") if st else "", "emisor": em[0], "emisorNom": em[1], "dest": de[0], "destNom": de[1],
        "motivo": mot, "motivoTxt": (mot + " · " + MOTIVO.get(mot, "")) if mot else "", "modal": T(st[0], "TransportModeCode") if st else "",
        "m1l": bool(re.search(r"M1L", ind, re.I)), "peso": peso or "", "pesoUm": A(sh, "GrossWeightMeasure", "unitCode") if sh is not None else "",
        "partidaUb": T(dl, "Despatch/DespatchAddress/ID") if dl is not None else "", "partida": D(da[0] if da else None) if dl is not None else "",
        "llegadaUb": T(dl, "DeliveryAddress/ID") if dl is not None else "", "llegada": D(la[0] if la else None) if dl is not None else "",
        "transp": T(car, "PartyIdentification/ID") if car is not None else "", "transpNom": T(car, "PartyLegalEntity/RegistrationName") if car is not None else "",
        "mtc": T(car, "PartyLegalEntity/CompanyID") if car is not None else "", "placas": [p for p in placas if p], "conductores": cond,
        "pagador": orig[0] if re.search(r"PagadorFlete", ind, re.I) and orig[0] else "", "docs": docs, "lineas": lineas,
    }


# ───────────────────────────────────────────── una empresa

def una(idx, anio, paralelo):
    t0 = time.time()
    p = puerta({"tarea": "xml_pedido", "idx": idx, "anio": anio})
    if not p.get("ok"):
        print(f"Empresa {idx}: la hoja no dio la lista ({str(p.get('error', ''))[:80].replace(chr(10), ' ')})")
        return False
    faltan = p.get("faltan") or []
    anio = p.get("anio") or anio
    print(f"Empresa {idx} · {anio}: {len(faltan)} XML por leer")
    DRV["token"] = p.get("token") or DRV["token"]
    nuevo = {"g": {}, "f": {}}
    cuenta = {"ok": 0, "error": 0}

    def bajar(x):
        try:
            b = drive("GET", f"https://www.googleapis.com/drive/v3/files/{x['id']}?alt=media&supportsAllDrives=true")
        except Exception:   # noqa: BLE001
            b = None
        if b is None:
            return x, None, "no se pudo leer el XML"
        try:
            return x, (leer_guia(b) if x["t"] == "g" else {"r": refs_factura(texto_de(b))}), None
        except Exception as e:   # noqa: BLE001
            return x, None, str(e)[:80]

    hechos = 0
    with cf.ThreadPoolExecutor(max_workers=paralelo) as ex:
        for x, v, err in ex.map(bajar, faltan):
            hechos += 1
            if err:
                cuenta["error"] += 1
                if x["t"] == "g":
                    nuevo["g"][x["k"]] = {"error": err}
                else:
                    nuevo["f"][x["id"]] = {"r": [], "error": 1}
            else:
                cuenta["ok"] += 1
                if x["t"] == "g":
                    nuevo["g"][x["k"]] = v
                else:
                    nuevo["f"][x["id"]] = v
            if hechos % 1000 == 0:
                print(f"  … {hechos}/{len(faltan)} ({int(time.time() - t0)} s)")
    if faltan:
        # un turno de la hoja que haya empezado antes del pedido termina en ≤ 5,5 min: se guarda después, para no pisarse
        espera = 330 - (time.time() - t0)
        if espera > 0:
            time.sleep(espera)
        ind_id = p.get("indice") or ""
        ind = {"v": 1, "g": {}, "f": {}}
        if ind_id:
            b = drive("GET", f"https://www.googleapis.com/drive/v3/files/{ind_id}?alt=media&supportsAllDrives=true")
            if b:
                ind = json.loads(b.decode("utf-8"))
                ind.setdefault("g", {})
                ind.setdefault("f", {})
        ind["g"].update(nuevo["g"])
        ind["f"].update(nuevo["f"])
        datos = json.dumps(ind, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if ind_id:
            drive("PATCH", f"https://www.googleapis.com/upload/drive/v3/files/{ind_id}?uploadType=media&supportsAllDrives=true",
                  datos, {"Content-Type": "application/json"})
        else:
            lim = "cruce_lim_xml"
            meta = json.dumps({"name": "_indice_cruce.json", "parents": [p["carpeta"]], "mimeType": "application/json"})
            cuerpo = (f"--{lim}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n--{lim}\r\nContent-Type: application/json\r\n\r\n").encode() + \
                datos + f"\r\n--{lim}--".encode()
            drive("POST", "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true", cuerpo,
                  {"Content-Type": f"multipart/related; boundary={lim}"})
        print(f"  índice guardado ({len(datos) // 1024} KB)")
    r = puerta({"tarea": "xml_listo", "idx": idx, "anio": anio, "leidos": cuenta["ok"], "errores": cuenta["error"]})
    print(f"Empresa {idx}: leídos {cuenta['ok']} · no se pudieron leer {cuenta['error']} · {int(time.time() - t0)} s · la hoja sigue: {'sí' if r.get('ok') else 'no'}")
    return True


def main():
    if not URL or not CLAVE:
        sys.exit("Falta la dirección de la hoja o la clave.")
    anio = re.sub(r"\D", "", os.environ.get("ANIO", ""))
    paralelo = max(1, min(48, int(re.sub(r"\D", "", os.environ.get("PARALELO", "")) or "24")))
    idxs = [int(x) for x in re.findall(r"\d+", os.environ.get("EMPRESA", ""))]
    if not idxs:
        sys.exit("Indique el número de la empresa (lista de 🏢 Empresas).")
    ok = True
    for i in idxs:
        try:
            ok = una(i, anio, paralelo) and ok
        except Exception as e:   # noqa: BLE001
            ok = False
            try:   # la hoja deja de esperar y sigue leyendo con sus turnos (hoy no vuelve a pedir a GitHub)
                puerta({"tarea": "xml_fallo", "idx": i, "anio": anio})
            except Exception:   # noqa: BLE001
                pass
            print(f"Empresa {i}: falló ({re.sub(r'[0-9]{11}', '#', str(e))[:160]})")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
