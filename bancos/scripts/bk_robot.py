#!/usr/bin/env python3
"""
🏦 Bancos · Grupo — robot que lee los estados de cuenta (workflow «Bancos · leer estados de cuenta», bancos-leer.yml).

  1) Pregunta a la hoja (puerta de tareas, con clave) qué archivos hay que leer: los nuevos o cambiados de la carpeta
     «🏦 Estados de cuenta» de Drive. La hoja da también un permiso de Drive por una hora y las opciones (OCR, IA…).
  2) Baja cada archivo de Drive, lo lee (bk_leer.py) y manda el resultado a la hoja, uno por uno.
  3) Avisa a la hoja que terminó; la hoja rehace sus pestañas sola.

El registro de GitHub es PÚBLICO: aquí solo se imprimen números y estados (nada de nombres, cuentas, montos ni archivos).
Variables: BK_URL (aplicación web de la hoja), BK_CLAVE, BK_MAX (archivos por corrida), BK_SOLO_MIRAR=1 (no manda nada).
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

VERSION_LECTOR = "10"
URL = os.environ.get("BK_URL", "")
CLAVE = os.environ.get("BK_CLAVE", "")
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
            raise RuntimeError("la hoja no respondió JSON" + (" (falta autorizar el proyecto: abra la hoja una vez)" if "utoriz" in t or "uthoriz" in t else ""))
        except Exception as e:  # noqa: BLE001
            if i == intentos - 1:
                raise RuntimeError("puerta de la hoja: " + str(e)[:120])
            time.sleep(5 * (i + 1))


def bajar(fid, intentos=6):
    url = "https://www.googleapis.com/drive/v3/files/%s?alt=media&supportsAllDrives=true" % fid
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={"Authorization": "Bearer " + DRV["token"]})
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 401:
                DRV["token"] = puerta({"tarea": "bk_token"})["token"]
                print("::add-mask::" + DRV["token"])
                continue
            if e.code in (403, 429, 500, 502, 503, 504) and i < intentos - 1:
                time.sleep(min(30, 2 ** i))
                continue
            raise
    raise RuntimeError("Drive no respondió")


def _drive(metodo, url, cuerpo=None, tipo="application/json"):
    """Pedido a la API de Drive con el permiso que dio la hoja (si venció, pide otro)."""
    for i in range(4):
        try:
            req = urllib.request.Request(url, data=cuerpo, method=metodo,
                                         headers={"Authorization": "Bearer " + DRV["token"], "Content-Type": tipo})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.loads(r.read().decode() or "{}")
        except urllib.error.HTTPError as e:
            if e.code == 401 and i < 3:
                DRV["token"] = puerta({"tarea": "bk_token"})["token"]
                print("::add-mask::" + DRV["token"])
                continue
            if e.code in (429, 500, 502, 503, 504) and i < 3:
                time.sleep(3 * (i + 1))
                continue
            raise


def desbloquear(fid, datos):
    """Deja el PDF SIN contraseña en el MISMO archivo de Drive (mismo nombre, carpeta y enlaces). Antes marca la versión
    con contraseña para que Drive la guarde para siempre: así se puede volver atrás (menú 🔐 de la hoja).
    Devuelve {rev, huella} (huella = tamaño-fecha, la misma que calcula la hoja, para no volver a leerlo)."""
    import datetime
    api = "https://www.googleapis.com/drive/v3/files/" + fid
    rev = _drive("GET", api + "?fields=headRevisionId&supportsAllDrives=true").get("headRevisionId")
    if not rev:
        raise RuntimeError("sin versión anterior")
    _drive("PATCH", api + "/revisions/" + rev + "?fields=id", json.dumps({"keepForever": True}).encode())
    f = _drive("PATCH", "https://www.googleapis.com/upload/drive/v3/files/" + fid +
               "?uploadType=media&supportsAllDrives=true&fields=size,modifiedTime", datos, "application/pdf")
    t = datetime.datetime.fromisoformat(f["modifiedTime"].replace("Z", "+00:00"))
    return {"rev": rev, "huella": "%s-%d" % (f.get("size", len(datos)), round(t.timestamp() * 1000))}


def primera_pagina(datos, clave):
    """La primera página del PDF (ya sin contraseña), para que la IA mire solo la cabecera."""
    import io
    import pikepdf
    import bk_leer
    limpio, _ = bk_leer.abrir_pdf(datos, [clave] if clave else [])
    with pikepdf.open(io.BytesIO(limpio)) as p:
        nuevo = pikepdf.new()
        nuevo.pages.append(p.pages[0])
        out = io.BytesIO()
        nuevo.save(out)
        return out.getvalue()


def empresa_con_ia(r, datos, o):
    """Si quedó sin empresa: la IA dice quién es el titular y a cuál empresa del grupo corresponde (⚙️ iaEmpresa).
    Solo se acepta un RUC que esté en la lista. Devuelve 'si' / 'no' / '' (no se preguntó)."""
    import bk_ia
    import bk_leer
    sin = [x for x in (r.get("partes") or [r]) if not x.get("rucs") and x["cuadre"]["estado"] != "otro_doc"]
    if not sin or not o.get("ia_empresa") or b"%PDF" not in datos[:4096]:
        return ""
    res = bk_ia.empresa(primera_pagina(datos, getattr(bk_leer, "_CLAVE_USADA", "")), o.get("empresas") or [], o)
    if not res:
        for x in sin:
            x["ia_revisado"] = "falló"
        return ""
    import re
    if res.get("ruc") not in {re.sub(r"\D", "", str(e.get("ruc") or "")) for e in o.get("empresas") or []}:
        res["ruc"] = None                     # solo vale una empresa de la lista
    for x in sin + ([r] if r.get("partes") and not r.get("rucs") else []):
        x["titular"] = x.get("titular") or res["titular"]
        x["ia_revisado"] = "si" if res["ruc"] else "no"
        if res["ruc"]:
            x["rucs"], x["empresa_por"] = [res["ruc"]], "ia"
    return "si" if res["ruc"] else "no"


def sin_empresa(r):
    """Para el registro público: solo números. Cuánto se parece el texto al nombre de una empresa del grupo (0 a 100)."""
    malos = [x for x in (r.get("partes") or [r]) if not x.get("rucs")]
    if not malos:
        return ""
    p = max([x.get("pista_empresa") or [0, 0] for x in malos], key=lambda v: max(v))
    return "banco %s · nombre más parecido: cabecera %d %% · resto de la página %d %%" % (
        str(malos[0].get("banco") or "?")[:12], p[0], p[1])


def main():
    if not URL or not CLAVE:
        print("::error::Faltan BK_URL / BK_CLAVE")
        sys.exit(1)
    import bk_leer
    from bk_leer import leer_estado
    maximo = int(os.environ.get("BK_MAX") or 40)
    solo_mirar = os.environ.get("BK_SOLO_MIRAR") == "1"
    cuenta = {"cuadra": 0, "diferencia": 0, "sin_saldo": 0, "error": 0, "otro_doc": 0}
    movs_total = n_desbloq = n_sincta = 0
    n_ia = {"si": 0, "no": 0}
    inicio = time.time()
    vistos = set()
    quedan = 0
    tanda = 0
    # tandas de «maximo» archivos: si quedan más y hay tiempo, pide la siguiente tanda (no espera a la próxima corrida)
    while True:
        tanda += 1
        p = puerta({"tarea": "bk_pendientes", "max": maximo, "version": VERSION_LECTOR})
        if not p.get("ok"):
            print("::error::La hoja respondió: " + str(p.get("error"))[:200])
            sys.exit(1)
        DRV["token"] = p.get("token") or ""
        if DRV["token"]:
            print("::add-mask::" + DRV["token"])
        o = p.get("opciones") or {}
        for c in o.get("contrasenas") or []:
            print("::add-mask::" + str(c))
        for e in o.get("empresas") or []:          # nombres y RUC de las empresas: nunca en el registro público
            print("::add-mask::" + str(e.get("ruc") or ""))
            if len(str(e.get("nombre") or "")) >= 4:
                print("::add-mask::" + str(e.get("nombre")))
        for k in ("ia_clave", "ia_clave_emp"):
            if o.get(k):
                print("::add-mask::" + o[k])
        archivos = [a for a in (p.get("archivos") or []) if a["id"] not in vistos]   # uno que la hoja no guardó no se repite en esta corrida
        quedan = int(p.get("quedan", 0) or 0)
        print("Tanda %d · archivos por leer: %d (quedan después: %d)" % (tanda, len(archivos), quedan))
        if not archivos:
            break
        cortado = False
        for k, a in enumerate(archivos, 1):
            vistos.add(a["id"])
            t0 = time.time()
            try:
                datos = bajar(a["id"])
                r = leer_estado(datos, a.get("nombre") or "estado.pdf", o)
                est = r["cuadre"]["estado"]
                cuenta[est] += 1
                movs_total += r["cuadre"]["n"]
                print("  %d/%d · %s · %d mov. · %s · %d pág.%s · %.0f s" % (k, len(archivos), {"cuadra": "✅ cuadra", "diferencia": "⚠️ diferencia",
                      "sin_saldo": "❓ sin saldo", "otro_doc": "⏭️ no es estado de cuenta"}[est], r["cuadre"]["n"], r["metodo"], r["paginas"],
                      " · %d estados de cuenta" % len(r["partes"]) if r.get("partes") else "", time.time() - t0))
                if est != "otro_doc" and o.get("ia_empresa"):
                    try:
                        ia = empresa_con_ia(r, datos, o)
                        if ia:
                            n_ia[ia] += 1
                            print("    🤖 IA: " + ("empresa reconocida por el titular" if ia == "si" else "el titular no es ninguna empresa de la lista"))
                    except Exception as e:  # noqa: BLE001   (si la IA falla, queda como estaba)
                        print("    🤖 IA no respondió (%s)" % type(e).__name__)
                        for x in (r.get("partes") or [r]):
                            if not x.get("rucs"):
                                x["ia_revisado"] = "falló"     # no se vuelve a pedir en cada vuelta (🔁 Volver a leer TODO sí)
                if est != "otro_doc":
                    sc = [x for x in (r.get("partes") or [r]) if not x.get("cuenta") and x["cuadre"]["estado"] != "otro_doc"]
                    if sc:
                        n_sincta += 1
                        print("    sin número de cuenta · banco %s · %s" % (str(sc[0].get("banco") or "?")[:12], sc[0].get("metodo")))
                    pista = sin_empresa(r)
                    if pista:
                        print("    sin empresa · " + pista)
                envio = {"tarea": "bk_resultado", "id": a["id"], "md5": a.get("md5", ""), "version": VERSION_LECTOR, "r": r}
                if getattr(bk_leer, "_CLAVE_USADA", "") and o.get("desbloquear") and not solo_mirar:
                    try:      # ⚙️ Config → desbloquear: el PDF queda sin contraseña en Drive (con deshacer)
                        limpio, _ = bk_leer.abrir_pdf(datos, [bk_leer._CLAVE_USADA])
                        envio["desbloqueo"] = desbloquear(a["id"], limpio)
                        n_desbloq += 1
                        print("    🔓 quedó sin contraseña en Drive")
                    except Exception as e:  # noqa: BLE001   (si falla, el archivo queda como estaba)
                        print("    no se pudo quitar la contraseña (%s); queda como estaba" % type(e).__name__)
            except Exception as e:  # noqa: BLE001
                cuenta["error"] += 1
                tipo = "contraseña" if "contraseña" in str(e) else type(e).__name__
                print("  %d/%d · ❌ no se pudo leer (%s)" % (k, len(archivos), tipo))
                envio = {"tarea": "bk_resultado", "id": a["id"], "md5": a.get("md5", ""), "version": VERSION_LECTOR, "error": str(e)[:300]}
            if not solo_mirar:
                try:
                    res = puerta(envio)
                    if not res.get("ok"):
                        print("    la hoja no lo guardó (se vuelve a intentar en la próxima corrida)")
                except Exception as e:  # noqa: BLE001  — un envío fallido no corta el resto de la corrida
                    print("    no se pudo enviar a la hoja (%s); sigue con el siguiente" % type(e).__name__)
            if time.time() - inicio > 100 * 60:
                print("Se corta por tiempo; lo que falta sigue en la próxima corrida.")
                cortado = True
                break
        if cortado or solo_mirar or quedan <= 0 or tanda >= 20:
            break
    if not solo_mirar:
        puerta({"tarea": "bk_fin", "cuenta": cuenta, "movimientos": movs_total, "quedan": quedan})
    print("RESUMEN: %d archivo(s) · ✅ %d cuadran · ⚠️ %d con diferencia · ❓ %d sin saldo · ❌ %d error · ⏭️ %d no son estados de cuenta · %d movimientos" % (
        sum(cuenta.values()), cuenta["cuadra"], cuenta["diferencia"], cuenta["sin_saldo"], cuenta["error"], cuenta["otro_doc"], movs_total) +
        (" · 🔓 %d quedaron sin contraseña" % n_desbloq if n_desbloq else "") + (" · %d sin número de cuenta" % n_sincta if n_sincta else "") +
        (" · 🤖 IA: %d empresa(s) reconocida(s), %d titular(es) fuera de la lista" % (n_ia["si"], n_ia["no"]) if n_ia["si"] or n_ia["no"] else ""))


if __name__ == "__main__":
    main()
