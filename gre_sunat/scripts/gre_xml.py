"""gre_xml.py — 🚚 lee el XML de una guía (UBL DespatchAdvice) y devuelve los datos del reporte de la hoja (pestañas
🚚 Remitente / 🚛 Transportista), igual que GRE_leerXml_ de la hoja, para que la hoja no tenga que volver a abrir el XML.

datos(xml_bytes) → lista de 30 valores = columnas 5 a 34 del reporte (Fecha … Observaciones). Las fechas van como
«AAAA-MM-DD» y el motivo solo con su código: la hoja les da formato. La columna «Estado SUNAT» (posición 3) va vacía:
la pone la hoja desde ✔ Control.
"""
import re
import xml.etree.ElementTree as ET


def _local(tag):
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def _x(el, ruta):
    """Elementos por nombre local (sin importar prefijos), siguiendo «A/B/C» desde los hijos de el."""
    cur = [el] if el is not None else []
    for p in ruta.split("/"):
        cur = [h for c in cur for h in list(c) if _local(h.tag) == p]
    return cur


def _t(el, ruta):
    e = _x(el, ruta)
    return (e[0].text or "").replace("&amp;", "&").strip() if e else ""


def _a(el, ruta, attr):
    e = _x(el, ruta)
    return e[0].get(attr) or "" if e else ""


def _dir(el):
    if el is None:
        return ""
    return _t(el, "AddressLine/Line") or _t(el, "StreetName")


def _texto(b):
    """Muchos XML dicen «iso-8859-1» pero vienen en UTF-8: se prueba UTF-8 y, si no, Latin-1. Sin la cabecera."""
    try:
        s = b.decode("utf-8")
    except UnicodeDecodeError:
        s = b.decode("latin-1")
    return re.sub(r"^﻿?\s*<\?xml[^>]*\?>", "", s)


def datos(b):
    raiz = ET.fromstring(_texto(b))
    cod = _t(raiz, "DespatchAdviceTypeCode")

    def parte(ruta):
        p = _x(raiz, ruta)
        return [_t(p[0], "PartyIdentification/ID"), _t(p[0], "PartyLegalEntity/RegistrationName")] if p else ["", ""]

    em, de = parte("DespatchSupplierParty/Party"), parte("DeliveryCustomerParty/Party")
    shs = _x(raiz, "Shipment")
    sh = shs[0] if shs else None
    st = _x(sh, "ShipmentStage") if sh is not None else []
    dels = _x(sh, "Delivery") if sh is not None else []
    de_l = dels[0] if dels else None
    rems = _x(de_l, "Despatch/DespatchParty") if de_l is not None else []
    rem = [_t(rems[0], "PartyIdentification/ID"), _t(rems[0], "PartyLegalEntity/RegistrationName")] if rems else (em if cod == "09" else ["", ""])
    cars = _x(st[0], "CarrierParty") if st else []
    car = cars[0] if cars else None
    conductores, placas = [], []
    for s0 in st:
        for d in _x(s0, "DriverPerson"):
            conductores.append((_t(d, "JobTitle") + ": " if _t(d, "JobTitle") else "") + (_t(d, "FirstName") + " " + _t(d, "FamilyName")).strip() +
                               " · DNI " + _t(d, "ID") + (" · Lic. " + _t(d, "IdentityDocumentReference/ID") if _t(d, "IdentityDocumentReference/ID") else ""))
        placas += [(p.text or "") for p in _x(s0, "TransportMeans/RoadTransport/LicensePlateID")]
    if sh is not None:
        for te in _x(sh, "TransportHandlingUnit/TransportEquipment"):
            placas.append(_t(te, "ID"))
            placas += [_t(a, "ID") for a in _x(te, "AttachedTransportEquipment")]
    ind = [re.sub(r"^SUNAT_Envio_Indicador", "", e.text or "").replace("_", " ") for e in _x(sh, "SpecialInstructions")] if sh is not None else []
    orig = parte("OriginatorCustomerParty/Party")
    if orig[1] and re.search(r"PagadorFlete", " ".join(ind), re.I):
        ind.append(f"Pagador: {orig[1]} ({orig[0]})")
    docs = [(_t(d, "DocumentType") or "Doc " + _t(d, "DocumentTypeCode")) + " " + _t(d, "ID") +
            (f" (RUC {_t(d, 'IssuerParty/PartyIdentification/ID')})" if _t(d, "IssuerParty/PartyIdentification/ID") else "")
            for d in _x(raiz, "AdditionalDocumentReference")]
    lineas = _x(raiz, "DespatchLine")
    prods = [f"{_t(l, 'DeliveredQuantity')} {_a(l, 'DeliveredQuantity', 'unitCode')} {_t(l, 'Item/Description')[:80]}" for l in lineas[:5]]
    mot = _t(sh, "HandlingCode") if sh is not None else ""
    modal = _t(st[0], "TransportModeCode") if st else ""
    notas = " · ".join((n.text or "") for n in _x(raiz, "Note"))
    peso = _t(sh, "GrossWeightMeasure") if sh is not None else ""
    try:
        peso = float(peso) or ""
    except ValueError:
        peso = ""
    dp = _x(de_l, "Despatch/DespatchAddress") if de_l is not None else []
    dl = _x(de_l, "DeliveryAddress") if de_l is not None else []
    return [
        _t(raiz, "IssueDate"), _t(raiz, "IssueTime"), "", em[0], em[1], de[0], de[1], rem[0], rem[1],
        mot, _t(sh, "HandlingInstructions") if sh is not None else "", "Público" if modal == "01" else "Privado" if modal == "02" else modal,
        _t(st[0], "TransitPeriod/StartDate") if st else "", peso, _a(sh, "GrossWeightMeasure", "unitCode") if sh is not None else "",
        _t(sh, "TotalTransportHandlingUnitQuantity") if sh is not None else "",
        _t(de_l, "Despatch/DespatchAddress/ID") if de_l is not None else "", _dir(dp[0] if dp else None),
        _t(de_l, "DeliveryAddress/ID") if de_l is not None else "", _dir(dl[0] if dl else None),
        _t(car, "PartyIdentification/ID") if car is not None else "", _t(car, "PartyLegalEntity/RegistrationName") if car is not None else "",
        _t(car, "PartyLegalEntity/CompanyID") if car is not None else "",
        " · ".join(p for p in placas if p), " | ".join(conductores), " · ".join(ind), " · ".join(docs), len(lineas),
        " | ".join(prods) + (" | …" if len(lineas) > 5 else ""), notas,
    ]
