"""
sondeo_tipos.py — Proyecto "Notificaciones · Grupo" (diagnóstico de SOLO LECTURA).
Confirma, por cada CLASE de notificación (Orden de Pago, Resolución Coactiva, Carta…), cómo vienen los adjuntos:
cuál es la «constancia de notificación» (no relevante) y cuál el «Documento» del cuerpo (el contenido que importa),
para validar que el descargador se queda con el bueno. Abre el detalle SOLO de notificaciones que YA están leídas
(no cambia nada en SOL). NO imprime asuntos, ni números de documento, ni el cuerpo: solo nombres de campos, la CLASE,
los nombres de archivo con los dígitos tapados, y cuentas. Nunca imprime claves.

Uso (en GitHub, con las claves del Environment):  python sondeo_tipos.py
"""
import functools
import json
import os
import re
import sys

print = functools.partial(print, flush=True)

sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "retenciones", "scripts"))
from descargar_cre import Sol  # noqa: E402
from descargar_buzon import Buzon, VISOR, arreglar, clase  # noqa: E402

RUC = os.environ["SUNAT_RUC"]


def tapar(s):
    """Tapa dígitos y recorta: 'Resolucion 0230070012345.pdf' -> 'Resolucion #########.pdf'. Sin datos reales."""
    s = re.sub(r"\d", "#", str(s or ""))
    return re.sub(r"\s+", " ", s)[:60]


def main():
    sol = Sol()
    sol.login(RUC, os.environ["SUNAT_USUARIO"], os.environ["SUNAT_CLAVE"])
    bz = Buzon(sol, RUC)
    print("Buzón abierto. idSistema:", bz.id_sistema)
    filas = bz.lista("2")   # solo listar: no marca nada
    print(f"Notificaciones en la lista: {len(filas)}")

    # Agrupar por clase; dentro, preferir las YA leídas con adjuntos (abrir su detalle no cambia nada).
    porClase = {}
    for r in filas:
        c = clase(arreglar(r.get("desAsunto")))
        porClase.setdefault(c, []).append(r)
    print("\nClases encontradas (cuántas de cada una):")
    for c in sorted(porClase, key=lambda k: -len(porClase[k])):
        leidas = sum(1 for r in porClase[c] if str(r.get("indEstado")) == "1")
        conadj = sum(1 for r in porClase[c] if (r.get("cantidadArchAdj") or 0))
        print(f"  · {c}: {len(porClase[c])}  (ya leídas {leidas}, con adjunto {conadj})")

    print("\n" + "=" * 74)
    print("Muestra por clase (SOLO notificaciones ya leídas con adjunto) — estructura de los adjuntos")
    print("=" * 74)
    schema_visto = False
    for c in sorted(porClase):
        muestras = [r for r in porClase[c] if str(r.get("indEstado")) == "1" and (r.get("cantidadArchAdj") or 0)][:2]
        if not muestras:
            continue
        print(f"\n### {c}")
        for r in muestras:
            cod = str(r.get("codMensaje"))
            st, t = sol.pedir(f"{VISOR}/obtenerDetalleNotiMen?codigoMensaje={cod}&tipoMsj=2", headers=bz.h)
            try:
                d = json.loads(t)
            except Exception:
                print(f"   (detalle no JSON, HTTP {st})"); continue
            if not schema_visto:
                print("   [campos del detalle]:", sorted([k for k in d.keys() if k not in ("msjMensaje", "url")]))
                la = (d.get("listAttach") or [{}])
                print("   [campos de cada adjunto en listAttach]:", sorted(la[0].keys()) if la and la[0] else "(vacío)")
                schema_visto = True
            # Constancias = lo que viene en listAttach; el DOCUMENTO = enlace id_archivo del cuerpo.
            attach = d.get("listAttach") or []
            nombres = [tapar(a.get("nomArchivo") or a.get("nombre") or a.get("descArchivo") or "") for a in attach]
            cuerpo = (d.get("msjMensaje") or "") + " " + (d.get("url") or "")
            docs = re.findall(r'"id_archivo"', cuerpo.replace("&quot;", '"'))
            tiene_doc = len(docs)
            es_constancia = sum(1 for n in nombres if re.search(r"constanc|notificaci", n, re.I))
            print(f"   - adjuntos en listAttach: {len(attach)} {nombres}")
            print(f"     · de esos, parecen 'constancia': {es_constancia}")
            print(f"     · enlaces 'Documento' (contenido real) en el cuerpo: {tiene_doc}"
                  f"  → {'✅ hay documento' if tiene_doc else '⚠️ SIN enlace Documento (solo constancia)'}")
            print(f"     · tieneDocumentosAnexos={d.get('tieneDocumentosAnexos')} · sistema={d.get('sistema')}")


if __name__ == "__main__":
    main()
