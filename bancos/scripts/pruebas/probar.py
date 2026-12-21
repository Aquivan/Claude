"""
🏦 Bancos · Grupo — prueba del lector con estados de cuenta INVENTADOS (pruebas/hacer_ejemplos.py).
Cada uno debe salir ✅ cuadra, con el mismo número de movimientos y los mismos totales que el generador.
  python3 bancos/scripts/pruebas/probar.py           (sale con error si alguno falla)
"""
import os
import sys
import tempfile

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(AQUI))
sys.path.insert(0, AQUI)

import hacer_ejemplos  # noqa: E402
from bk_leer import leer_estado  # noqa: E402
from bk_motor import monto, fecha_partes  # noqa: E402
from bk_bancos import detectar_banco, rol_titulo  # noqa: E402


def unitarias():
    assert monto("1,234.50") == 1234.5
    assert monto("1.234,50") == 1234.5
    assert monto("-50.00") == -50.0 and monto("50.00-") == -50.0 and monto("(50.00)") == -50.0
    assert monto("S/ 1,000.00") == 1000.0 and monto("12.30 DB") == -12.3
    assert monto("123456") is None and monto("2026") is None and monto("03/03") is None
    assert fecha_partes("02MAR") == (2, 3, None) and fecha_partes("03-03") == (3, 3, None)
    assert fecha_partes("03/03/2026") == (3, 3, 2026) and fecha_partes("2026-03-03") == (3, 3, 2026)
    assert fecha_partes("1,234.50") is None
    assert rol_titulo("FECHA VALOR") == "fvalor" and rol_titulo("F. OPER.") == "fecha" and rol_titulo("CARGOS / DEBE") == "cargo"
    assert rol_titulo("Saldo contable") == "saldo" and rol_titulo("IMPORTE") == "monto" and rol_titulo("Nro. de operación") == "operacion"
    assert detectar_banco("BANCO DE CREDITO DEL PERU ...")[0] == "BCP"
    assert detectar_banco("Interbank cuenta")[0] == "INTERBANK"
    assert detectar_banco("Banco de la Nación detracciones")[0] == "NACION"
    assert detectar_banco("CTA SOLES CTE 123 CCI 038-999-000000000000-99")[0] == "BANBIF"
    assert monto(".70-") == -0.7 and monto("*****1,234.56") == 1234.56
    assert rol_titulo("(+) ABONOS (-) CARGOS") == "monto"
    print("✔ pruebas cortas")


def main():
    unitarias()
    carpeta = tempfile.mkdtemp(prefix="bk_ejemplos_")
    malos = 0
    for archivo, v in hacer_ejemplos.hacer(carpeta):
        datos = open(os.path.join(carpeta, archivo), "rb").read()
        r = leer_estado(datos, archivo, {"ocr": True, "reintentar_ocr": False})
        cu = r["cuadre"]
        ok = (cu["estado"] == "cuadra" and cu["n"] == v["n"] and abs(cu["total_cargos"] - v["cargos"]) < 0.01
              and abs(cu["total_abonos"] - v["abonos"]) < 0.01)
        malos += 0 if ok else 1
        print(("✅" if ok else "❌"), archivo, "| banco", r["banco"], "| método", r["metodo"], "| periodo", r["periodo"],
              "| cuenta", ("sí" if r["cuenta"] else "no"), "| moneda", r["moneda"],
              "| filas %d/%d" % (cu["n"], v["n"]), "| estado", cu["estado"], "| dif", cu["diferencia"], "| filas mal", cu["filas_mal"])
        if not ok:
            print("    columnas:", r["columnas"], "| avisos:", r["avisos"][:6])
            print("    cargos %.2f/%.2f abonos %.2f/%.2f si %s/%s sf %s/%s" % (cu["total_cargos"], v["cargos"], cu["total_abonos"], v["abonos"],
                                                                         cu["saldo_inicial"], v["si"], cu["saldo_final"], v["sf"]))
            for m in r["movimientos"][:4]:
                print("     ", m["fecha"], m["descripcion"][:40], m["cargo"], m["abono"], m["saldo"], m["avisos"])
    # un estado con el saldo final mal escrito debe salir ⚠️ diferencia (la comprobación de contador avisa)
    movs, v = hacer_ejemplos.generar(7, 20)
    v2 = dict(v, sf=v["sf"] + 10)
    r = leer_estado(hacer_ejemplos.pdf_tipo_a(movs, v2), "x.pdf", {"ocr": False})
    ok = r["cuadre"]["estado"] == "diferencia" and abs(abs(r["cuadre"]["diferencia"]) - 10) < 0.01
    malos += 0 if ok else 1
    print(("✅" if ok else "❌"), "saldo final mal escrito →", r["cuadre"]["estado"], r["cuadre"]["diferencia"])
    # PDF con contraseña: se abre con la guardada; sin ella, error claro
    import io
    import pikepdf
    pdf = pikepdf.open(io.BytesIO(hacer_ejemplos.pdf_tipo_c(movs, v)))
    out = io.BytesIO()
    pdf.save(out, encryption=pikepdf.Encryption(owner="dueno", user="clave123"))
    r = leer_estado(out.getvalue(), "y.pdf", {"ocr": False, "contrasenas": ["otra", "clave123"]})
    ok = r["cuadre"]["estado"] == "cuadra" and r["cuadre"]["n"] == v["n"]
    try:
        leer_estado(out.getvalue(), "y.pdf", {"ocr": False, "contrasenas": ["otra"]})
        ok = False
    except ValueError:
        pass
    # la contraseña es el RUC de una empresa del grupo → el estado de cuenta es de ella (si la cabecera no trae otro RUC)
    out2 = io.BytesIO()
    pikepdf.open(io.BytesIO(hacer_ejemplos.pdf_tipo_c(movs, v))).save(out2, encryption=pikepdf.Encryption(owner="dueno", user="20444444444"))
    emp = [{"ruc": "20444444444", "nombre": "EMPRESA INVENTADA SAC"}]
    r2 = leer_estado(out2.getvalue(), "z.pdf", {"ocr": False, "contrasenas": ["otra", "20444444444"], "empresas": emp})
    r3 = leer_estado(hacer_ejemplos.pdf_tipo_c(movs, v), "z.pdf", {"ocr": False, "empresas": emp})   # sin contraseña: no se inventa la empresa
    ok = ok and (r2["rucs"][:1] == ["20444444444"] or (r3["rucs"] and r2["rucs"] == r3["rucs"])) and "20444444444" not in (r3["rucs"] or [])
    malos += 0 if ok else 1
    print(("✅" if ok else "❌"), "PDF con contraseña (y su RUC dice la empresa) →", r2["rucs"], "/ sin contraseña", r3["rucs"])
    # dos meses en un solo PDF: se separan y cada uno cuadra
    datos, vs = hacer_ejemplos.varios_meses()
    r = leer_estado(datos, "varios.pdf", {"ocr": False})
    partes = r.get("partes") or []
    ok = (len(partes) == 2 and [p["periodo"] for p in partes] == ["202601", "202602"]
          and all(p["cuadre"]["estado"] == "cuadra" and p["cuadre"]["n"] == v["n"] for p, v in zip(partes, vs)))
    malos += 0 if ok else 1
    print(("✅" if ok else "❌"), "dos meses en un PDF →", len(partes), "partes", [(p["periodo"], p["cuadre"]["estado"], p["cuadre"]["n"]) for p in partes])
    # meses seguidos sin «PAGINA 1 DE n» y con «Saldo Final al …» arriba (saldo anterior) y abajo (cierre del mes)
    datos, vs = hacer_ejemplos.pdf_saldo_final_al(3)
    r = leer_estado(datos, "meses.pdf", {"ocr": False})
    partes = r.get("partes") or []
    ok = (len(partes) == 3 and [p["periodo"] for p in partes] == ["202601", "202602", "202603"]
          and all(p["cuadre"]["estado"] == "cuadra" and p["cuadre"]["n"] == v["n"] for p, v in zip(partes, vs)))
    malos += 0 if ok else 1
    print(("✅" if ok else "❌"), "«Saldo Final al» y meses por fecha de corte →", len(partes), "partes",
          [(p["periodo"], p["cuadre"]["estado"], p["cuadre"]["n"]) for p in partes])
    # pedido de duplicado: habla de «estado de cuenta» pero no lo es
    r = leer_estado(hacer_ejemplos.pedido_duplicado(), "constancia.pdf", {"ocr": False})
    ok = r["cuadre"]["estado"] == "otro_doc"
    malos += 0 if ok else 1
    print(("✅" if ok else "❌"), "pedido de duplicado →", r["cuadre"]["estado"], r.get("tipo_doc"))
    # documentos que no son estados de cuenta: cronograma (PDF) y una tabla de depreciación (Excel con fecha y saldo)
    r = leer_estado(hacer_ejemplos.cronograma(), "documento.pdf", {"ocr": False})
    ok1 = r["cuadre"]["estado"] == "otro_doc" and not r["movimientos"]
    movs, v = hacer_ejemplos.generar(10, 12)
    r2 = leer_estado(hacer_ejemplos.excel(movs, v), "Depreciacion 2026.xlsx", {"ocr": False})
    ok2 = r2["cuadre"]["estado"] == "otro_doc"
    malos += 0 if (ok1 and ok2) else 1
    print(("✅" if ok1 and ok2 else "❌"), "no son estados de cuenta →", r.get("tipo_doc"), "/", r2.get("tipo_doc"))
    # carta del banco pegada al final del estado de cuenta: sigue siendo UN estado de cuenta (si no, no se ordenaba)
    datos, v = hacer_ejemplos.con_carta()
    r = leer_estado(datos, "eecc.pdf", {"ocr": False})
    ok = not r.get("partes") and r["cuadre"]["estado"] == "cuadra" and r["cuadre"]["n"] == v["n"] and r["periodo"] == "202604"
    malos += 0 if ok else 1
    print(("✅" if ok else "❌"), "carta del banco pegada al estado de cuenta →", len(r.get("partes") or []), "partes ·", r["cuadre"]["estado"], r["cuadre"]["n"], r["periodo"])
    # empresa por su NOMBRE en la cabecera (BanBif no trae el RUC): nombres y RUC inventados
    from bk_leer import rucs_por_nombre
    emp = [{"ruc": "20111111111", "nombre": "COMERCIAL ANDINA E.I.R.L."}, {"ruc": "20222222222", "nombre": "ANDINA S.A.C."},
           {"ruc": "10333333333", "nombre": "QUISPE MAMANI ROSA"}]
    casos = [("CLIENTE: COMERCIAL ANDINA EIRL  CUENTA CORRIENTE", ["20111111111"]),   # sin puntos en E.I.R.L.
             ("Titular: Andina S.A.C. Moneda: Soles", ["20222222222"]),
             ("ROSA QUISPE MAMANI  AHORROS", ["10333333333"]),                          # persona, otro orden
             ("EMPRESA OTRA SAC", [])]
    ok = all(rucs_por_nombre(t, emp) == esp for t, esp in casos)
    malos += 0 if ok else 1
    print(("✅" if ok else "❌"), "empresa por su nombre en la cabecera →", [rucs_por_nombre(t, emp) for t, _ in casos])
    # BanBif: nombre mal leído, pegado o con símbolos; y dos empresas distintas a la vez → no adivina
    casos = [("CLIENTE C0MERCIAL ANDlNA E I R L", ["20111111111"]),       # cero por O, l por I
             ("COMERCIALANDINAEIRL", ["20111111111"]),                    # todo pegado
             ("COMERCIAL ANDINA EIRL y QUISPE MAMANI ROSA", []),           # dos empresas: mejor no adivinar
             ("COMERCIAL ANDES", [])]                                      # parecido pero no igual
    ok = all(rucs_por_nombre(t, emp) == esp for t, esp in casos)
    malos += 0 if ok else 1
    print(("✅" if ok else "❌"), "nombre de empresa mal leído o pegado →", [rucs_por_nombre(t, emp) for t, _ in casos])
    # titular de la cuenta (para mostrarlo en la hoja y dárselo a la IA): nombres inventados
    from bk_leer import titular_de
    casos = [("NOMBRE DE CUENTA    : PEREZ ROJAS ANA D.LEG. 940-\nNUMERO DE CUENTA : 00-000-000000", "PEREZ ROJAS ANA"),
             ("Titular: Comercial Andina SAC  RUC: 20111111111", "COMERCIAL ANDINA SAC"), ("ESTADO DE CUENTA", "")]
    ok = all(titular_de(t) == esp for t, esp in casos)
    malos += 0 if ok else 1
    print(("✅" if ok else "❌"), "titular de la cuenta →", [titular_de(t) for t, _ in casos])
    # número de cuenta con la moneda y el tipo en medio (BanBif): «CTA SOLES CTE 0000…»; nunca el CCI ni «MANTENIMIENTO DE CUENTA»
    from bk_bancos import cuenta_de
    casos = [("CTA SOLES CTE 123456789012 CCI 038-123-123456789012-34", "123456789012"),
             ("CTA DOLARES CTE 987654321098", "987654321098"),
             ("15 MANTENIMIENTO DE CUENTA 12.50 340.00", "")]
    ok = all(cuenta_de(t) == esp for t, esp in casos)
    malos += 0 if ok else 1
    print(("✅" if ok else "❌"), "cuenta con moneda y tipo en medio →", [cuenta_de(t) for t, _ in casos])
    print("RESULTADO:", "todo bien" if not malos else "%d con problemas" % malos)
    sys.exit(1 if malos else 0)


if __name__ == "__main__":
    main()
