"""📊 Reporte de vouchers en Excel con la IMAGEN de cada voucher dentro de su celda (proyecto Cobranzas:
cobranzas/telegram/TG_ReporteVouchers.js + .github/workflows/reporte-vouchers.yml).

El bot de Telegram / WhatsApp deja un «lote»; este robot le pide (canal=gh, accion rvo_datos) las filas filtradas de la hoja
Sistema de Vouchers, el archivo de Drive de cada voucher y un permiso temporal de Drive (enmascarado). Baja cada foto (o la
página del PDF de ese voucher), arma el Excel con XlsxWriter (la imagen DENTRO de su celda, «Colocar en celda» de Excel) y lo sube
a Drive («Reportes de vouchers»); luego avisa (rvo_fin) y el bot lo manda al chat. No guarda nada en el repositorio.
"""
import io
import json
import os
import sys
import tempfile
import time
import urllib.request



TRANSITORIO = ("address unavailable", "dirección no disponible", "direccion no disponible", "timed out", "timeout",
               "temporarily", "service invoked too many times", "try again", "503", "502", "500", "ocupada")


def bot(cuerpo, intentos=5):
    """Pide al bot; si la respuesta (o la conexión) falla por algo pasajero de Google, reintenta (10, 20, 30, 40 s)."""
    ultimo = None
    for n in range(intentos):
        try:
            r = bot_una(cuerpo)
            err = str(r.get("error") or "").lower()
            if r.get("ok") or not any(t in err for t in TRANSITORIO):
                return r
            ultimo = r
        except Exception as e:  # noqa: BLE001
            if not any(t in str(e).lower() for t in TRANSITORIO + ("urlopen", "connection", "reset")):
                raise
            ultimo = {"ok": False, "error": str(e)}
        print("Reintento %d (falla pasajera: %s)" % (n + 1, str(ultimo.get("error"))[:80]))
        time.sleep(10 * (n + 1))
    return ultimo


def bot_una(cuerpo):
    url = os.environ["BOT_URL"]
    cuerpo = dict(cuerpo, run=os.environ.get("GITHUB_RUN_ID", ""), lote=os.environ["LOTE"])
    req = urllib.request.Request(url + ("&" if "?" in url else "?") + "canal=gh", data=json.dumps(cuerpo).encode(),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.loads(r.read().decode() or "{}")


def drive(token, metodo, url, datos=None, cabeceras=None):
    h = {"Authorization": "Bearer " + token}
    h.update(cabeceras or {})
    req = urllib.request.Request(url, data=datos, headers=h, method=metodo)
    with urllib.request.urlopen(req, timeout=600) as r:
        return r.read(), r.headers


def imagen_de(token, info, cache):
    """PNG/JPEG (bytes) del voucher: la foto, o la página del PDF de donde salió."""
    from PIL import Image
    fid = info["id"]
    datos = cache.get(fid)
    if datos is None:
        url = "https://www.googleapis.com/drive/v3/files/%s?alt=media&supportsAllDrives=true" % fid
        for intento in range(5):   # Drive frena si se le pide mucho a la vez (403/429) o falla a ratos (5xx): se reintenta
            try:
                datos, _ = drive(token, "GET", url)
                break
            except Exception as e:  # noqa: BLE001
                codigo = getattr(e, "code", 0)
                if intento == 4 or (codigo and codigo not in (403, 408, 429, 500, 502, 503, 504)):
                    raise
                time.sleep(2 * (intento + 1))
        if "pdf" in (info.get("mime") or "").lower():   # un PDF suele tener varios vouchers: se guarda para las otras páginas
            cache[fid] = datos
    if "pdf" in (info.get("mime") or "").lower() or datos[:4] == b"%PDF":
        import fitz  # PyMuPDF
        doc = fitz.open(stream=datos, filetype="pdf")
        pag = max(1, min(int(info.get("pag") or 1), doc.page_count)) - 1
        pix = doc[pag].get_pixmap(dpi=90)
        im = Image.open(io.BytesIO(pix.tobytes("png")))
    else:
        try:   # fotos HEIC de iPhone
            import pillow_heif
            pillow_heif.register_heif_opener()
        except Exception:  # noqa: BLE001
            pass
        im = Image.open(io.BytesIO(datos))
    im = im.convert("RGB")
    im.thumbnail((900, 900))
    out = io.BytesIO()
    im.save(out, "JPEG", quality=72)
    return out.getvalue()


def armar_excel(d, token, ruta):
    """Excel con XlsxWriter: la imagen va DENTRO de su celda («Colocar en celda» de Excel 365, embed_image), con el alto
    de fila normal; al tocarla se agranda. (openpyxl solo pone imágenes flotantes, que agrandaban las filas.)"""
    import xlsxwriter

    wb = xlsxwriter.Workbook(ruta)
    ws = wb.add_worksheet("Vouchers")
    cab = wb.add_format({"bold": True, "font_color": "#FFFFFF", "bg_color": "#1A237E", "text_wrap": True, "valign": "vcenter"})
    normal = wb.add_format({"valign": "vcenter"})
    cols = d["cols"] + ["Fila en la hoja"]
    ws.write_row(0, 0, cols, cab)
    ws.freeze_panes(1, 0)
    i_img = d.get("iImg", -1)
    cache, n_img, t0, sin_img = {}, 0, time.time(), []
    # ⚡ las imágenes se preparan de 8 en 8 (bajar de Drive + achicar) antes de escribir el Excel
    listas = {}
    if i_img >= 0:
        from concurrent.futures import ThreadPoolExecutor
        def preparar(k):
            info = d["imgs"][k] if k < len(d["imgs"]) else None
            if not info:
                return k, None
            if info.get("falta"):   # el bot no encontró el archivo en Drive: se dice en la celda (no queda vacía)
                return k, Exception(info["falta"])
            try:
                return k, imagen_de(token, info, cache)
            except Exception as e:  # noqa: BLE001
                return k, e
        total = len(d["filas"])
        avance("🖼 Preparando las imágenes: 0 de %d…" % total, True)
        with ThreadPoolExecutor(max_workers=16) as ex:   # ⚡ 16 a la vez (más, Drive empieza a frenar los pedidos)
            for n, (k, b) in enumerate(ex.map(preparar, range(total))):
                listas[k] = b
                if n % 100 == 0:
                    print("Imágenes listas: %d de %d · %d s" % (n + 1, total, time.time() - t0))
                seg = time.time() - t0
                falta = int(seg / (n + 1) * (total - n - 1)) if n else 0
                avance("🖼 Preparando las imágenes: %d de %d (%d%%) · faltan ~%s" % (n + 1, total, (n + 1) * 100 // total,
                       ("%d min" % (falta // 60 + 1)) if falta >= 60 else "%d s" % falta))
        cache.clear()
    for k, fila in enumerate(d["filas"]):
        r = k + 1
        for j, v in enumerate(list(fila) + [d["origen"][k]]):
            if j == i_img:
                continue
            num = None
            if isinstance(v, str) and v and j != i_img:
                t = v.replace(",", "")
                try:
                    if t.replace(".", "", 1).isdigit() and ("." in t or len(t) < 9) and not v.startswith("0"):
                        num = float(t)
                except ValueError:
                    num = None
            ws.write(r, j, num if num is not None else v, normal)
        b = listas.get(k)
        if i_img >= 0 and b is not None:
            if isinstance(b, Exception):
                ws.write(r, i_img, "(sin imagen: %s)" % str(b)[:120])
                sin_img.append(str(b)[:80])
            else:
                ws.embed_image(r, i_img, "voucher_%d.jpg" % (k + 1), {"image_data": io.BytesIO(b)})
                n_img += 1
        if k % 25 == 0:
            print("Fila %d de %d · %d imágenes · %d s" % (k + 1, len(d["filas"]), n_img, time.time() - t0))
    for j, nombre in enumerate(cols):
        largos = [len(str(f[j])) for f in d["filas"][:200] if j < len(f)] or [10]
        ws.set_column(j, j, 14 if j == i_img else min(45, max(10, len(str(nombre)) + 2, max(largos) * 0.9)))
    ws.autofilter(0, 0, len(d["filas"]), len(cols) - 1)
    wb.close()
    if sin_img:   # 🩺 resumen de por qué faltan imágenes (sin nombres de archivos en el registro público)
        from collections import Counter
        motivos = Counter("no está en Drive" if "no encontré" in m else ("sin archivo" if "no dice" in m else m.split(":")[0][:40]) for m in sin_img)
        print("Sin imagen: %d · %s" % (len(sin_img), " · ".join("%s: %d" % kv for kv in motivos.most_common(6))))
    return n_img


_ULT_AVANCE = [0.0]


def avance(texto, forzar=False):
    """⏳ Avance en vivo: el bot edita un mismo mensaje en el chat (cada 15 s como mucho). Aparte, para no frenar el trabajo."""
    if not forzar and time.time() - _ULT_AVANCE[0] < 15:
        return
    _ULT_AVANCE[0] = time.time()
    import threading

    def _a():
        try:
            bot({"accion": "rvo_avance", "texto": texto}, intentos=1)
        except Exception:  # noqa: BLE001
            pass
    threading.Thread(target=_a, daemon=True).start()


def mandar_por_telegram(d, ruta, caption):
    """Excel grande: el bot lo manda él mismo por la vía de la app (MTProto, hasta 2 GB; la API de bots solo deja 50 MB)."""
    import asyncio
    from telethon import TelegramClient
    from telethon.sessions import StringSession

    async def _m():
        cli = TelegramClient(StringSession(), int(os.environ["TG_API_ID"]), os.environ["TG_API_HASH"])
        await cli.start(bot_token=d["bot"])
        try:
            await cli.send_file(int(d["chat"]), ruta, caption=caption, force_document=True)
        finally:
            await cli.disconnect()
    asyncio.run(_m())


def main():
    t0 = time.time()
    try:
        d = bot({"accion": "rvo_datos"})
        if not d.get("ok"):
            raise RuntimeError(d.get("error") or "el bot no entregó los datos")
        if d.get("vacio"):   # sin vouchers (o demasiados): el bot ya se lo dijo a la persona
            print("Sin vouchers que reportar (ya avisado en el chat)")
            return 0
        print("::add-mask::" + d["drive"])
        if d.get("bot"):
            print("::add-mask::" + d["bot"])
        print("Filas: %d · columnas: %d · con imagen: %s" % (len(d["filas"]), len(d["cols"]), d.get("iImg", -1) >= 0))
        with tempfile.TemporaryDirectory() as tmp:
            ruta = os.path.join(tmp, "reporte.xlsx")
            avance("📋 Encontré %d voucher(s). Preparando el Excel…" % len(d["filas"]), True)
            n_img = armar_excel(d, d["drive"], ruta)
            avance("📊 Excel armado (%.0f MB). Subiéndolo a Drive…" % (os.path.getsize(ruta) / 1048576), True)
            peso = os.path.getsize(ruta)
            mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            meta = json.dumps({"name": d["titulo"] + ".xlsx", "parents": [d["carpeta"]], "mimeType": mime}).encode()
            _, cab = drive(d["drive"], "POST", "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true", meta,
                           {"Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mime, "X-Upload-Content-Length": str(peso)})
            with open(ruta, "rb") as fh:
                cuerpo, _ = drive(d["drive"], "PUT", cab["Location"], fh, {"Content-Type": mime, "Content-Length": str(peso)})
            fid = json.loads(cuerpo.decode() or "{}").get("id")
            if not fid:
                raise RuntimeError("Drive no devolvió el archivo subido")
            print("Excel subido: %.1f MB · %d imágenes · %d s" % (peso / 1048576, n_img, time.time() - t0))
            enviado = False
            if peso > 45 * 1048576 and d.get("bot") and d.get("chat") and os.environ.get("TG_API_ID"):
                avance("📤 Enviando el Excel por Telegram (%.0f MB, por la vía de la app)…" % (peso / 1048576), True)
                try:
                    mandar_por_telegram(d, ruta, "📊 Reporte de vouchers: %s voucher(s) · %s · %d imagen(es) · %.0f MB" % (d.get("n", ""), d.get("resumen", ""), n_img, peso / 1048576))
                    enviado = True
                    print("Mandado a Telegram por la vía de la app (%.0f MB)" % (peso / 1048576))
                except Exception as e:  # noqa: BLE001
                    print("::warning::No se pudo mandar por la vía de la app (%s): el bot mandará el enlace de Drive" % str(e)[:150])
        bot({"accion": "rvo_fin", "ok": True, "id": fid, "imgs": n_img, "seg": int(time.time() - t0), "enviado": enviado})
        return 0
    except Exception as e:  # noqa: BLE001
        msg = str(e)[:300]
        print("::error::" + msg)
        try:
            bot({"accion": "rvo_fin", "ok": False, "error": msg})
        except Exception:  # noqa: BLE001
            pass
        return 1


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--fallo":
        try:
            bot({"accion": "rvo_fin", "ok": False, "error": sys.argv[2]})
        except Exception:  # noqa: BLE001
            pass
        sys.exit(0)
    sys.exit(main())
